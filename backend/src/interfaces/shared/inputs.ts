// Input validation used by both REST query parameters and MCP tool arguments.
import express from 'express';
import { z } from 'zod';
import { CASE_ID, parseCaseId } from '../../domain/normalize/case-id.js';
import { parseSourceId } from '../../domain/normalize/source-id.js';
import { queryProblem } from '../../domain/search/query.js';

// The frontend stops paging at the same offset, so it lives in @findings/types.
export { MAX_OFFSET } from '@findings/types';
const DAY_MS = 24 * 60 * 60 * 1000;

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
    if (problem) ctx.addIssue({ code: 'custom', message: `Query too long: ${problem}` });
  });

// `none` asks for findings without a case. A case id may be written C-104, c-104 or c104.
export const caseFilter = z
  .union([z.literal('none'), z.string().trim().regex(CASE_ID, 'Expected a case id like C-101, or none')])
  // The regex has already matched, so parseCaseId can't return null here.
  .transform((value) => (value === 'none' ? null : parseCaseId(value)!));

// A source host such as chat.example, lowercase like the stored hosts. 253 is the longest a host
// name can be.
export const sourceHost = z.string().trim().min(1).max(253).toLowerCase();

// A finding id (UUID) or a source id such as F-10578.
export const findingId = z.string().trim().min(1).max(100);

// A source id in any spelling the search box accepts (F-10578, f10578, 10578); other ids as given.
export const sourceIdFilter = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .transform((value) => parseSourceId(value) ?? value);

export const fromBeforeTo = <T extends z.ZodType<{ from?: Date; to?: Date }>>(schema: T): T =>
  schema.refine((p) => !p.from || !p.to || p.from < p.to, { message: 'The from date must be before the to date', path: ['from'] });

// Responses are about data that changes with every import, so nothing is cached.
export const noStore: express.RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};
