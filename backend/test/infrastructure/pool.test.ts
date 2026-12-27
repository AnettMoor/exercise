import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { setImmediate } from 'node:timers/promises';
import { CONNECT_TIMEOUT_MS, createPool, pingDatabase } from '../../src/infrastructure/postgres/pool.js';

// A server that accepts connections and never answers, like a database that has stopped responding.
async function silentServer(): Promise<{ port: number; close: () => Promise<void> }> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => sockets.add(socket));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    port,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

test('a database that never answers fails the ping after the connect timeout instead of hanging', async () => {
  const server = await silentServer();
  const pool = createPool(`postgres://user:pass@127.0.0.1:${server.port}/db`, () => {});
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const ping = pingDatabase(pool);
    await setImmediate();
    mock.timers.tick(CONNECT_TIMEOUT_MS);
    assert.equal(await ping, false);
  } finally {
    mock.timers.reset();
    await pool.end();
    await server.close();
  }
});
