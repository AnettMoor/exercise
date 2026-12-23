import type { CleanFinding } from '../finding.js';
import type { IssueFlag } from '../issues.js';
import { parseCaseIds } from './case-id.js';
import { displayEntity, trimEntity } from './entity.js';
import { canonicalJson, findingId, sha256 } from './hash.js';
import { describeInstructions } from './instructions.js';
import { detectLanguage } from './language.js';
import { cleanNotes } from './notes.js';
import { parseSource } from './source-url.js';
import { rawText } from './text.js';
import { parseTimestamp } from './timestamp.js';
import { resolveType } from './type.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Never throws and never drops a record: whatever is wrong ends up in `issues`.
export function cleanFinding(raw: unknown): CleanFinding {
  const record = isRecord(raw) ? raw : {};
  const issues: IssueFlag[] = isRecord(raw) ? [] : ['malformed_record'];

  const sourceId = rawText(record['id'])?.trim() ?? '';
  if (!sourceId) issues.push('missing_source_id');

  const { entity: trimmed, entityRaw, issues: entityIssues } = trimEntity(record['entity']);
  issues.push(...entityIssues);
  if (!trimmed) issues.push('missing_entity');

  const typed = resolveType(record['type'], trimmed);
  const entity = displayEntity(trimmed, typed.type);
  const time = parseTimestamp(record['observedAt']);
  const cases = parseCaseIds(record['caseId']);
  const source = parseSource(record['sourceUrl']);
  const notes = cleanNotes(record['notes']);
  issues.push(...typed.issues, ...time.issues, ...cases.issues, ...source.issues, ...notes.issues);

  const typeRaw = rawText(record['type']) ?? '';
  // Notes are checked by cleanNotes. Every other field a source writes freely is checked here,
  // because all of them reach the MCP endpoint.
  const sourceText = [sourceId, entity, typeRaw, time.observedRaw ?? '', source.sourceRaw ?? ''];
  if (sourceText.some((text) => describeInstructions(text).length > 0)) issues.push('suspicious_instructions');

  const withoutId = Object.fromEntries(Object.entries(record).filter(([key]) => key !== 'id'));
  const importKey = sha256(canonicalJson(raw));

  return {
    id: findingId(importKey),
    sourceId,
    importKey,
    exactKey: sha256(canonicalJson(isRecord(raw) ? withoutId : raw)),
    // Near copies share this: same thing, seen at the same time, at the same place, in the same
    // cases, saying the same. Notes count, so the unique view never hides a different note.
    dedupKey: JSON.stringify([
      typed.type,
      entity.toLowerCase(),
      source.canonical ?? '',
      time.observedAt?.toISOString() ?? time.observedRaw ?? '',
      [...cases.caseIds].sort(),
      notes.notes?.toLowerCase().replace(/\s+/g, ' ').trim() ?? '',
    ]),
    type: typed.type,
    typeRaw,
    entity,
    entityRaw,
    sourceLabel: source.sourceLabel,
    sourceUrl: source.sourceUrl,
    sourceRaw: source.sourceRaw,
    observedAt: time.observedAt,
    observedRaw: time.observedRaw,
    notes: notes.notes,
    lang: detectLanguage(notes.notes, trimmed),
    caseIds: cases.caseIds,
    issues: [...new Set(issues)],
    raw,
  };
}
