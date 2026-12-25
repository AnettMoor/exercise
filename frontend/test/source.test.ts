import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refangUrl } from '../src/lib/source.ts';

test('a defanged http(s) source becomes the URL again', () => {
  assert.equal(refangUrl('hxxps[://]chat[.]example/65984'), 'https://chat.example/65984');
  assert.equal(refangUrl('hxxp[://]archive[.]example/1?a=b'), 'http://archive.example/1?a=b');
});

test('literal brackets and embedded URLs come back as they were', () => {
  assert.equal(refangUrl('hxxps[://]a[.]example/x[[]1][.]php?q=[[][.]]'), 'https://a.example/x[1].php?q=[.]');
  assert.equal(refangUrl('hxxps[://]chat[.]example/r?u=https[://]evil[.]example/x'), 'https://chat.example/r?u=https://evil.example/x');
  assert.equal(refangUrl('hxxps[://]a[.]example/![x][(][//]1572395042/p[.]png)'), 'https://a.example/![x](//1572395042/p.png)');
});

test('anything not in the server form, or not http(s) afterwards, cannot be opened', () => {
  for (const value of [
    "javascript[:]alert('check your links')",
    'data[:]text/html,<h1>hi</h1>',
    'forum[.]example/thread/88',
    'ftp[://]a[.]example',
    '',
    ' hxxps[://]chat[.]example/1', // the server never adds whitespace
    'hxxps[://]Chat[.]Example/1', // the browser would write it differently
    'hxxps[://]chat.example/1 x',
  ]) {
    assert.equal(refangUrl(value), null, value);
  }
});
