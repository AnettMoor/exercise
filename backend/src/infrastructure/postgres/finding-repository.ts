import type pg from 'pg';
import type {
  CaseList,
  FindingRepository,
  ImportRun,
  SaveResult,
  SearchCriteria,
  SearchPage,
  StoredFinding,
} from '../../application/ports.js';
import type { CleanFinding, Finding, TypeCounts } from '../../domain/finding.js';
import * as queries from './finding-queries.js';
import { LOCK_KEYS } from './lock-keys.js';
import { withTransaction } from './transaction.js';

const BATCH_SIZE = 500;

// The columns an import writes, with their types in the jsonb rows. toRecord must fill each one,
// so adding a column here is the only change the statement needs.
const COLUMNS = {
  id: 'uuid',
  source_id: 'text',
  import_key: 'text',
  type: 'finding_type',
  type_raw: 'text',
  entity: 'text',
  entity_raw: 'text',
  source_label: 'text',
  source_url: 'text',
  source_raw: 'text',
  observed_at: 'timestamptz',
  observed_raw: 'text',
  notes: 'text',
  lang: 'text',
  exact_key: 'text',
  dedup_key: 'text',
  issues: 'text[]',
  raw: 'jsonb',
} as const;
type Column = keyof typeof COLUMNS;

const INSERTED = Object.keys(COLUMNS) as Column[];
// id and import_key identify the row, so they are set on insert only, like first_ingest_run_id.
const UPDATED = INSERTED.filter((column) => column !== 'id' && column !== 'import_key');

// `issues` is compared without the flags this class sets itself after the insert,
// so a re-run of the same file reports its rows as unchanged.
const stored = (column: Column) =>
  column === 'issues' ? `array_remove(findings.issues, 'duplicate_source_id')` : `findings.${column}`;

// Rows travel as one jsonb parameter per batch, so the statement has one parameter
// however many rows it holds (Postgres allows at most 65535 per statement).
const UPSERT = `
  INSERT INTO findings (${INSERTED.join(', ')}, first_ingest_run_id)
  SELECT ${INSERTED.join(', ')}, $2
  FROM jsonb_to_recordset($1::jsonb) AS r(${INSERTED.map((column) => `${column} ${COLUMNS[column]}`).join(', ')})
  ON CONFLICT (import_key) DO UPDATE SET ${UPDATED.map((column) => `${column} = EXCLUDED.${column}`).join(', ')}
  WHERE (${UPDATED.map(stored).join(', ')})
    IS DISTINCT FROM (${UPDATED.map((column) => `EXCLUDED.${column}`).join(', ')})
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

// Source ids used by more than one row, ignoring case like the lookups do (F-1 and f-1 are one id).
// A record without an id shares nothing.
const SHARED_SOURCE_IDS = `
  SELECT lower(source_id) FROM findings WHERE source_id <> '' GROUP BY lower(source_id) HAVING count(*) > 1`;

// The flag follows the rule both ways. The upsert leaves `issues` alone when nothing else changed,
// so a flag set under an older rule (an empty id) is only taken off here.
const FLAG_SHARED_SOURCE_IDS = `
  UPDATE findings f SET issues = array_append(f.issues, 'duplicate_source_id')
  WHERE NOT 'duplicate_source_id' = ANY (f.issues) AND lower(f.source_id) IN (${SHARED_SOURCE_IDS})`;
const UNFLAG_UNSHARED_SOURCE_IDS = `
  UPDATE findings f SET issues = array_remove(f.issues, 'duplicate_source_id')
  WHERE 'duplicate_source_id' = ANY (f.issues) AND lower(f.source_id) NOT IN (${SHARED_SOURCE_IDS})`;

export class PostgresFindingRepository implements FindingRepository {
  readonly #pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.#pool = pool;
  }

  saveImport(findings: CleanFinding[], run: ImportRun): Promise<SaveResult> {
    return withTransaction(this.#pool, LOCK_KEYS.import, async (client) => {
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
      await client.query(UNFLAG_UNSHARED_SOURCE_IDS);

      const importKeys = findings.map((finding) => finding.importKey);
      const { rows: [counts] } = await client.query<{ copies: number; shared: number }>(
        `SELECT count(*) FILTER (WHERE duplicate_of IS NOT NULL)::int AS copies,
                count(*) FILTER (WHERE 'duplicate_source_id' = ANY (issues))::int AS shared
         FROM findings WHERE import_key = ANY ($1::text[])`,
        [importKeys],
      );
      const copies = counts?.copies ?? 0;
      const sharedSourceIds = counts?.shared ?? 0;

      const issues = sharedSourceIds > 0 ? { ...run.issueCounts, duplicate_source_id: sharedSourceIds } : run.issueCounts;
      await client.query(
        `UPDATE ingest_runs SET finished_at = now(), total = $2, inserted = $3, updated = $4, issues = $5
         WHERE id = $1`,
        [runId, findings.length, inserted, updated, JSON.stringify(issues)],
      );

      return { inserted, updated, unchanged: findings.length - inserted - updated, copies, sharedSourceIds, issues };
    });
  }

  search(criteria: SearchCriteria, signal?: AbortSignal): Promise<SearchPage> {
    return queries.search(this.#pool, criteria, signal);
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

  countTypes(): Promise<TypeCounts> {
    return queries.countTypes(this.#pool);
  }

  listCases(): Promise<CaseList> {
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

function toRecord(finding: CleanFinding): Record<Column, unknown> {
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
