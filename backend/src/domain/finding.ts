import type { IssueFlag } from './issues.js';

export const FINDING_TYPES = ['domain', 'ip', 'email', 'username', 'pseudonym', 'wallet', 'unknown'] as const;
export type FindingType = (typeof FINDING_TYPES)[number];

export type TypeCounts = Partial<Record<FindingType, number>>;

export const LANGUAGES = ['et', 'en', 'unknown'] as const;
export type Language = (typeof LANGUAGES)[number];

// The fields of a source record the cleaner reads. Any other key is only kept in `raw`.
export const RAW_FIELDS = ['id', 'type', 'entity', 'observedAt', 'caseId', 'sourceUrl', 'notes'] as const;
export type RawField = (typeof RAW_FIELDS)[number];

// A stored finding as the app reads it.
export interface Finding {
  id: string;
  sourceId: string;
  type: FindingType;
  typeRaw: string;
  entity: string;
  caseIds: string[];
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceRaw: string | null;
  observedAt: Date | null;
  observedRaw: string | null;
  notes: string | null;
  lang: Language;
  issues: IssueFlag[];
  duplicateOf: string | null;
  ingestedAt: Date;
}

// Half-open character range [start, end) into a text, for highlighting.
export type Range = [start: number, end: number];

// A record cleaned for storage. The *Raw fields keep the value exactly as it came in.
export interface CleanFinding {
  id: string; // stable: derived from importKey
  sourceId: string;
  importKey: string;
  exactKey: string;
  dedupKey: string;
  type: FindingType;
  typeRaw: string;
  entity: string;
  entityRaw: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceRaw: string | null;
  observedAt: Date | null;
  observedRaw: string | null;
  notes: string | null;
  lang: Language;
  caseIds: string[];
  issues: IssueFlag[];
  raw: unknown;
}
