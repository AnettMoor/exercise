import type { Finding } from '../domain/finding.js';
import { parseSourceId } from '../domain/normalize/source-id.js';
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
    // Without an entity there is nothing to have seen again: every other record without one
    // would match.
    stored.finding.entity ? repository.getRelated(stored, RELATED_LIMIT) : [],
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

// The id in the source file is not unique (F-10578, F-10401), so this returns a list. It may be
// written in any spelling the search box accepts (f10578, 10578); other ids are matched as given,
// ignoring case.
export async function findBySourceId(
  repository: Pick<FindingRepository, 'findBySourceId'>,
  sourceId: string,
): Promise<Finding[]> {
  const trimmed = sourceId.trim();
  return trimmed ? repository.findBySourceId(parseSourceId(trimmed) ?? trimmed) : [];
}

// A finding id (UUID) or a source id. Our id names one finding; a source id may name several.
export async function resolveFinding(repository: FindingRepository, id: string): Promise<FindingDetail[]> {
  const trimmed = id.trim();
  const byId = await getFinding(repository, trimmed);
  if (byId) return [byId];
  const matches = await findBySourceId(repository, trimmed);
  const details = await Promise.all(matches.map((finding) => getFinding(repository, finding.id)));
  return details.filter((detail): detail is FindingDetail => detail !== null);
}
