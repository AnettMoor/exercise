// Maps results to the REST-only response shapes. The parts MCP uses too are in shared/dto.ts.
import type { SearchHitDto } from '@findings/types';
import type { SearchHit } from '../../application/ports.js';
import { defangUrl, defangUrlsInText } from '../../domain/normalize/defang.js';
import { mergeRanges } from '../../domain/search/highlight.js';
import { isRecord } from '../../domain/values.js';
import { toFindingDto } from '../shared/dto.js';

// The entity and notes go out with their URLs defanged, so the highlights move with them.
export function toHitDto(hit: SearchHit): SearchHitDto {
  const entity = defangUrlsInText(hit.finding.entity);
  const notes = defangUrlsInText(hit.finding.notes ?? '');
  return {
    ...hit,
    finding: toFindingDto(hit.finding),
    highlights: {
      entity: mergeRanges(hit.highlights.entity.map(entity.mapRange)),
      notes: mergeRanges(hit.highlights.notes.map(notes.mapRange)),
    },
  };
}

// The source record as it was, except that every URL in it is defanged: its sourceUrl whole, like
// everywhere else, and URLs inside any other string, key names included. MCP leaves the raw record
// out altogether.
export function defangRaw(raw: unknown): unknown {
  if (!isRecord(raw)) return defangValue(raw);
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [
      defangUrlsInText(key).text,
      key === 'sourceUrl' && typeof value === 'string' ? defangUrl(value) : defangValue(value),
    ]),
  );
}

function defangValue(value: unknown): unknown {
  if (typeof value === 'string') return defangUrlsInText(value).text;
  if (Array.isArray(value)) return value.map(defangValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [defangUrlsInText(key).text, defangValue(inner)]));
  }
  return value;
}
