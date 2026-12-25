// Maps results to the REST-only response shapes. The parts MCP uses too are in shared/dto.ts.
import type { SearchHitDto } from '@findings/types';
import type { SearchHit } from '../../application/ports.js';
import { defangUrl } from '../../domain/normalize/defang.js';
import { isRecord } from '../../domain/values.js';
import { toFindingDto } from '../shared/dto.js';

export function toHitDto(hit: SearchHit): SearchHitDto {
  return { ...hit, finding: toFindingDto(hit.finding) };
}

// The source record as it was, except its sourceUrl, which is defanged like everywhere else.
// MCP leaves the raw record out altogether.
export function defangRaw(raw: unknown): unknown {
  if (!isRecord(raw) || typeof raw['sourceUrl'] !== 'string') return raw;
  return { ...raw, sourceUrl: defangUrl(raw['sourceUrl']) };
}
