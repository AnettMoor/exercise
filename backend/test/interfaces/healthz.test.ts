import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../../src/interfaces/http/app.js';
import { FakeRepository } from './fake-repository.js';

const logger = pino({ level: 'silent' });

test('healthz reports ok when the database answers', async () => {
  const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1'] });
  const res = await request(app).get('/healthz');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok', db: 'ok' });
});

test('healthz returns 503 when the database is down', async () => {
  const app = createApp({ logger, checkDatabase: async () => false, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1'] });
  const res = await request(app).get('/healthz');
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { status: 'error', db: 'error' });
});

test('responses do not leak the referrer', async () => {
  const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1'] });
  const res = await request(app).get('/healthz');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
});

test('requests for any other host name are refused, on every route (DNS rebinding)', async () => {
  const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [], allowedHosts: ['127.0.0.1', 'localhost', '[::1]'] });
  for (const path of ['/healthz', '/api/cases', '/api/findings?q=x', '/mcp', '/']) {
    for (const host of ['evil.example:3000', 'evil.example', '127.0.0.1.evil.example', '0.0.0.0:3000']) {
      const res = await request(app).get(path).set('Host', host);
      assert.equal(res.status, 403, `${host} ${path}`);
      assert.deepEqual(res.body, { error: { code: 'forbidden', message: 'Unknown host' } });
    }
  }
  const post = await request(app).post('/mcp').set('Host', 'evil.example:3000').set('Content-Type', 'application/json').send('{}');
  assert.equal(post.status, 403);
  for (const host of ['127.0.0.1:3000', '127.0.0.1:5173', 'LOCALHOST:3000', 'localhost', '[::1]:3000']) {
    assert.equal((await request(app).get('/healthz').set('Host', host)).status, 200, host);
  }
});
