// What the backend and the frontend must agree on: the limits and spellings the API accepts, and
// the REST API's response shapes. This file has no imports and only erasable TypeScript, so both
// sides use it as is: Vite bundles it, and Node runs it with its built-in type stripping.

// The API refuses an offset past this.
export const MAX_OFFSET = 10_000;

// The longest search query, counted after collapsing spaces and removing hidden characters.
export const MAX_QUERY_LENGTH = 200;

// C-104, c-104 and c104 all name case C-104, in the search box and the case filter alike.
export const CASE_ID = /^[cC]-?(\d+)$/;

export function parseCaseId(text: string): string | null {
  const digits = CASE_ID.exec(text.trim())?.[1];
  return digits === undefined ? null : `C-${digits}`;
}

// Response shapes. Times are UTC in ISO 8601 with Z (`2026-09-10T11:11:30Z`). Source URLs are
// always defanged (`hxxps[://]chat[.]example/1`).

export interface HealthResponse {
  status: 'ok' | 'error';
  db: 'ok' | 'error';
}

export type FindingType = 'domain' | 'ip' | 'email' | 'username' | 'pseudonym' | 'wallet' | 'unknown';
export type Language = 'et' | 'en' | 'unknown';
export type MatchKind = 'exact_entity' | 'source_id' | 'case' | 'text' | 'entity_substring' | 'notes_substring' | 'fuzzy';
export type SearchView = 'all' | 'unique';
export type SearchSort = 'relevance' | 'newest' | 'oldest';
export type TypeCounts = Partial<Record<FindingType, number>>;

export type IssueFlag =
  | 'malformed_record'
  | 'missing_source_id'
  | 'missing_entity'
  | 'unknown_type'
  | 'type_mismatch'
  | 'unrecognised_format'
  | 'missing_timestamp'
  | 'invalid_timestamp'
  | 'missing_case'
  | 'invalid_case_id'
  | 'missing_source_url'
  | 'invalid_source_url'
  | 'unsafe_source_url'
  | 'missing_notes'
  | 'html_in_notes'
  | 'suspicious_instructions'
  | 'hidden_characters'
  | 'duplicate_source_id';
export type IssueCounts = Partial<Record<IssueFlag, number>>;

// [start, end) offsets in UTF-16 code units, as used by String.prototype.slice.
export type Range = [number, number];

export interface FindingDto {
  id: string;
  sourceId: string; // the id in the source file, not unique
  type: FindingType;
  typeRaw: string; // the type exactly as written in the source
  entity: string;
  caseIds: string[];
  sourceLabel: string | null; // host of the source URL
  sourceUrl: string | null; // defanged
  sourceRaw: string | null; // defanged
  observedAt: string | null;
  observedRaw: string | null; // the timestamp as written in the source
  notes: string | null; // untrusted text, never render as HTML
  lang: Language;
  issues: IssueFlag[];
  duplicateOf: string | null; // id of the original when this record is a copy
  ingestedAt: string;
}

export interface SearchHitDto {
  finding: FindingDto;
  score: number;
  matchedBy: MatchKind[];
  highlights: { entity: Range[]; notes: Range[] };
  groupSize: number;
}

export interface SearchResponse {
  total: number;
  limit: number;
  offset: number;
  items: SearchHitDto[];
  typeCounts: TypeCounts; // for the query, ignoring the type filter
  issueCounts: IssueCounts; // for the query and the other filters, ignoring the issue filter
}

export interface CopyDto {
  finding: FindingDto;
  exact: boolean;
  differences: string[];
}

export interface FindingDetailResponse {
  finding: FindingDto;
  raw: unknown; // the source record, with its sourceUrl defanged
  copies: CopyDto[];
  related: FindingDto[];
}

// 409 from /api/findings/:id when a source id is shared by several findings.
export interface AmbiguousIdResponse {
  error: { code: 'ambiguous_id'; message: string };
  choices: FindingDto[];
}

export interface CaseDto {
  id: string;
  findings: number;
  types: TypeCounts;
  firstSeen: string | null;
  lastSeen: string | null;
}

export interface CasesResponse {
  cases: CaseDto[];
  withoutCase: number;
}

export interface TypesResponse {
  types: { type: FindingType; count: number }[];
}

export interface ErrorResponse {
  error: {
    code: 'bad_request' | 'forbidden' | 'not_found' | 'rate_limited' | 'timeout' | 'internal';
    message: string;
    details?: { path: string; message: string }[];
  };
}
