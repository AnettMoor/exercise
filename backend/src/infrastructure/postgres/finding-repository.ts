import type pg from 'pg';
import type {
  CaseSummary,
  FindingRepository,
  ImportRun,
  SaveResult,
  SearchCriteria,
  SearchPage,
  StoredFinding,
} from '../../application/ports.js';
import type { CleanFinding, Finding } from '../../domain/finding.js';
import * as queries from './finding-queries.js';

const BATCH_SIZE = 500;
// Keeps two imports from interleaving.
const IMPORT_LOCK_KEY = 4_217_004;

// Rows travel as one jsonb parameter per batch, so the statement has one parameter
// however many rows it holds (Postgres allows at most 65535 per statement).
const RECORD_COLUMNS = `
  id uuid, source_id text, import_key text, type finding_type, type_raw text, entity text, entity_raw text,
  source_label text, source_url text, source_raw text, observed_at timestamptz, observed_raw text,
  notes text, lang text, exact_key text, dedup_key text, issues text[], raw jsonb`;

const COLUMN_NAMES = `
  source_id, import_key, type, type_raw, entity, entity_raw, source_label, source_url, source_raw,
  observed_at, observed_raw, notes, lang, exact_key, dedup_key, issues, raw`;

// `issues` is compared without the flags this class sets itself after the insert,
// so a re-run of the same file reports its rows as unchanged.
// id and first_ingest_run_id are set on insert only and never updated.
const UPSERT = `
  INSERT INTO findings (id, ${COLUMN_NAMES}, first_ingest_run_id)
  SELECT id, ${COLUMN_NAMES}, $2 FROM jsonb_to_recordset($1::jsonb) AS r(${RECORD_COLUMNS})
  ON CONFLICT (import_key) DO UPDATE SET
    source_id = EXCLUDED.source_id, type = EXCLUDED.type, type_raw = EXCLUDED.type_raw,
    entity = EXCLUDED.entity, entity_raw = EXCLUDED.entity_raw, source_label = EXCLUDED.source_label,
    source_url = EXCLUDED.source_url, source_raw = EXCLUDED.source_raw, observed_at = EXCLUDED.observed_at,
    observed_raw = EXCLUDED.observed_raw, notes = EXCLUDED.notes, lang = EXCLUDED.lang,
    exact_key = EXCLUDED.exact_key, dedup_key = EXCLUDED.dedup_key, issues = EXCLUDED.issues, raw = EXCLUDED.raw
  WHERE (findings.source_id, findings.type, findings.type_raw, findings.entity, findings.entity_raw,
         findings.source_label, findings.source_url, findings.source_raw, findings.observed_at,
         findings.observed_raw, findings.notes, findings.lang, findings.exact_key, findings.dedup_key,
         array_remove(findings.issues, 'duplicate_source_id'), findings.raw)
    IS DISTINCT FROM
        (EXCLUDED.source_id, EXCLUDED.type, EXCLUDED.type_raw, EXCLUDED.entity, EXCLUDED.entity_raw,
         EXCLUDED.source_label, EXCLUDED.source_url, EXCLUDED.source_raw, EXCLUDED.observed_at,
         EXCLUDED.observed_raw, EXCLUDED.notes, EXCLUDED.lang, EXCLUDED.exact_key, EXCLUDED.dedup_key,
         EXCLUDED.issues, EXCLUDED.raw)
  RETURNING (xmax = 0) AS inserted`;

// Copies point to the first row of their group, over the whole table, so a copy in a
// later file is linked to a row from an earlier import. Exact copies share dedup_key too.
const LINK_COPIES = `
  WITH ranked AS (
    SELECT id, first_value(id) OVER (PARTITION BY dedup_key ORDER BY ingested_at, source_id, id) AS original
    FROM findings
  )
  UPDATE findings f SET duplicate_of = NULLIF(r.original, f.id)
  FROM ranked r
  WHERE r.id = f.id AND f.duplicate_of IS DISTINCT FROM NULLIF(r.original, f.id)`;

const FLAG_SHARED_SOURCE_IDS = `
  UPDATE findings f SET issues = array_append(f.issues, 'duplicate_source_id')
  WHERE NOT 'duplicate_source_id' = ANY (f.issues)
    AND EXISTS (SELECT 1 FROM findings o WHERE o.source_id = f.source_id AND o.id <> f.id)`;

export class PostgresFindingRepository implements FindingRepository {
  readonly #pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }

  async saveImport(findings: CleanFinding[], run: ImportRun): Promise<SaveResult> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [IMPORT_LOCK_KEY]);

      const { rows: [runRow] } = await client.query<{ id: string }>(
        'INSERT INTO ingest_runs (file, started_at) VALUES ($1, $2) RETURNING id',
        [run.location, run.startedAt],
      );
      const runId = runRow!.id;

      const caseIds = [...new Set(findings.flatMap((finding) => finding.caseIds))];
      await client.query('INSERT INTO cases (id) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING', [caseIds]);

      let inserted = 0;
      let updated = 0;
      for (let start = 0; start < findings.length; start += BATCH_SIZE) {
        const batch = findings.slice(start, start + BATCH_SIZE);
        const { rows } = await client.query<{ inserted: boolean }>(UPSERT, [JSON.stringify(batch.map(toRecord)), runId]);
        for (const row of rows) {
          if (row.inserted) inserted += 1;
          else updated += 1;
        }
        await this.#replaceCaseLinks(client, batch);
      }

      await client.query(LINK_COPIES);
      await client.query(FLAG_SHARED_SOURCE_IDS);

      const importKeys = findings.map((finding) => finding.importKey);
      const { rows: [counts] } = await client.query<{ copies: number; shared: number }>(
        `SELECT count(*) FILTER (WHERE duplicate_of IS NOT NULL)::int AS copies,
                count(*) FILTER (WHERE 'duplicate_source_id' = ANY (issues))::int AS shared
         FROM findings WHERE import_key = ANY ($1::text[])`,
        [importKeys],
      );
      const copies = counts?.copies ?? 0;
      const sharedSourceIds = counts?.shared ?? 0;

      const issueCounts = sharedSourceIds > 0 ? { ...run.issueCounts, duplicate_source_id: sharedSourceIds } : run.issueCounts;
      await client.query(
        `UPDATE ingest_runs SET finished_at = now(), total = $2, inserted = $3, updated = $4, issues = $5
         WHERE id = $1`,
        [runId, findings.length, inserted, updated, JSON.stringify(issueCounts)],
      );

      await client.query('COMMIT');
      return { inserted, updated, unchanged: findings.length - inserted - updated, copies, sharedSourceIds };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  search(criteria: SearchCriteria): Promise<SearchPage> {
    return queries.search(this.#pool, criteria);
  }

  getById(id: string): Promise<StoredFinding | null> {
    return queries.getById(this.#pool, id);
  }

  getCopyGroup(dedupKey: string): Promise<StoredFinding[]> {
    return queries.getCopyGroup(this.#pool, dedupKey);
  }

  getRelated(finding: StoredFinding, limit: number): Promise<Finding[]> {
    return queries.getRelated(this.#pool, finding, limit);
  }

  findBySourceId(sourceId: string): Promise<Finding[]> {
    return queries.findBySourceId(this.#pool, sourceId);
  }

  listCases(): Promise<{ cases: CaseSummary[]; withoutCase: number }> {
    return queries.listCases(this.#pool);
  }

  async #replaceCaseLinks(client: pg.PoolClient, batch: CleanFinding[]): Promise<void> {
    const { rows } = await client.query<{ id: string; import_key: string }>(
      'SELECT id, import_key FROM findings WHERE import_key = ANY ($1::text[])',
      [batch.map((finding) => finding.importKey)],
    );
    const idByKey = new Map(rows.map((row) => [row.import_key, row.id]));

    const findingIds: string[] = [];
    const caseIds: string[] = [];
    for (const finding of batch) {
      const id = idByKey.get(finding.importKey);
      if (!id) throw new Error(`Finding ${finding.sourceId} was not saved`);
      for (const caseId of finding.caseIds) {
        findingIds.push(id);
        caseIds.push(caseId);
      }
    }

    await client.query('DELETE FROM finding_cases WHERE finding_id = ANY ($1::uuid[])', [[...idByKey.values()]]);
    await client.query(
      'INSERT INTO finding_cases (finding_id, case_id) SELECT * FROM unnest($1::uuid[], $2::text[])',
      [findingIds, caseIds],
    );
  }
}

function toRecord(finding: CleanFinding) {
  return {
    id: finding.id,
    source_id: finding.sourceId,
    import_key: finding.importKey,
    type: finding.type,
    type_raw: finding.typeRaw,
    entity: finding.entity,
    entity_raw: finding.entityRaw,
    source_label: finding.sourceLabel,
    source_url: finding.sourceUrl,
    source_raw: finding.sourceRaw,
    observed_at: finding.observedAt?.toISOString() ?? null,
    observed_raw: finding.observedRaw,
    notes: finding.notes,
    lang: finding.lang,
    exact_key: finding.exactKey,
    dedup_key: finding.dedupKey,
    issues: finding.issues,
    raw: finding.raw,
  };
}
