import type { IssueFlag } from '../issues.js';

// C-104, c-104 and c104 all name case C-104. The search box (finding-queries.ts) and the
// frontend (lib/route.ts) accept the same spellings.
export const CASE_ID = /^[cC]-?(\d+)$/;

export function parseCaseId(text: string): string | null {
  const digits = CASE_ID.exec(text.trim())?.[1];
  return digits === undefined ? null : `C-${digits}`;
}

// caseId comes as a string, an array of strings (one finding in several cases) or null.
export function parseCaseIds(raw: unknown): { caseIds: string[]; issues: IssueFlag[] } {
  const values = raw === null || raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const caseIds = new Set<string>();
  const issues: IssueFlag[] = [];

  for (const value of values) {
    const id = typeof value === 'string' ? parseCaseId(value) : null;
    if (id) {
      caseIds.add(id);
    } else if (!issues.includes('invalid_case_id')) {
      issues.push('invalid_case_id');
    }
  }
  if (caseIds.size === 0) issues.push('missing_case');
  return { caseIds: [...caseIds], issues };
}
