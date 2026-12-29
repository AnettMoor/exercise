import type pg from 'pg';
import type {
  CaseList,
  IssueCounts,
  MatchKind,
  SearchCriteria,
  SearchHit,
  SearchPage,
  StoredFinding,
} from '../../application/ports.js';
import type { Finding, FindingType, Language, Range, TypeCounts } from '../../domain/finding.js';
import type { IssueFlag } from '../../domain/issues.js';
import { parseCaseId } from '../../domain/normalize/case-id.js';
import { parseSourceId } from '../../domain/normalize/source-id.js';
import { MARK_END, MARK_START, mergeRanges, rangesFromMarkers, substringRanges } from '../../domain/search/highlight.js';
import type { ParsedQuery } from '../../domain/search/query.js';
import { query } from './query.js';

// Thresholds chosen on the dataset: real misspellings score 0.53-0.82 against entities and
// 0.60-0.77 against note words; unrelated words stay at or below 0.5 and 0.45.
const ENTITY_SIMILARITY = 0.5;
const NOTES_WORD_SIMILARITY = 0.6;

const findingColumns = (t: string) => `
  ${t}.id, ${t}.source_id, ${t}.type, ${t}.type_raw, ${t}.entity, ${t}.source_label, ${t}.source_url,
  ${t}.source_raw, ${t}.observed_at, ${t}.observed_raw, ${t}.notes, ${t}.lang, ${t}.issues,
  ${t}.duplicate_of, ${t}.ingested_at,
  ARRAY(SELECT fc.case_id FROM finding_cases fc WHERE fc.finding_id = ${t}.id ORDER BY fc.case_id) AS case_ids`;
const FINDING_COLUMNS = findingColumns('f');
const STORED_COLUMNS = `${FINDING_COLUMNS}, f.raw, f.exact_key, f.dedup_key`;

// Whether finding `f` is in the case given as a parameter, or in no case at all.
const inCase = (caseParam: string) =>
  `EXISTS (SELECT 1 FROM finding_cases fc WHERE fc.finding_id = f.id AND fc.case_id = ${caseParam})`;
const IN_NO_CASE = 'NOT EXISTS (SELECT 1 FROM finding_cases fc WHERE fc.finding_id = f.id)';

interface FindingRow {
  id: string;
  source_id: string;
  type: FindingType;
  type_raw: string;
  entity: string;
  source_label: string | null;
  source_url: string | null;
  source_raw: string | null;
  observed_at: Date | null;
  observed_raw: string | null;
  notes: string | null;
  lang: Language;
  issues: IssueFlag[];
  duplicate_of: string | null;
  ingested_at: Date;
  case_ids: string[];
}

function toFinding(row: FindingRow): Finding {
  return {
    id: row.id,
    sourceId: row.source_id,
    type: row.type,
    typeRaw: row.type_raw,
    entity: row.entity,
    caseIds: row.case_ids,
    sourceLabel: row.source_label,
    sourceUrl: row.source_url,
    sourceRaw: row.source_raw,
    observedAt: row.observed_at,
    observedRaw: row.observed_raw,
    notes: row.notes,
    lang: row.lang,
    issues: row.issues,
    duplicateOf: row.duplicate_of,
    ingestedAt: row.ingested_at,
  };
}

// Collects positional parameters while a statement is built.
class Params {
  readonly values: unknown[] = [];
  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

// The parts of the query the database derives from its text: the normalized form and the
// full-text queries with their translations, plus the case id it names, if any. The normalized
// form goes through the same f_unaccent as the stored _norm columns, not a TypeScript version
// that could strip accents differently, so `ookull` always finds `Öökull`.
// Stopwords are left out of the words first (search_words), since no note in their language
// contains them.
// They are computed in a statement of their own and passed to the search as plain values.
// Written inline, search_tsquery() runs again for every row Postgres rechecks, translation
// lookup included, which on a large table is over a hundred times slower.
interface PreparedQuery {
  qn: string;
  qnLength: number;
  caseId: string | null;
  // The query as a lowercase source id (`10618`, `f10618` -> `f-10618`), or null when it isn't one.
  sourceId: string | null;
  tsq: string | null;
  phraseTsq: string | null;
  words: { tsq: string; terms: string[] }[];
}

const EMPTY_QUERY: PreparedQuery = { qn: '', qnLength: 0, caseId: null, sourceId: null, tsq: null, phraseTsq: null, words: [] };

async function prepareQuery(pool: pg.Pool, parsed: ParsedQuery, signal?: AbortSignal): Promise<PreparedQuery> {
  if (parsed.text === '') return EMPTY_QUERY;
  const { rows } = await query<{
    qn: string;
    qn_length: number;
    tsq: string | null;
    phrase_tsq: string | null;
    words: { tsq: string; terms: string[] }[];
  }>(
    pool,
    `WITH q AS (SELECT search_words($2::text[]) AS words)
     SELECT lower(f_unaccent($1::text)) AS qn,
            length(lower(f_unaccent($1::text)))::int AS qn_length,
            search_tsquery(q.words, $3::text[])::text AS tsq,
            search_tsquery('{}', $3::text[])::text AS phrase_tsq,
            coalesce((
              SELECT json_agg(json_build_object(
                       'tsq', search_word_query(u.word, u.n = cardinality(q.words))::text,
                       'terms', search_word_terms(u.word)) ORDER BY u.n)
              FROM unnest(q.words) WITH ORDINALITY AS u(word, n)
            ), '[]') AS words
     FROM q`,
    [parsed.text, parsed.words, parsed.phrases],
    signal,
  );
  const row = rows[0];
  if (!row) throw new Error('Query preparation returned no row');
  return {
    qn: row.qn,
    qnLength: row.qn_length,
    caseId: parseCaseId(parsed.text),
    sourceId: parseSourceId(parsed.text),
    tsq: row.tsq,
    phraseTsq: row.phrase_tsq,
    words: row.words,
  };
}

function filterConditions(criteria: SearchCriteria, params: Params): string[] {
  const { filters } = criteria;
  const where: string[] = [];
  if (filters.caseId === null) where.push(IN_NO_CASE);
  else if (filters.caseId !== undefined) where.push(inCase(params.add(filters.caseId)));
  if (filters.source !== undefined) where.push(`f.source_label = ${params.add(filters.source)}`);
  if (filters.sourceId !== undefined) where.push(`lower(f.source_id) = lower(${params.add(filters.sourceId)})`);
  if (filters.from) where.push(`f.observed_at >= ${params.add(filters.from)}`);
  if (filters.to) where.push(`f.observed_at < ${params.add(filters.to)}`);
  if (filters.hasIssues !== undefined) where.push(filters.hasIssues ? 'cardinality(f.issues) > 0' : 'cardinality(f.issues) = 0');
  if (filters.issues?.length) where.push(`f.issues && ${params.add(filters.issues)}::text[]`);
  return where;
}

// One way a finding `f` can match. `ids` lists the matching ids where that is cheaper than
// the condition, or is null when another way already lists them. `condition` is null when the
// query can't match this way (too short, no case id).
interface MatchSql {
  flag: string;
  condition: string | null;
  ids?: string | null;
}

// Every way a row can match, each one readable through an index, so a search only reads the
// rows that match: the GIN index on tsv, trigram indexes for pieces of the entity and the notes,
// btree indexes for the exact entity and the start of the source id.
// The source id is matched by its start, so `F-1040` lists F-10400 to F-10409 while typing. The
// `F-` can be left out, like the `C-` of a case: `10618` finds F-10618. A bare number needs three
// digits before it matches as a start, so `1` doesn't list every finding.
// A case id only matches whole; the case filter is for browsing.
// Words are also matched one by one: each word by full text or as a piece of the notes, so
// `phishing kampaania` finds `õngitsuskampaanias`, a compound the stemmer keeps as one word.
// The conditions use the parameters directly rather than a CTE column, so that the planner
// sees them as constants and can use the trigram and prefix indexes.
function strictMatches(prepared: PreparedQuery, params: Params): MatchSql[] {
  const { qn, qnLength, caseId, sourceId, tsq, phraseTsq, words } = prepared;
  if (qn === '') return STRICT_FLAGS.map((flag) => ({ flag, condition: null }));
  const value = params.add(qn);
  const id = sourceId ? params.add(sourceId) : value;
  const asStart = sourceId ? sourceId.length >= (/^\d/.test(qn) ? 5 : 3) : qnLength >= 3;
  const piece = `'%' || like_escape(${value}) || '%'`;

  const wordConditions = words.map((word) => {
    const ways = [`f.tsv @@ ${params.add(word.tsq)}::tsquery`];
    for (const term of word.terms) ways.push(`f.notes_norm LIKE '%' || like_escape(${params.add(term)}) || '%'`);
    return `(${ways.join(' OR ')})`;
  });
  if (phraseTsq && wordConditions.length) wordConditions.push(`f.tsv @@ ${params.add(phraseTsq)}::tsquery`);

  const caseValue = caseId ? params.add(caseId) : null;
  return [
    { flag: 'm_exact', condition: `f.entity_norm = ${value}` },
    { flag: 'm_source_id', condition: asStart ? `lower(f.source_id) LIKE like_escape(${id}) || '%'` : `lower(f.source_id) = ${id}` },
    {
      flag: 'm_case',
      condition: caseValue && inCase(caseValue),
      ids: `SELECT fc.finding_id AS id FROM finding_cases fc WHERE fc.case_id = ${caseValue}`,
    },
    // A row whose words all match as full text also matches word by word, so the text match
    // only needs its own lookup for a query of quoted phrases alone. The flag reads the query
    // from `p`, which the page statement joins in.
    {
      flag: 'm_text',
      condition: tsq && 'f.tsv @@ p.tsq',
      ids: tsq && !wordConditions.length ? `SELECT f.id FROM findings f WHERE f.tsv @@ ${params.add(tsq)}::tsquery` : null,
    },
    { flag: 'm_words', condition: wordConditions.length ? wordConditions.join(' AND ') : null },
    { flag: 'm_entity_sub', condition: qnLength >= 2 ? `f.entity_norm LIKE ${piece}` : null },
    { flag: 'm_notes_sub', condition: qnLength >= 3 ? `f.notes_norm LIKE ${piece}` : null },
  ];
}

const STRICT_FLAGS = ['m_exact', 'm_source_id', 'm_case', 'm_text', 'm_words', 'm_entity_sub', 'm_notes_sub'];

// Fuzzy matching is a fallback ("did you mean"): it only applies when nothing matched
// exactly, by text or as a substring. The vocabulary is small, so as an extra it would
// add many unrelated near-misses (harbor.sable@... finding every other harbor/sable email).
// A quoted phrase asks for those exact words in that order, so it turns fuzzy matching off.
// The trigram operators `%` and `%>` let the index find candidates (default thresholds 0.3 and
// 0.6, no stricter than ours); the similarity functions then apply the real thresholds.
function fuzzyMatches(criteria: SearchCriteria, prepared: PreparedQuery, params: Params) {
  // Every parameter must appear in the statement, so the value is only added when it is used.
  const allowed = criteria.query.phrases.length === 0 && prepared.qnLength >= 4;
  const value = allowed ? params.add(prepared.qn) : '';
  return {
    entity: allowed
      ? `(f.entity_norm % ${value} AND similarity(f.entity_norm, ${value}) >= ${ENTITY_SIMILARITY})`
      : null,
    notes: allowed && prepared.qnLength >= 5
      ? `(f.notes_norm %> ${value} AND word_similarity(${value}, f.notes_norm) >= ${NOTES_WORD_SIMILARITY})`
      : null,
  };
}

interface Found {
  cte: string; // the `found` CTE: id and whether it matched only by the fuzzy fallback
  flags: string; // the match flags as select-list columns over `f` joined to `found`
}

// The fallback is decided before the type filter, so the results and the type counts
// (which ignore the type filter) always agree on whether fuzzy matches are in.
function foundMatches(criteria: SearchCriteria, prepared: PreparedQuery, params: Params): Found {
  const filters = filterConditions(criteria, params).map((condition) => ` AND ${condition}`).join('');
  const strict = strictMatches(prepared, params);
  const fuzzy = fuzzyMatches(criteria, prepared, params);

  const flags = [
    ...strict.map(({ flag, condition }) => (condition ? `coalesce(${condition}, false) AS ${flag}` : `false AS ${flag}`)),
    `found.fuzzy AS m_fuzzy`,
    fuzzy.entity ? `found.fuzzy AND coalesce(${fuzzy.entity}, false) AS m_fuzzy_entity` : 'false AS m_fuzzy_entity',
  ].join(',\n        ');

  if (prepared.qn === '') {
    return { cte: `found AS (SELECT f.id, false AS fuzzy FROM findings f WHERE true${filters})`, flags };
  }

  const candidates = strict
    .filter((match) => match.condition && match.ids !== null)
    .map((match) => match.ids ?? `SELECT f.id FROM findings f WHERE ${match.condition}`)
    .join('\n      UNION\n      ');
  const fuzzyCondition = [fuzzy.entity, fuzzy.notes].filter(Boolean).join(' OR ');
  const fallback = fuzzyCondition
    ? `UNION ALL
      SELECT f.id, true FROM findings f
      WHERE NOT EXISTS (SELECT 1 FROM strict) AND (${fuzzyCondition})${filters}`
    : '';

  return {
    cte: `
    candidates AS (
      ${candidates}
    ),
    strict AS (
      ${filters ? `SELECT f.id FROM findings f JOIN candidates c ON c.id = f.id WHERE true${filters}` : 'SELECT id FROM candidates'}
    ),
    found AS (
      SELECT id, false AS fuzzy FROM strict
      ${fallback}
    )`,
    flags,
  };
}

// Exact entity, the whole source id or a case id first, then a literal piece of the entity or the
// start of a source id, then full-text rank (entity A, notes B, source C), then substring in notes,
// which includes words matched one by one when the whole query did not match as full text.
// Fuzzy matches only appear on their own, ranked by similarity. Newest first breaks ties.
const SCORE = `(
  m_exact::int * 100
  + CASE WHEN lower(source_id) = sid THEN 100 WHEN m_source_id THEN 20 ELSE 0 END
  + m_case::int * 100
  + m_entity_sub::int * 20
  + CASE WHEN m_text THEN ts_rank_cd(tsv, tsq) * 10 ELSE 0 END
  + m_notes_any::int
  + CASE WHEN m_fuzzy THEN greatest(similarity(entity_norm, qn), coalesce(word_similarity(qn, notes_norm), 0)) ELSE 0 END
)`;

const ORDER: Record<SearchCriteria['sort'], string> = {
  relevance: 'score DESC, observed_at DESC NULLS LAST, id',
  newest: 'observed_at DESC NULLS LAST, id',
  oldest: 'observed_at ASC NULLS LAST, id',
};

const HEADLINE_OPTIONS = `'HighlightAll=true, StartSel=' || chr(${MARK_START.charCodeAt(0)}) || ', StopSel=' || chr(${MARK_END.charCodeAt(0)})`;

interface SearchRow extends FindingRow {
  score: number;
  m_exact: boolean;
  m_source_id: boolean;
  m_case: boolean;
  m_text: boolean;
  m_words: boolean;
  m_entity_sub: boolean;
  m_notes_sub: boolean;
  m_notes_any: boolean; // a piece of the notes, or the words one by one without a full-text match
  m_fuzzy: boolean;
  m_fuzzy_entity: boolean;
  entity_et: string | null;
  entity_en: string | null;
  notes_et: string | null;
  notes_en: string | null;
  word_pieces: string[] | null;
  group_size: number;
}

// Each statement runs on its own connection, so `signal` stops all of them (query.ts).
export async function search(pool: pg.Pool, criteria: SearchCriteria, signal?: AbortSignal): Promise<SearchPage> {
  const prepared = await prepareQuery(pool, criteria.query, signal);

  const params = new Params();
  const found = foundMatches(criteria, prepared, params);
  const qn = params.add(prepared.qn);
  const sid = params.add(prepared.sourceId ?? prepared.qn);
  const tsq = params.add(prepared.tsq);
  const terms = params.add(prepared.words.flatMap((word) => word.terms));
  const typeFilter = criteria.filters.types?.length
    ? `WHERE f.type = ANY (${params.add(criteria.filters.types)}::finding_type[])`
    : '';
  const limit = params.add(criteria.limit);
  const offset = params.add(criteria.offset);
  const order = ORDER[criteria.sort];
  const unique = criteria.view === 'unique';

  // The unique view collapses a copy group after matching, not before, so a group whose
  // matching record is a copy still shows up, as that copy. The best match stands for the
  // group, the original when it ties.
  const pageSql = `
    WITH ${found.cte},
    p AS (SELECT ${qn}::text AS qn, ${sid}::text AS sid, ${tsq}::tsquery AS tsq),
    matched AS (
      SELECT f.*, p.*,
        ${found.flags}
      FROM found JOIN findings f ON f.id = found.id, p
      ${typeFilter}
    ),
    scored AS (
      SELECT flagged.*, ${SCORE}::float8 AS score
      FROM (SELECT matched.*, (m_notes_sub OR (m_words AND NOT m_text)) AS m_notes_any FROM matched) flagged
    ),
    shown AS (
      ${unique
        ? 'SELECT DISTINCT ON (dedup_key) * FROM scored ORDER BY dedup_key, score DESC, duplicate_of IS NULL DESC, id'
        : 'SELECT * FROM scored'}
    ),
    page AS (
      SELECT * FROM shown
      ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}
    )
    SELECT ${findingColumns('page')},
      page.score, page.m_exact, page.m_source_id, page.m_case, page.m_text, page.m_words, page.m_entity_sub, page.m_notes_sub, page.m_notes_any, page.m_fuzzy, page.m_fuzzy_entity,
      CASE WHEN page.m_text OR page.m_words THEN ts_headline('fs_et', page.entity, page.tsq, ${HEADLINE_OPTIONS}) END AS entity_et,
      CASE WHEN page.m_text OR page.m_words THEN ts_headline('fs_en', page.entity, page.tsq, ${HEADLINE_OPTIONS}) END AS entity_en,
      CASE WHEN (page.m_text OR page.m_words) AND page.notes IS NOT NULL THEN ts_headline('fs_et', page.notes, page.tsq, ${HEADLINE_OPTIONS}) END AS notes_et,
      CASE WHEN (page.m_text OR page.m_words) AND page.notes IS NOT NULL THEN ts_headline('fs_en', page.notes, page.tsq, ${HEADLINE_OPTIONS}) END AS notes_en,
      CASE WHEN page.m_words AND NOT page.m_text THEN ARRAY(
        SELECT DISTINCT t FROM unnest(${terms}::text[]) t WHERE page.notes_norm LIKE '%' || like_escape(t) || '%'
      ) END AS word_pieces,
      (SELECT count(*) FROM findings g WHERE g.dedup_key = page.dedup_key)::int AS group_size
    FROM page
    ORDER BY ${order}`;

  const facetParams = new Params();
  const facetSql = `
    WITH ${foundMatches(criteria, prepared, facetParams).cte}
    SELECT f.type, count(${unique ? 'DISTINCT f.dedup_key' : '*'})::int AS count
    FROM found JOIN findings f ON f.id = found.id GROUP BY f.type`;

  // Issue counts ignore the issue filter, as type counts ignore the type filter, so an issue that is
  // ticked still shows how many it has. The type filter applies.
  const issueParams = new Params();
  const withoutIssueFilter = { ...criteria, filters: { ...criteria.filters, issues: undefined } };
  const issueTypeFilter = criteria.filters.types?.length ? `WHERE f.type = ANY (${issueParams.add(criteria.filters.types)}::finding_type[])` : '';
  const issueSql = `
    WITH ${foundMatches(withoutIssueFilter, prepared, issueParams).cte}
    SELECT issue, count(${unique ? 'DISTINCT f.dedup_key' : '*'})::int AS count
    FROM found JOIN findings f ON f.id = found.id CROSS JOIN unnest(f.issues) AS issue
    ${issueTypeFilter}
    GROUP BY issue`;

  const [page, facets, issueFacets] = await Promise.all([
    query<SearchRow>(pool, pageSql, params.values, signal),
    query<{ type: FindingType; count: number }>(pool, facetSql, facetParams.values, signal),
    query<{ issue: IssueFlag; count: number }>(pool, issueSql, issueParams.values, signal),
  ]);

  const typeCounts: TypeCounts = {};
  for (const row of facets.rows) typeCounts[row.type] = row.count;
  const selected = criteria.filters.types?.length ? criteria.filters.types : (Object.keys(typeCounts) as FindingType[]);
  const total = selected.reduce((sum, type) => sum + (typeCounts[type] ?? 0), 0);
  const issueCounts: IssueCounts = {};
  for (const row of issueFacets.rows) issueCounts[row.issue] = row.count;

  return { total, items: page.rows.map((row) => toHit(row, criteria.query.text)), typeCounts, issueCounts };
}

function toHit(row: SearchRow, queryText: string): SearchHit {
  const matchedBy: MatchKind[] = [];
  if (row.m_exact) matchedBy.push('exact_entity');
  if (row.m_source_id) matchedBy.push('source_id');
  if (row.m_case) matchedBy.push('case');
  if (row.m_text) matchedBy.push('text');
  if (row.m_entity_sub) matchedBy.push('entity_substring');
  if (row.m_notes_any) matchedBy.push('notes_substring');
  if (row.m_fuzzy) matchedBy.push('fuzzy');

  // A fuzzy entity match is a near-miss of the whole entity, so the whole entity is marked.
  const entity: Range[] =
    row.m_exact || (row.m_fuzzy && row.m_fuzzy_entity)
      ? [[0, row.entity.length]]
      : mergeRanges(
          row.entity_et ? rangesFromMarkers(row.entity_et, row.entity) : [],
          row.entity_en ? rangesFromMarkers(row.entity_en, row.entity) : [],
          row.m_entity_sub ? substringRanges(row.entity, queryText) : [],
        );

  const notes = row.notes ?? '';
  const notesRanges = mergeRanges(
    row.notes_et ? rangesFromMarkers(row.notes_et, notes) : [],
    row.notes_en ? rangesFromMarkers(row.notes_en, notes) : [],
    row.m_notes_sub ? substringRanges(notes, queryText) : [],
    ...(row.word_pieces ?? []).map((piece) => substringRanges(notes, piece)),
  );

  return {
    finding: toFinding(row),
    score: queryText ? Number(row.score) : 0,
    matchedBy,
    highlights: { entity, notes: notesRanges },
    groupSize: row.group_size,
  };
}

interface StoredRow extends FindingRow {
  raw: unknown;
  exact_key: string;
  dedup_key: string;
}

function toStored(row: StoredRow): StoredFinding {
  return { finding: toFinding(row), raw: row.raw, exactKey: row.exact_key, dedupKey: row.dedup_key };
}

export async function getById(pool: pg.Pool, id: string): Promise<StoredFinding | null> {
  const { rows } = await query<StoredRow>(
    pool,
    `SELECT ${STORED_COLUMNS} FROM findings f WHERE f.id = $1`,
    [id],
  );
  return rows[0] ? toStored(rows[0]) : null;
}

export async function getCopyGroup(pool: pg.Pool, dedupKey: string): Promise<StoredFinding[]> {
  const { rows } = await query<StoredRow>(
    pool,
    `SELECT ${STORED_COLUMNS} FROM findings f
     WHERE f.dedup_key = $1 ORDER BY f.duplicate_of NULLS FIRST, f.source_id, f.id`,
    [dedupKey],
  );
  return rows.map(toStored);
}

// The source data mixes up handle and alias, so a name is related across both types.
const NAME_TYPES: FindingType[] = ['username', 'pseudonym'];

// Other sightings of the same entity, not counting copies of this record.
export async function getRelated(pool: pg.Pool, stored: StoredFinding, limit: number): Promise<Finding[]> {
  const { type } = stored.finding;
  const types = NAME_TYPES.includes(type) ? NAME_TYPES : [type];
  const { rows } = await query<FindingRow>(
    pool,
    `SELECT ${FINDING_COLUMNS} FROM findings f
     WHERE f.type = ANY ($1::finding_type[]) AND f.entity_norm = lower(f_unaccent($2)) AND f.dedup_key <> $3
     ORDER BY f.observed_at DESC NULLS LAST, f.id LIMIT $4`,
    [types, stored.finding.entity, stored.dedupKey, limit],
  );
  return rows.map(toFinding);
}

export async function findBySourceId(pool: pg.Pool, sourceId: string): Promise<Finding[]> {
  const { rows } = await query<FindingRow>(
    pool,
    `SELECT ${FINDING_COLUMNS} FROM findings f WHERE lower(f.source_id) = lower($1) ORDER BY f.ingested_at, f.id`,
    [sourceId],
  );
  return rows.map(toFinding);
}

export async function countTypes(pool: pg.Pool): Promise<TypeCounts> {
  const { rows } = await query<{ type: FindingType; count: number }>(
    pool,
    'SELECT type, count(*)::int AS count FROM findings GROUP BY type',
  );
  return Object.fromEntries(rows.map((row) => [row.type, row.count]));
}

export async function listCases(pool: pg.Pool): Promise<CaseList> {
  const [totals, types, without] = await Promise.all([
    query<{ id: string; findings: number; first_seen: Date | null; last_seen: Date | null }>(
      pool,
      `SELECT c.id, count(f.id)::int AS findings, min(f.observed_at) AS first_seen, max(f.observed_at) AS last_seen
       FROM cases c
       LEFT JOIN finding_cases fc ON fc.case_id = c.id
       LEFT JOIN findings f ON f.id = fc.finding_id
       GROUP BY c.id ORDER BY c.id`,
    ),
    query<{ case_id: string; type: FindingType; count: number }>(
      pool,
      `SELECT fc.case_id, f.type, count(*)::int AS count
       FROM finding_cases fc JOIN findings f ON f.id = fc.finding_id
       GROUP BY fc.case_id, f.type`,
    ),
    query<{ count: number }>(
      pool,
      `SELECT count(*)::int AS count FROM findings f WHERE ${IN_NO_CASE}`,
    ),
  ]);

  const typesByCase = new Map<string, TypeCounts>();
  for (const row of types.rows) {
    const counts = typesByCase.get(row.case_id) ?? {};
    counts[row.type] = row.count;
    typesByCase.set(row.case_id, counts);
  }

  return {
    cases: totals.rows.map((row) => ({
      id: row.id,
      findings: row.findings,
      types: typesByCase.get(row.id) ?? {},
      firstSeen: row.first_seen,
      lastSeen: row.last_seen,
    })),
    withoutCase: without.rows[0]?.count ?? 0,
  };
}
