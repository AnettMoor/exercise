import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../../src/interfaces/http/app.js';
import { FakeRepository } from './fake-repository.js';

const logger = pino({ level: 'silent' });

// A stand-in for frontend/dist: index.html and one hashed asset.
const staticDir = mkdtempSync(path.join(tmpdir(), 'findings-static-'));
mkdirSync(path.join(staticDir, 'assets'));
writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><script type="module" src="/assets/index-abc123.js"></script>');
writeFileSync(path.join(staticDir, 'assets', 'index-abc123.js'), 'console.log(1);');
after(() => rmSync(staticDir, { recursive: true, force: true }));

const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1'], staticDir });

test('the built frontend is served at /, and index.html is revalidated on every load', async () => {
  const res = await request(app).get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'] ?? '', /^text\/html/);
  assert.match(res.text, /index-abc123\.js/);
  assert.equal(res.headers['cache-control'], 'no-cache');
});

test('hashed assets are cached for good', async () => {
  const res = await request(app).get('/assets/index-abc123.js');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'] ?? '', /javascript/);
  assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
});

test('the page may load scripts and styles only from its own origin', async () => {
  const csp = (await request(app).get('/')).headers['content-security-policy'] ?? '';
  const directives = new Map(csp.split(';').map((part) => {
    const [name = '', ...values] = part.trim().split(/\s+/);
    return [name, values.join(' ')];
  }));
  assert.equal(directives.get('default-src'), "'self'");
  assert.equal(directives.get('script-src'), "'self'");
  assert.equal(directives.get('style-src'), "'self'");
  assert.equal(directives.get('frame-ancestors'), "'none'");
  assert.equal(directives.has('upgrade-insecure-requests'), false);
});

test('a missing file is a JSON 404, and the API is not shadowed by the static files', async () => {
  const missing = await request(app).get('/finding/123');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: { code: 'not_found', message: 'No such endpoint' } });
  assert.equal((await request(app).get('/api/cases')).status, 200);
});

test('without a frontend build only the API is served', async () => {
  const apiOnly = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1'] });
  assert.equal((await request(apiOnly).get('/')).status, 404);
});
