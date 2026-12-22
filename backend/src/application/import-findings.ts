import type { CleanFinding } from '../domain/finding.js';
import { cleanFinding } from '../domain/normalize/finding.js';
import type { FindingRepository, FindingSource, IssueCounts, SaveResult } from './ports.js';

export interface ImportReport extends SaveResult {
  location: string;
  declaredCount: number | null;
  total: number;
  identical: number; // byte-for-byte repeats within the source, stored once
  issues: IssueCounts;
}

export interface ImportDeps {
  source: FindingSource;
  repository: Pick<FindingRepository, 'saveImport'>;
  now?: () => Date;
}

export async function importFindings({ source, repository, now = () => new Date() }: ImportDeps): Promise<ImportReport> {
  const startedAt = now();
  const data = await source.read();

  const byKey = new Map<string, CleanFinding>();
  for (const raw of data.records) {
    const finding = cleanFinding(raw);
    if (!byKey.has(finding.importKey)) byKey.set(finding.importKey, finding);
  }
  const findings = [...byKey.values()];

  const issues: IssueCounts = {};
  for (const flag of findings.flatMap((finding) => finding.issues)) {
    issues[flag] = (issues[flag] ?? 0) + 1;
  }

  const result = await repository.saveImport(findings, { location: data.location, startedAt, issueCounts: issues });

  return {
    location: data.location,
    declaredCount: data.declaredCount,
    total: data.records.length,
    identical: data.records.length - findings.length,
    issues: result.sharedSourceIds > 0 ? { ...issues, duplicate_source_id: result.sharedSourceIds } : issues,
    ...result,
  };
}
