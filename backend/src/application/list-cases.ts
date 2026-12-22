import type { CaseSummary, FindingRepository } from './ports.js';

export interface CaseList {
  cases: CaseSummary[];
  withoutCase: number; // findings that belong to no case
}

export async function listCases(repository: Pick<FindingRepository, 'listCases'>): Promise<CaseList> {
  return repository.listCases();
}
