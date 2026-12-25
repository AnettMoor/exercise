import type { CaseList, FindingRepository } from './ports.js';

export async function listCases(repository: Pick<FindingRepository, 'listCases'>): Promise<CaseList> {
  return repository.listCases();
}
