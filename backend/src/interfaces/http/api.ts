// REST routes. They only validate input, call a use case and map the result.
import express from 'express';
import type { AmbiguousIdResponse, CasesResponse, FindingDetailResponse, SearchResponse, TypesResponse } from '@findings/types';
import { QueryTimeoutError } from '../../application/errors.js';
import { resolveFinding } from '../../application/get-finding.js';
import { listCases } from '../../application/list-cases.js';
import { listTypes } from '../../application/list-types.js';
import type { FindingRepository } from '../../application/ports.js';
import { searchFindings } from '../../application/search-findings.js';
import { defangUrlsInText } from '../../domain/normalize/defang.js';
import { abortOnClose, TIMEOUT_MESSAGE } from '../shared/abort.js';
import { noStore } from '../shared/inputs.js';
import { createRateLimiter } from '../shared/rate-limit.js';
import { toCaseDto, toFindingDto } from '../shared/dto.js';
import { defangRaw, toHitDto } from './dto.js';
import { sendError } from './error-response.js';
import { findingIdParams, searchParams, toSearchRequest } from './params.js';

export function apiRouter(repository: FindingRepository, searchesPerMinute: number): express.Router {
  const router = express.Router();
  const limiter = createRateLimiter(searchesPerMinute);

  router.use(noStore);

  // Search is the one expensive route, so it is limited like MCP tool calls. The UI sends one
  // request per pause in typing, so the default is generous.
  const limitSearches: express.RequestHandler = (req, res, next) => {
    const { allowed, retryAfterSeconds } = limiter.take(req.ip ?? 'unknown');
    if (allowed) {
      next();
      return;
    }
    res.log.warn('search rate limited');
    res.set('Retry-After', String(retryAfterSeconds));
    sendError(res, 429, 'rate_limited', `Too many searches. Try again in ${retryAfterSeconds} seconds.`);
  };

  router.get('/findings', limitSearches, async (req, res) => {
    const request = toSearchRequest(searchParams.parse(req.query));
    const signal = abortOnClose(res);
    let page;
    try {
      page = await searchFindings(repository, request, signal);
    } catch (error) {
      // Nobody is waiting for an answer.
      if (signal.aborted) {
        res.log.debug('search cancelled: the client left');
        return;
      }
      // A narrower search may finish in time, so the answer says how.
      if (error instanceof QueryTimeoutError) {
        res.log.warn('search timed out');
        sendError(res, 503, 'timeout', TIMEOUT_MESSAGE);
        return;
      }
      throw error;
    }
    const body: SearchResponse = {
      total: page.total,
      limit: request.limit,
      offset: request.offset,
      items: page.items.map(toHitDto),
      typeCounts: page.typeCounts,
      issueCounts: page.issueCounts,
    };
    res.json(body);
  });

  router.get('/findings/:id', async (req, res) => {
    const { id } = findingIdParams.parse(req.params);
    const details = await resolveFinding(repository, id);
    const [detail] = details;
    if (!detail) {
      sendError(res, 404, 'not_found', 'Finding not found');
      return;
    }
    // A source id shared by several findings: the client picks one by its finding id.
    if (details.length > 1) {
      const body: AmbiguousIdResponse = {
        error: { code: 'ambiguous_id', message: `${details.length} findings have source id ${id}` },
        choices: details.map((choice) => toFindingDto(choice.finding)),
      };
      res.status(409).json(body);
      return;
    }
    const body: FindingDetailResponse = {
      finding: toFindingDto(detail.finding),
      raw: defangRaw(detail.raw),
      // Differing field names are keys of the raw record, so they are defanged like it.
      copies: detail.copies.map((copy) => ({
        ...copy,
        finding: toFindingDto(copy.finding),
        differences: copy.differences.map((name) => defangUrlsInText(name).text),
      })),
      related: detail.related.map(toFindingDto),
    };
    res.json(body);
  });

  router.get('/cases', async (_req, res) => {
    const { cases, withoutCase } = await listCases(repository);
    const body: CasesResponse = { cases: cases.map(toCaseDto), withoutCase };
    res.json(body);
  });

  router.get('/types', async (_req, res) => {
    const body: TypesResponse = { types: await listTypes(repository) };
    res.json(body);
  });

  return router;
}
