import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defangUrl } from '../../src/domain/normalize/defang.js';

test('http(s) URLs lose their scheme and dots', () => {
  assert.equal(defangUrl('https://chat.example/65984'), 'hxxps[://]chat[.]example/65984');
  assert.equal(defangUrl('http://archive.example/1'), 'hxxp[://]archive[.]example/1');
  assert.equal(
    defangUrl('https://chat.example/65984?utm_source=telegram&utm_medium=share'),
    'hxxps[://]chat[.]example/65984?utm_source=telegram&utm_medium=share',
  );
});

test('other schemes are broken too (F-10968, F-10748)', () => {
  assert.equal(defangUrl("javascript:alert('check your links')"), "javascript[:]alert('check your links')");
  assert.equal(defangUrl('data:text/html,<h1>hi</h1>'), 'data[:]text/html,<h1>hi</h1>');
});

test('leading whitespace does not protect the scheme', () => {
  assert.equal(defangUrl(' https://chat.example/1'), ' hxxps[://]chat[.]example/1');
  assert.equal(defangUrl('\t javascript:alert(1)'), '\t javascript[:]alert(1)');
});

test('scheme-less URLs lose their dots (F-10930)', () => {
  assert.equal(defangUrl('forum.example/thread/88'), 'forum[.]example/thread/88');
});

test('the result never contains a recognisable URL', () => {
  for (const raw of ['https://a.example', 'HTTPS://A.EXAMPLE/x', 'ftp://a.example', 'javascript:x', 'a.example', '  https://a.example']) {
    const out = defangUrl(raw);
    assert.doesNotMatch(out, /[a-z]+:\/\//i, raw);
    assert.doesNotMatch(out, /\w\.\w/, raw);
  }
});
