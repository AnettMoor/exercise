// Query parameter validation. Unknown parameters are rejected, so a typo like `types=ip`
// gives a 400 instead of being silently ignored.
import { z } from 'zod';
import { SEARCH_SORTS, SEARCH_VIEWS } from '../../application/ports.js';
import { DEFAULT_LIMIT, MAX_LIMIT, type SearchRequest } from '../../application/search-findings.js';
import { FINDING_TYPES } from '../../domain/finding.js';
import { ISSUE_FLAGS } from '../../domain/issues.js';
import { queryProblem } from '../../domain/search/query.js';

export const MAX_OFFSET = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const integer = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/, 'expected a whole number')
    .transform(Number)
    .pipe(z.number().min(min).max(max));

// `type=ip&type=email` or `type=ip,email`
const typeList = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => (Array.isArray(value) ? value : [value]).flatMap((part) => part.split(',')).map((part) => part.trim()))
  .pipe(z.array(z.enum(FINDING_TYPES)).min(1).max(FINDING_TYPES.length));

// A time with an explicit offset (no local times), or a date, which means that UTC day.
// As `to`, a date includes the whole day.
export const instant = (endOfDay: boolean) =>
  z.union([z.iso.datetime({ offset: true }), z.iso.date()]).transform((value) => {
    if (value.includes('T')) return new Date(value);
    const midnight = new Date(`${value}T00:00:00Z`);
    return endOfDay ? new Date(midnight.getTime() + DAY_MS) : midnight;
  });

// Over the limits is an error, never a silently shortened search. The raw length cap only keeps
// oversized input away from the parser; spaces and hidden characters don't count towards the limit.
export const queryText = z
  .string()
  .max(1000)
  .superRefine((value, ctx) => {
    const problem = queryProblem(value);
    if (problem) ctx.addIssue({ code: 'custom', message: `query too long: ${problem}` });
  });

// `none` asks for findings without a case.
export const caseFilter = z
  .union([z.literal('none'), z.string().regex(/^C-[0-9]+$/, 'expected a case id like C-101, or none')])
  .transform((value) => (value === 'none' ? null : value));

export const searchParams = z
  .strictObject({
    q: queryText.optional(),
    type: typeList.optional(),
    case: caseFilter.optional(),
    source: z.string().trim().min(1).max(253).optional(),
    sourceId: z.string().trim().min(1).max(100).optional(),
    from: instant(false).optional(),
    to: instant(true).optional(),
    hasIssues: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
    issue: z.enum(ISSUE_FLAGS).optional(),
    view: z.enum(SEARCH_VIEWS).optional(),
    sort: z.enum(SEARCH_SORTS).optional(),
    limit: integer(1, MAX_LIMIT).default(DEFAULT_LIMIT),
    offset: integer(0, MAX_OFFSET).default(0),
  })
  .refine((p) => !p.from || !p.to || p.from < p.to, { message: 'from must be before to', path: ['from'] });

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
      issue: p.issue,
    },
    view: p.view,
    sort: p.sort,
    limit: p.limit,
    offset: p.offset,
  };
}

// A finding id (UUID) or a source id such as F-10578.
export const findingIdParams = z.strictObject({
  id: z.string().trim().min(1).max(100),
});
