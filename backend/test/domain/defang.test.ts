import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defangUrl, defangUrlsInText } from '../../src/domain/normalize/defang.js';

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

test('URLs inside text are defanged, the rest of the text is kept (F-10934)', () => {
  assert.equal(
    defangUrlsInText('<a href="javascript:alert(1)">click</a> in profile bio').text,
    '<a href="javascript[:]alert(1)">click</a> in profile bio',
  );
  assert.equal(
    defangUrlsInText('see ![x](https://evil.example/p?d=1) and www.evil.example').text,
    'see ![x](hxxps[://]evil[.]example/p?d=1) and www[.]evil[.]example',
  );
});

test('bare domains, emails and ordinary colons in text are left alone', () => {
  for (const text of ['Registered harbor-drift.example last week', 'mail from a.b@c.example', 'metadata: none', 'data: 5 records']) {
    assert.equal(defangUrlsInText(text).text, text);
  }
});

test('highlight ranges move with the defanged text', () => {
  const text = 'go to https://a.example now, phishing';
  const { text: out, mapRange } = defangUrlsInText(text);
  const at = (word: string) => [text.indexOf(word), text.indexOf(word) + word.length] as [number, number];
  const [start, end] = mapRange(at('phishing'));
  assert.equal(out.slice(start, end), 'phishing');
  assert.deepEqual(mapRange(at('go')), at('go'));
  const [urlStart, urlEnd] = mapRange(at('a.example'));
  assert.equal(out.slice(urlStart, urlEnd), 'hxxps[://]a[.]example', 'a range inside a URL covers the whole URL');
});
