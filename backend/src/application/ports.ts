import type { CleanFinding } from '../domain/finding.js';
import type { IssueFlag } from '../domain/issues.js';

export type IssueCounts = Partial<Record<IssueFlag, number>>;

export interface SourceData {
  location: string;
  declaredCount: number | null; // what the source says it contains, if it says
  records: unknown[];
}

export interface FindingSource {
  read(): Promise<SourceData>;
}

export interface ImportRun {
  location: string;
  startedAt: Date;
  issueCounts: IssueCounts;
}

export interface SaveResult {
  inserted: number;
  updated: number; // existing rows whose cleaned values changed (e.g. after a rule change)
  unchanged: number;
  copies: number; // imported rows that are copies of an earlier row
  sharedSourceIds: number; // imported rows whose source id is used by another row
}

export interface FindingRepository {
  // Saves the whole import atomically: all findings or none.
  saveImport(findings: CleanFinding[], run: ImportRun): Promise<SaveResult>;
}
