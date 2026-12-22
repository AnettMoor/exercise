import type { FindingType, MatchKind } from '@findings/types';

// 2026-09-10T11:11:30Z -> 2026-09-10 11:11:30Z
export function formatTime(iso: string | null): string {
  return iso ? iso.replace('T', ' ') : '';
}

// The task's terms, with the term the data uses where it differs.
export const TYPE_LABELS: Record<FindingType, string> = {
  domain: 'domain',
  ip: 'IP',
  email: 'email',
  username: 'username',
  pseudonym: 'pseudonym',
  wallet: 'wallet',
  unknown: 'unknown',
};

export const DATA_TERMS: Partial<Record<FindingType, string>> = {
  username: 'handle',
  pseudonym: 'alias',
};

export const ISSUE_TEXT: Record<string, string> = {
  malformed_record: 'The record was not a JSON object',
  missing_source_id: 'No id in the source',
  missing_entity: 'No entity',
  unknown_type: 'Type not recognised',
  type_mismatch: 'Declared type does not match the entity',
  missing_timestamp: 'No time',
  invalid_timestamp: 'Time could not be read (no UTC offset or not a date)',
  missing_case: 'No case',
  invalid_case_id: 'Invalid case id',
  missing_source_url: 'No source URL',
  invalid_source_url: 'Source is not a valid URL',
  unsafe_source_url: 'Source uses an unsafe scheme (not http or https)',
  missing_notes: 'No notes',
  html_in_notes: 'Notes contain HTML, shown as text',
  suspicious_instructions: 'Notes contain instructions aimed at an AI assistant',
  hidden_characters: 'Invisible characters were removed',
  duplicate_source_id: 'Another record has the same source id',
};

// Issues that mean the content itself should be treated with care.
export const WARNING_ISSUES = new Set(['suspicious_instructions', 'html_in_notes', 'unsafe_source_url', 'hidden_characters']);

export const MATCH_TEXT: Record<MatchKind, string> = {
  exact_entity: 'exact entity',
  text: 'words',
  entity_substring: 'part of entity',
  notes_substring: 'part of notes',
  fuzzy: 'similar spelling',
};
