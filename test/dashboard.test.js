import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createDashboard, describe } from '../src/dashboard.js';

const game = { name: 'moba', repo: 'https://github.com/kim/moba', url: 'https://moba.example.com', webPort: 20001, udpPort: 10001 };
const live = { sha: 'abc', message: 'fix', committedAt: '2026-12-01T00:00:00.000Z', deployedAt: '2026-12-01T00:05:00.000Z', release: 'r1' };
const idle = { phase: 'idle', live, failure: null, checkError: null };
const failure = { stage: 'building', message: 'oops' };

test('describes every status', () => {
  const status = (state, healthy = true) => describe(game, { ...idle, ...state }, healthy).status;
  assert.equal(status({}), 'running');
  for (const phase of ['pulling', 'building', 'starting']) assert.equal(status({ phase }), phase);
  assert.equal(status({}, false), 'down');
  assert.equal(status({ failure }), 'update-failed');
  assert.equal(status({ failure }, false), 'down');
  assert.equal(status({ live: null }, false), 'waiting');
  assert.equal(status({ live: null, failure }, false), 'never-started');
});

test('serves the page and the game list, and nothing else', async (t) => {
  const usage = { memoryBytes: 1000, cpuPercent: 2.5 };
  const store = { games: () => [game], state: () => idle };
  const server = createDashboard({ store, checkHealth: async () => true, measure: async () => usage }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const get = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: 'manual', ...options });

  const page = await (await get('/')).text();
  assert.match(page, /Dashboard/);
  for (const [, path] of page.matchAll(/(?:href|src)="(\/[^"]+)"/g)) assert.equal((await get(path)).status, 200, path);
  const { games } = await (await get('/api/games')).json();
  assert.equal(games[0].status, 'running');
  assert.equal(games[0].slot, 1);
  assert.deepEqual(games[0].usage, usage);
  assert.equal(games[0].commit.committedAt, live.committedAt);
  assert.equal((await get('/../src/cli.js')).status, 404);
  assert.equal((await get('/', { method: 'POST' })).status, 405);
});
