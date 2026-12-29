import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/infrastructure/config.js';

const env = (extra: Record<string, string>) => loadConfig({ DATABASE_URL: 'postgres://localhost/findings', ...extra });

test('default origins are the allowed hosts, whatever address the server listens on', () => {
  const origins = ['http://127.0.0.1:3000', 'http://localhost:3000', 'http://[::1]:3000'];
  assert.deepEqual(env({}).allowedOrigins, origins);
  assert.deepEqual(env({ HOST: '0.0.0.0' }).allowedOrigins, origins);
  assert.deepEqual(env({ HOST: '::1' }).allowedOrigins, origins);
  assert.deepEqual(env({ PORT: '8080', ALLOWED_HOSTS: 'findings.internal' }).allowedOrigins, ['http://findings.internal:8080']);
});

test('origins that are set are used as given', () => {
  assert.deepEqual(env({ ALLOWED_ORIGINS: 'https://a.test' }).allowedOrigins, ['https://a.test']);
});
