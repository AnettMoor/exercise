import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../../src/interfaces/http/app.js';
import { FakeRepository } from './fake-repository.js';

const logger = pino({ level: 'silent' });

test('healthz reports ok when the database answers', async () => {
  const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [] });
  const res = await request(app).get('/healthz');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok', db: 'ok' });
});

test('healthz returns 503 when the database is down', async () => {
  const app = createApp({ logger, checkDatabase: async () => false, repository: new FakeRepository(), allowedOrigins: [] });
  const res = await request(app).get('/healthz');
  assert.equal(res.status, 503);
  assert.deepEqual(res.body, { status: 'error', db: 'error' });
});

test('responses do not leak the referrer', async () => {
  const app = createApp({ logger, checkDatabase: async () => true, repository: new FakeRepository(), allowedOrigins: [] });
  const res = await request(app).get('/healthz');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
});
