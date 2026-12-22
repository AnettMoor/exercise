import { FINDING_TYPES, type FindingType } from '../domain/finding.js';
import type { FindingRepository } from './ports.js';

// Every type with its number of findings, zero included, in a fixed order.
export async function listTypes(
  repository: Pick<FindingRepository, 'search'>,
): Promise<{ type: FindingType; count: number }[]> {
  const page = await repository.search({
    query: { text: '', words: [], phrases: [] },
    filters: {},
    view: 'all',
    sort: 'newest',
    limit: 1,
    offset: 0,
  });
  return FINDING_TYPES.map((type) => ({ type, count: page.typeCounts[type] ?? 0 }));
}
