// Maps findings to the REST response shapes. Every source URL is defanged here, so nothing
// that leaves the API can turn into a live link (README: Source links).
import type { CaseDto, FindingDto, SearchHitDto } from '@findings/types';
import type { CaseSummary, SearchHit } from '../../application/ports.js';
import type { Finding } from '../../domain/finding.js';
import { defangSourceUrl, defangUrl } from '../../domain/normalize/defang.js';

// 2026-09-10T11:11:30Z; milliseconds only when the source had them.
export function zulu(date: Date): string {
  return date.toISOString().replace('.000Z', 'Z');
}

const defang = (value: string | null) => (value === null ? null : defangUrl(value));

export function toFindingDto(finding: Finding): FindingDto {
  return {
    id: finding.id,
    sourceId: finding.sourceId,
    type: finding.type,
    typeRaw: finding.typeRaw,
    entity: finding.entity,
    caseIds: finding.caseIds,
    sourceLabel: finding.sourceLabel,
    // The one form the UI turns back into a URL, so it must undo exactly.
    sourceUrl: finding.sourceUrl === null ? null : defangSourceUrl(finding.sourceUrl),
    sourceRaw: defang(finding.sourceRaw),
    observedAt: finding.observedAt ? zulu(finding.observedAt) : null,
    observedRaw: finding.observedRaw,
    notes: finding.notes,
    lang: finding.lang,
    issues: finding.issues,
    duplicateOf: finding.duplicateOf,
    ingestedAt: zulu(finding.ingestedAt),
  };
}

export function toHitDto(hit: SearchHit): SearchHitDto {
  return { ...hit, finding: toFindingDto(hit.finding) };
}

export function toCaseDto(summary: CaseSummary): CaseDto {
  return {
    ...summary,
    firstSeen: summary.firstSeen ? zulu(summary.firstSeen) : null,
    lastSeen: summary.lastSeen ? zulu(summary.lastSeen) : null,
  };
}

// The source record as it was, except its sourceUrl, which is defanged like everywhere else.
export function defangRaw(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || !('sourceUrl' in raw)) return raw;
  const { sourceUrl } = raw;
  return typeof sourceUrl === 'string' ? { ...raw, sourceUrl: defangUrl(sourceUrl) } : raw;
}
