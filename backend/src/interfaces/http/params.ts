// Query parameter validation. Unknown parameters are rejected, so a typo like `types=ip`
// gives a 400 instead of being silently ignored.
import { z } from 'zod';
import { SEARCH_SORTS, SEARCH_VIEWS } from '../../application/ports.js';
import { DEFAULT_LIMIT, MAX_LIMIT, type SearchRequest } from '../../application/search-findings.js';
import { FINDING_TYPES } from '../../domain/finding.js';
import { ISSUE_FLAGS } from '../../domain/issues.js';
import { MAX_OFFSET, caseFilter, findingId, fromBeforeTo, instant, queryText, sourceHost, sourceIdFilter } from '../shared/inputs.js';

const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/, 'Expected a whole number')
    .transform(Number)
    .pipe(z.number().min(min).max(max));

// `type=ip&type=email` or `type=ip,email`; the same for `issue`.
const list = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((value) => (Array.isArray(value) ? value : [value]).flatMap((part) => part.split(',')).map((part) => part.trim()))
    .pipe(z.array(z.enum(values)).min(1).max(values.length));

export const searchParams = fromBeforeTo(
  z.strictObject({
    q: queryText.optional(),
    type: list(FINDING_TYPES).optional(),
    case: caseFilter.optional(),
    source: sourceHost.optional(),
    sourceId: sourceIdFilter.optional(),
    from: instant(false).optional(),
    to: instant(true).optional(),
    hasIssues: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
    // Findings with any of these issues.
    issue: list(ISSUE_FLAGS).optional(),
    view: z.enum(SEARCH_VIEWS).optional(),
    sort: z.enum(SEARCH_SORTS).optional(),
    limit: integer(1, MAX_LIMIT).default(DEFAULT_LIMIT),
    offset: integer(0, MAX_OFFSET).default(0),
  }),
);

export type SearchParams = z.output<typeof searchParams>;

export function toSearchRequest(p: SearchParams): SearchRequest & { limit: number; offset: number } {
  return {
    query: p.q,
    filters: {
      types: p.type,
      caseId: p.case,
      source: p.source,
      sourceId: p.sourceId,
      from: p.from,
      to: p.to,
      hasIssues: p.hasIssues,
      issues: p.issue,
    },
    view: p.view,
    sort: p.sort,
    limit: p.limit,
    offset: p.offset,
  };
}

export const findingIdParams = z.strictObject({ id: findingId });
