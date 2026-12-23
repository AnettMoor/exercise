import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refangUrl } from '../src/lib/source.ts';

test('a defanged http(s) source becomes the URL again', () => {
  assert.equal(refangUrl('hxxps[://]chat[.]example/65984'), 'https://chat.example/65984');
  assert.equal(refangUrl('hxxp[://]archive[.]example/1?a=b'), 'http://archive.example/1?a=b');
  assert.equal(refangUrl(' hxxps[://]chat[.]example/1'), 'https://chat.example/1');
});

test('anything that is not http(s) afterwards cannot be opened', () => {
  for (const value of ["javascript[:]alert('check your links')", 'data[:]text/html,<h1>hi</h1>', 'forum[.]example/thread/88', 'ftp[://]a[.]example', '']) {
    assert.equal(refangUrl(value), null, value);
  }
});
