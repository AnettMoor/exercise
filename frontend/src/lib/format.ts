import type { FindingType, IssueFlag, Language, MatchKind, SearchSort, SearchView } from '@findings/types';

// 2026-09-10T11:11:30Z -> 2026-09-10 11:11:30Z
export function formatTime(iso: string | null): string {
  return iso ? iso.replace('T', ' ') : 'no time';
}

export function formatCases(caseIds: string[]): string {
  return caseIds.length ? caseIds.join(', ') : 'no case';
}

export const NO_ENTITY = '(no entity)';
export const NO_SOURCE = 'no source';

export const TYPE_LABELS: Record<FindingType, string> = {
  domain: 'domain',
  ip: 'IP',
  email: 'email',
  username: 'username',
  pseudonym: 'pseudonym',
  wallet: 'wallet',
  unknown: 'unknown',
};

export const ISSUE_TEXT: Record<IssueFlag, string> = {
  malformed_record: 'The record was not a JSON object',
  missing_source_id: 'No id in the source',
  missing_entity: 'No entity',
  unknown_type: 'Type not recognised',
  type_mismatch: 'Declared type does not match the entity',
  unrecognised_format: 'Entity is not in a known format for its declared type',
  missing_timestamp: 'No time',
  invalid_timestamp: 'Time could not be read (no UTC offset or not a date)',
  missing_case: 'No case',
  invalid_case_id: 'Invalid case id',
  missing_source_url: 'No source URL',
  invalid_source_url: 'Source is not a valid URL',
  unsafe_source_url: 'Source uses an unsafe scheme (not http or https)',
  missing_notes: 'No notes',
  html_in_notes: 'Notes contain HTML, shown as text',
  suspicious_instructions: 'Contains instructions aimed at an AI assistant',
  hidden_characters: 'Invisible characters were removed',
  duplicate_source_id: 'Another record has the same source id',
};

// Issues that mean the content itself should be treated with care.
export const WARNING_ISSUES = new Set<IssueFlag>(['suspicious_instructions', 'html_in_notes', 'unsafe_source_url', 'hidden_characters']);

export const MATCH_TEXT: Record<MatchKind, string> = {
  exact_entity: 'exact entity',
  source_id: 'source id',
  case: 'case',
  text: 'words',
  entity_substring: 'part of entity',
  notes_substring: 'part of notes',
  fuzzy: 'similar spelling',
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  et: 'Estonian',
  en: 'English',
  unknown: 'unknown',
};

export const VIEW_LABELS: Record<SearchView, string> = {
  all: 'All results',
  unique: 'Unique results',
};

export const SORT_LABELS: Record<SearchSort, string> = {
  relevance: 'Best match',
  newest: 'Newest first',
  oldest: 'Oldest first',
};

// The keys of a label map, in the order written. The map's type makes it list every value,
// so this is how the UI gets the full list of a union without repeating it.
export function keysOf<T extends string>(labels: Record<T, unknown>): T[] {
  return Object.keys(labels) as T[];
}
