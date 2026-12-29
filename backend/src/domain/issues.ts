// Data problems found while cleaning a record. The record is always kept; the flags say what was wrong.
export const ISSUE_FLAGS = [
  'malformed_record', // not a JSON object
  'missing_source_id',
  'missing_entity',
  'unknown_type', // type missing or not one we know; the entity may still say what it is
  'type_mismatch', // declared type contradicts the entity
  'unrecognised_format', // declared type kept, but the entity has no format known for it
  'missing_timestamp',
  'invalid_timestamp', // no UTC offset, epoch seconds, or not a date at all
  'missing_case',
  'invalid_case_id',
  'missing_source_url',
  'invalid_source_url', // not a URL, e.g. no scheme
  'unsafe_source_url', // javascript:, data: or any other non-http(s) scheme
  'missing_notes',
  'html_in_notes',
  'suspicious_instructions', // text aimed at an LLM reading the data
  'hidden_characters', // invisible or bidi characters removed from entity, notes or source
  'duplicate_source_id', // another record has the same id; set by the repository across all rows
] as const;

export type IssueFlag = (typeof ISSUE_FLAGS)[number];
