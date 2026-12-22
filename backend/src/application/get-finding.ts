import type { Finding } from '../domain/finding.js';
import { rawDifferences } from '../domain/search/differences.js';
import type { FindingRepository } from './ports.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RELATED_LIMIT = 50;

export interface CopyInfo {
  finding: Finding;
  exact: boolean; // identical apart from the id
  differences: string[]; // raw fields that differ from the requested finding
}

export interface FindingDetail {
  finding: Finding;
  raw: unknown; // the record exactly as it was in the source file
  copies: CopyInfo[]; // other records in the same copy group
  related: Finding[]; // other findings of the same entity, newest first
}

export async function getFinding(
  repository: Pick<FindingRepository, 'getById' | 'getCopyGroup' | 'getRelated'>,
  id: string,
): Promise<FindingDetail | null> {
  if (!UUID.test(id)) return null;
  const stored = await repository.getById(id);
  if (!stored) return null;

  const [group, related] = await Promise.all([
    repository.getCopyGroup(stored.dedupKey),
    repository.getRelated(stored, RELATED_LIMIT),
  ]);

  const copies = group
    .filter((member) => member.finding.id !== stored.finding.id)
    .map((member) => ({
      finding: member.finding,
      exact: member.exactKey === stored.exactKey,
      differences: rawDifferences(stored.raw, member.raw),
    }));

  return { finding: stored.finding, raw: stored.raw, copies, related };
}

// The id in the source file is not unique (F-10578, F-10401), so this returns a list.
export async function findBySourceId(
  repository: Pick<FindingRepository, 'findBySourceId'>,
  sourceId: string,
): Promise<Finding[]> {
  const trimmed = sourceId.trim();
  return trimmed ? repository.findBySourceId(trimmed) : [];
}
