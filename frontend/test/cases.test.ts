import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CasesResponse } from '@findings/types';
import { caseOptions, exactCaseOption, filterCaseOptions } from '../src/lib/cases.ts';

const kase = (id: string, findings: number) => ({ id, findings, types: {}, firstSeen: null, lastSeen: null });
const cases: CasesResponse = { cases: [kase('C-101', 30), kase('C-104', 28), kase('C-110', 25)], withoutCase: 12 };
const options = caseOptions(cases);
const values = (list: { value: string }[]) => list.map((o) => o.value);

test('the list starts with all cases and no case', () => {
  assert.deepEqual(values(options), ['', 'none', 'C-101', 'C-104', 'C-110']);
  assert.deepEqual(values(caseOptions(undefined)), ['']);
});

test('any spelling of a case id finds it', () => {
  for (const text of ['C-104', 'c-104', 'c104', ' C104 ', 'c 104', '104']) {
    assert.deepEqual(values(filterCaseOptions(options, text)), ['C-104'], text);
  }
  assert.deepEqual(values(filterCaseOptions(options, 'c1')), ['C-101', 'C-104', 'C-110']);
  assert.deepEqual(values(filterCaseOptions(options, '')), values(options));
  assert.deepEqual(filterCaseOptions(options, 'C-999'), []);
});

test('the other choices can be typed too', () => {
  assert.deepEqual(values(filterCaseOptions(options, 'no')), ['none']);
  assert.deepEqual(values(filterCaseOptions(options, 'all')), ['']);
});

test('Enter picks only a whole case id', () => {
  assert.equal(exactCaseOption(options, 'c104')?.value, 'C-104');
  assert.equal(exactCaseOption(options, 'no case')?.value, 'none');
  assert.equal(exactCaseOption(options, 'c10'), undefined);
  assert.equal(exactCaseOption(options, '')?.value, '');
});
