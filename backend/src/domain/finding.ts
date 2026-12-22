import type { IssueFlag } from './issues.js';

export const FINDING_TYPES = ['domain', 'ip', 'email', 'username', 'pseudonym', 'wallet', 'unknown'] as const;
export type FindingType = (typeof FINDING_TYPES)[number];

export type Language = 'et' | 'en' | 'unknown';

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
