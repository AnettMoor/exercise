// Maps findings to the response shapes REST and MCP share. Every URL is defanged here, source URLs
// whole and URLs inside the entity and notes where they occur, so nothing that leaves the server
// can turn into a live link (README: Source links).
import type { CaseDto, FindingDto } from '@findings/types';
import type { CaseSummary } from '../../application/ports.js';
import type { Finding } from '../../domain/finding.js';
import { defangSourceUrl, defangUrl, defangUrlsInText } from '../../domain/normalize/defang.js';

// 2026-09-10T11:11:30Z; milliseconds only when the source had them.
function zulu(date: Date): string {
  return date.toISOString().replace('.000Z', 'Z');
}

const defang = (value: string | null) => (value === null ? null : defangUrl(value));
// Free text a source wrote, with any URL inside it defanged.
const defangText = (value: string) => defangUrlsInText(value).text;

export function toFindingDto(finding: Finding): FindingDto {
  return {
    id: finding.id,
    sourceId: defangText(finding.sourceId),
    type: finding.type,
    typeRaw: defangText(finding.typeRaw),
    entity: defangText(finding.entity),
    caseIds: finding.caseIds,
    sourceLabel: finding.sourceLabel,
    // The one form the UI turns back into a URL, so it must undo exactly.
    sourceUrl: finding.sourceUrl === null ? null : defangSourceUrl(finding.sourceUrl),
    sourceRaw: defang(finding.sourceRaw),
    observedAt: finding.observedAt ? zulu(finding.observedAt) : null,
    observedRaw: finding.observedRaw === null ? null : defangText(finding.observedRaw),
    notes: finding.notes === null ? null : defangText(finding.notes),
    lang: finding.lang,
    issues: finding.issues,
    duplicateOf: finding.duplicateOf,
    ingestedAt: zulu(finding.ingestedAt),
  };
}

export function toCaseDto(summary: CaseSummary): CaseDto {
  return {
    ...summary,
    firstSeen: summary.firstSeen ? zulu(summary.firstSeen) : null,
    lastSeen: summary.lastSeen ? zulu(summary.lastSeen) : null,
  };
}
