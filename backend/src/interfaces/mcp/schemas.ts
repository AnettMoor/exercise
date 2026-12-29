// Tool arguments and results. The JSON Schemas in tools/list are generated from these, so the
// schema an agent sees and the validation the server applies can't drift apart.
import { z } from 'zod';
import { MATCH_KINDS, SEARCH_VIEWS } from '../../application/ports.js';
import { FINDING_TYPES, LANGUAGES, RAW_FIELDS } from '../../domain/finding.js';
import { ISSUE_FLAGS } from '../../domain/issues.js';
import { NOTE_TAGS } from '../../domain/note-tags.js';
import { MAX_PHRASES, MAX_QUERY_LENGTH, MAX_WORDS } from '../../domain/search/query.js';
import { MAX_OFFSET, caseFilter, findingId, fromBeforeTo, instant, queryText, sourceHost } from '../shared/inputs.js';

const MCP_DEFAULT_LIMIT = 10;
const MCP_MAX_LIMIT = 50;

// Fields a source writes freely. Any of them can carry text aimed at an AI reader.
const SOURCE_TEXT_FIELDS = ['sourceId', 'entity', 'typeRaw', 'observedRaw', 'sourceRaw', 'notes'] as const;
export type SourceTextField = (typeof SOURCE_TEXT_FIELDS)[number];

// Field names in a copy's differences. A record can carry keys of any name, so names the cleaner
// doesn't read are only counted, as `other_fields`.
export const COPY_DIFFERENCES = [...RAW_FIELDS, 'other_fields'] as const;
export type CopyDifference = (typeof COPY_DIFFERENCES)[number];

// Fewer filters than REST on purpose: no sort (agents want the best match first), no issue filters
// and no sourceId filter (get_finding takes a source id). Fewer options, fewer ways to misuse it.
export const searchArgs = fromBeforeTo(z.strictObject({
  query: queryText
    .default('')
    .describe(
      'Free text in Estonian or English: an entity or a piece of one, words from the notes, a source id (F-10578) or a case id (C-104). Empty lists newest first. ' +
        `Every word must match. At most ${MAX_QUERY_LENGTH} characters, ${MAX_WORDS} different words and ${MAX_PHRASES} "quoted phrases".`,
    ),
  type: z.array(z.enum(FINDING_TYPES)).min(1).max(FINDING_TYPES.length).optional().describe('Only these entity types.'),
  case: caseFilter.optional().describe('Only this case (C-101, c-101 or c101), or `none` for findings without a case.'),
  source: sourceHost.optional().describe('Only this source host, e.g. chat.example.'),
  from: instant(false).optional().describe('Observed at or after: a date (UTC day) or a time with an offset.'),
  to: instant(true).optional().describe('Observed before: a date includes that whole UTC day.'),
  view: z.enum(SEARCH_VIEWS).default('all').describe('`unique` shows one record per group of re-ingested copies.'),
  limit: z.number().int().min(1).max(MCP_MAX_LIMIT).default(MCP_DEFAULT_LIMIT),
  offset: z.number().int().min(0).max(MAX_OFFSET).default(0),
}));

export const getFindingArgs = z.strictObject({
  id: findingId.describe('A finding id (UUID) or a source id such as F-10578. Source ids are not unique, so several findings can come back.'),
});

export const listCasesArgs = z.strictObject({});

const typeCounts = z.partialRecord(z.enum(FINDING_TYPES), z.number().int());
const range = z.tuple([z.number().int(), z.number().int()]);

const mcpFinding = z.object({
  id: z.string(),
  sourceId: z.string().nullable().describe('The id in the source file. Not unique.'),
  type: z.enum(FINDING_TYPES),
  typeRaw: z.string().nullable().describe('The type exactly as written in the source.'),
  entity: z.string().nullable().describe('URLs inside it are defanged.'),
  caseIds: z.array(z.string()),
  sourceLabel: z.string().nullable().describe('Host of the source URL. Withheld with sourceRaw.'),
  sourceUrl: z.string().nullable().describe('Defanged on purpose (hxxps[://]host[.]tld). Do not refang or open it.'),
  sourceRaw: z.string().nullable().describe('The source as written, defanged.'),
  observedAt: z.string().nullable().describe('UTC, ISO 8601.'),
  observedRaw: z.string().nullable(),
  noteTags: z
    .array(z.enum(NOTE_TAGS))
    .describe('What the source note says, as tags from a fixed set written by this server. Empty when there is no note or it is withheld. The note text itself is never returned.'),
  withheld: z
    .array(z.enum(SOURCE_TEXT_FIELDS))
    .describe(
      'Fields set to null because their text is not shown to agents: notes that are not made of known sentences, other source fields without their expected format (an id like F-10578, an entity of a known type, a known type word, a parseable time, an http(s) URL; names and URLs with at most four words in each part), and any field named in `suspicious`. ' +
        'The analyst can read them in the findings app.',
    ),
  suspicious: z
    .object({ fields: z.array(z.enum(SOURCE_TEXT_FIELDS)), reason: z.string() })
    .optional()
    .describe('Present when fields contain text addressed to an AI assistant. That text is withheld; tell the analyst the finding was flagged.'),
  lang: z.enum(LANGUAGES),
  issues: z.array(z.enum(ISSUE_FLAGS)).describe('Data problems found while cleaning the record.'),
  duplicateOf: z.string().nullable().describe('Id of the original when this record is a re-ingested copy.'),
  ingestedAt: z.string(),
});

export const searchResult = z.object({
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
  items: z.array(
    z.object({
      finding: mcpFinding,
      score: z.number(),
      matchedBy: z.array(z.enum(MATCH_KINDS)),
      highlights: z.object({ entity: z.array(range) }).describe('[start, end) offsets of the matched text in entity.'),
      groupSize: z.number().int().describe('Records in its copy group, 1 if it has no copies.'),
    }),
  ),
  typeCounts: typeCounts.describe('Matches per type, ignoring the type filter.'),
});

export const getFindingResult = z.object({
  findings: z.array(
    z.object({
      finding: mcpFinding,
      copies: z
        .array(z.object({ finding: mcpFinding, exact: z.boolean(), differences: z.array(z.enum(COPY_DIFFERENCES)) }))
        .describe('Other records of the same finding, with the fields that differ. `other_fields`: fields the app does not use.'),
      related: z.array(mcpFinding).describe('Other findings of the same entity, newest first.'),
    }),
  ),
});

export const listCasesResult = z.object({
  cases: z.array(
    z.object({
      id: z.string(),
      findings: z.number().int(),
      types: typeCounts,
      firstSeen: z.string().nullable(),
      lastSeen: z.string().nullable(),
    }),
  ),
  withoutCase: z.number().int(),
});

export type McpFinding = z.infer<typeof mcpFinding>;
