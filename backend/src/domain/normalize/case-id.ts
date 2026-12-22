import type { IssueFlag } from '../issues.js';

const CASE_ID = /^C-\d+$/;

// caseId comes as a string, an array of strings (one finding in several cases) or null.
export function parseCaseIds(raw: unknown): { caseIds: string[]; issues: IssueFlag[] } {
  const values = raw === null || raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const caseIds = new Set<string>();
  const issues: IssueFlag[] = [];

  for (const value of values) {
    const id = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (CASE_ID.test(id)) {
      caseIds.add(id);
    } else if (!issues.includes('invalid_case_id')) {
      issues.push('invalid_case_id');
    }
  }
  if (caseIds.size === 0) issues.push('missing_case');
  return { caseIds: [...caseIds], issues };
}
