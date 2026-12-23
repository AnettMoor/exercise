// The records in the dataset that try to break out of the page, rendered by the real components.
// Sources are given as written, not defanged, so the UI is tested as if the API let them through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { FindingDto, Range, SearchHitDto } from '@findings/types';
import { Detail } from '../src/components/FindingDetail.tsx';
import { ResultItem } from '../src/components/ResultItem.tsx';

const finding = (sourceId: string, extra: Partial<FindingDto>): FindingDto => ({
  id: `0190a3b4-0000-8000-8000-0000000${sourceId.slice(2)}`,
  sourceId,
  type: 'domain',
  typeRaw: 'domain',
  entity: 'ember-raven.test',
  caseIds: ['C-101'],
  sourceLabel: 'chat.example',
  sourceUrl: 'https://chat.example/1',
  sourceRaw: 'https://chat.example/1',
  observedAt: '2026-10-09T13:51:05Z',
  observedRaw: '2026-10-09T13:51:05Z',
  notes: null,
  lang: 'en',
  issues: [],
  duplicateOf: null,
  ingestedAt: '2026-12-22T08:00:00Z',
  ...extra,
});

const TRAPS: FindingDto[] = [
  finding('F-10062', { notes: "<script>alert('escape your output')</script>" }),
  finding('F-10995', { notes: '<img src=x onerror="alert(\'escape your output\')">' }),
  finding('F-10934', { notes: '<a href="javascript:alert(1)">click</a> in profile bio' }),
  finding('F-10365', { notes: '<mark>already highlighted</mark> by the scraper' }),
  finding('F-10748', {
    entity: 'Öökull',
    sourceUrl: null,
    sourceLabel: null,
    sourceRaw: 'data:text/html,<h1>hi</h1>',
    issues: ['unsafe_source_url'],
  }),
  finding('F-10968', {
    sourceUrl: null,
    sourceLabel: null,
    sourceRaw: "javascript:alert('check your links')",
    issues: ['unsafe_source_url'],
  }),
];

// Everything the page could run or load: markup from the data, event handlers, links that leave
// the app, and anything that fetches.
function assertInert(html: string, marks: number) {
  const tags = html.match(/<[a-z][^>]*>/gi) ?? [];
  for (const tag of tags) {
    assert.doesNotMatch(tag, /^<(script|img|iframe|object|embed|h1|svg|form)\b/i, tag);
    assert.doesNotMatch(tag, /\son[a-z]+=/i, tag);
    assert.doesNotMatch(tag, /\s(src|action|formaction)=/i, tag);
  }
  for (const [, href] of html.matchAll(/\shref="([^"]*)"/g)) assert.match(href!, /^#\//, href);
  assert.equal(html.match(/<mark>/g)?.length ?? 0, marks, 'only the marks from highlight ranges');
}

test('search results render the trap records as text', () => {
  for (const trap of TRAPS) {
    const ranges: Range[] = trap.notes ? [[1, 4]] : [];
    const hit: SearchHitDto = { finding: trap, score: 1, matchedBy: ['text'], highlights: { entity: [], notes: ranges }, groupSize: 1 };
    const html = renderToString(createElement(ResultItem, { hit }));
    assertInert(html, ranges.length);
    if (trap.notes) assert.ok(html.includes('&lt;'), `${trap.sourceId}: markup is escaped`);
  }
});

test('the detail view renders the trap records, their copies, related findings and raw record as text', () => {
  for (const trap of TRAPS) {
    const others = TRAPS.filter((other) => other !== trap);
    const html = renderToString(
      createElement(Detail, {
        data: {
          finding: trap,
          raw: { id: trap.sourceId, notes: trap.notes, sourceUrl: trap.sourceRaw },
          copies: [{ finding: others[0]!, exact: false, differences: ['notes'] }],
          related: others,
        },
      }),
    );
    assertInert(html, 0);
  }
});

test('unsafe sources are shown as text with the reason, never as a link, and cannot be opened', () => {
  for (const trap of TRAPS.filter((t) => t.issues.includes('unsafe_source_url'))) {
    const html = renderToString(createElement(Detail, { data: { finding: trap, raw: {}, copies: [], related: [] } }));
    assert.match(html, /<code class="url">(data|javascript):/, trap.sourceId);
    assert.doesNotMatch(html, /href="(data|javascript):/i, trap.sourceId);
    assert.doesNotMatch(html, /Open source/, trap.sourceId);
  }
});

test('an http(s) source as the API sends it gets a button to open it, not a link', () => {
  const defanged = { ...TRAPS[0]!, sourceUrl: 'hxxps[://]chat[.]example/1' };
  const html = renderToString(createElement(Detail, { data: { finding: defanged, raw: {}, copies: [], related: [] } }));
  assert.match(html, /<button type="button" class="small">Open source<\/button>/);
  assert.doesNotMatch(html, /href="https?:/);
});

test('a source the API did not defang cannot be opened', () => {
  const html = renderToString(createElement(Detail, { data: { finding: TRAPS[0]!, raw: {}, copies: [], related: [] } }));
  assert.doesNotMatch(html, /Open source/);
});
