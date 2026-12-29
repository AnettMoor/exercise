import type { CleanFinding, Finding, FindingType, Range, TypeCounts } from '../domain/finding.js';
import type { GlossaryConcept } from '../domain/glossary.js';
import type { IssueFlag } from '../domain/issues.js';
import type { ParsedQuery } from '../domain/search/query.js';

export type IssueCounts = Partial<Record<IssueFlag, number>>;

export interface SourceData {
  location: string;
  declaredCount: number | null; // what the source says it contains, if it says
  records: unknown[];
}

export interface FindingSource {
  read(): Promise<SourceData>;
}

export interface ImportRun {
  location: string;
  startedAt: Date;
  issueCounts: IssueCounts;
}

export interface SaveResult {
  inserted: number;
  updated: number; // existing rows whose cleaned values changed (e.g. after a rule change)
  unchanged: number;
  copies: number; // imported rows that are copies of an earlier row
  sharedSourceIds: number; // imported rows whose source id is used by another row
  issues: IssueCounts; // the run's issue counts with duplicate_source_id added
}

export interface SearchFilters {
  types?: FindingType[];
  caseId?: string | null; // null: findings without a case
  source?: string; // source label (URL host)
  sourceId?: string; // the id in the source file, ignoring case
  from?: Date; // observed at or after
  to?: Date; // observed before
  hasIssues?: boolean;
  issues?: IssueFlag[]; // any of these
}

export const SEARCH_SORTS = ['relevance', 'newest', 'oldest'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
// unique: one row per copy group, its best match
export const SEARCH_VIEWS = ['all', 'unique'] as const;
export type SearchView = (typeof SEARCH_VIEWS)[number];

export interface SearchCriteria {
  query: ParsedQuery;
  filters: SearchFilters;
  view: SearchView;
  sort: SearchSort;
  limit: number;
  offset: number;
}

// How a result matched, so the UI and MCP can explain it.
export const MATCH_KINDS = ['exact_entity', 'source_id', 'case', 'text', 'entity_substring', 'notes_substring', 'fuzzy'] as const;
export type MatchKind = (typeof MATCH_KINDS)[number];

export interface SearchHit {
  finding: Finding;
  score: number;
  matchedBy: MatchKind[];
  highlights: { entity: Range[]; notes: Range[] };
  groupSize: number; // records in its copy group, 1 if it has no copies
}

export interface SearchPage {
  total: number;
  items: SearchHit[];
  typeCounts: TypeCounts; // for the current query, ignoring the type filter
  issueCounts: IssueCounts; // for the current query and the other filters, ignoring the issue filter
}

export interface StoredFinding {
  finding: Finding;
  raw: unknown;
  exactKey: string;
  dedupKey: string;
}

export interface CaseSummary {
  id: string;
  findings: number;
  types: TypeCounts;
  firstSeen: Date | null;
  lastSeen: Date | null;
}

export interface CaseList {
  cases: CaseSummary[];
  withoutCase: number; // findings that belong to no case
}

export interface FindingRepository {
  // Saves the whole import atomically: all findings or none.
  saveImport(findings: CleanFinding[], run: ImportRun): Promise<SaveResult>;
  // Stops the search when `signal` aborts. Throws QueryTimeoutError when it runs too long.
  search(criteria: SearchCriteria, signal?: AbortSignal): Promise<SearchPage>;
  getById(id: string): Promise<StoredFinding | null>;
  getCopyGroup(dedupKey: string): Promise<StoredFinding[]>;
  getRelated(finding: StoredFinding, limit: number): Promise<Finding[]>;
  findBySourceId(sourceId: string): Promise<Finding[]>; // ignoring case
  countTypes(): Promise<TypeCounts>; // all findings, by type
  listCases(): Promise<CaseList>;
}

export interface GlossaryData {
  location: string;
  concepts: GlossaryConcept[];
}

export interface GlossarySource {
  read(): Promise<GlossaryData>;
}

export interface GlossaryTerm {
  lang: string;
  term: string;
}

export interface GlossaryResult {
  concepts: number;
  terms: number;
  skipped: GlossaryTerm[]; // terms with nothing searchable in them, such as stopwords
  incomplete: number[]; // concepts (by position in the file) left with fewer than two languages
}

export interface GlossaryRepository {
  // Replaces the whole glossary atomically.
  replaceGlossary(concepts: GlossaryConcept[]): Promise<GlossaryResult>;
}
