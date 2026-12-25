import { FINDING_TYPES, type FindingType } from '../domain/finding.js';
import type { FindingRepository } from './ports.js';

// Every type with its number of findings, zero included, in a fixed order.
export async function listTypes(repository: Pick<FindingRepository, 'countTypes'>): Promise<{ type: FindingType; count: number }[]> {
  const counts = await repository.countTypes();
  return FINDING_TYPES.map((type) => ({ type, count: counts[type] ?? 0 }));
}
