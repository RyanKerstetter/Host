import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { addGame } from '../src/cli.js';
import { deploy, poll } from '../src/deploy.js';
import { createStore } from '../src/store.js';

const game = { name: 'moba', repo: 'https://github.com/kim/moba', url: 'https://moba.example.com', webPort: 20001, udpPort: 10001 };

function setup(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gamehost-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const store = createStore(root);
  store.saveGame(game);
  const world = { head: 'aaaaaaa1', active: null, phases: [], deleted: [], messages: [] };
  const system = {
    remoteHead: async () => world.head,
    fetchCommit: async () => ({ sha: world.head, message: `change ${world.head}`, committedAt: '2026-12-01T00:00:00.000Z' }),
    createRelease: async (_, sha) => { world.phases.push(store.state('moba').phase); return `release-${sha}`; },
    build: async () => { world.phases.push(store.state('moba').phase); },
    activate: async (_, release) => { world.phases.push(store.state('moba').phase); world.active = release; },
    stop: async () => { world.active = null; },
    waitUntilHealthy: async () => true,
    deleteRelease: async (_, release) => { world.deleted.push(release); },
    pruneReleases: async (_, keep) => { world.kept = keep; },
    createGame: async () => {},
    ...overrides,
  };
  const context = { store, system, notify: async (m) => { world.messages.push(m); }, domain: 'example.com' };
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  return { store, system, world, context };
}

test('a deploy reports each phase and ends live', async (t) => {
  const { store, world, context } = setup(t);
  assert.equal(await deploy(game, context), true);
  assert.deepEqual(world.phases, ['pulling', 'building', 'starting']);
  const state = store.state('moba');
  assert.equal(state.phase, 'idle');
  assert.equal(state.live.sha, 'aaaaaaa1');
  assert.equal(state.failure, null);
  assert.match(world.messages[0], /✅/);
});

test('a broken build leaves the running version alone', async (t) => {
  const { store, system, world, context } = setup(t);
  await deploy(game, context);
  world.head = 'bbbbbbb2';
  system.build = async () => { throw new Error('nope'); };
  assert.equal(await deploy(game, context), false);
  assert.equal(world.active, 'release-aaaaaaa1');
  assert.equal(store.state('moba').live.sha, 'aaaaaaa1');
  assert.equal(store.state('moba').failure.stage, 'building');
  assert.deepEqual(world.deleted, ['release-bbbbbbb2']);
  assert.match(world.messages[1], /previous version is still running/);
});

test('an unhealthy version is replaced by the previous one', async (t) => {
  const { store, system, world, context } = setup(t);
  await deploy(game, context);
  world.head = 'bbbbbbb2';
  system.waitUntilHealthy = async () => world.active === 'release-aaaaaaa1';
  assert.equal(await deploy(game, context), false);
  assert.equal(world.active, 'release-aaaaaaa1');
  assert.equal(store.state('moba').failure.stage, 'starting');
});

test('an unhealthy first version is stopped', async (t) => {
  const { store, world, context } = setup(t, { waitUntilHealthy: async () => false });
  await deploy(game, context);
  assert.equal(world.active, null);
  assert.equal(store.state('moba').live, null);
  assert.match(world.messages[0], /No working version/);
});

test('polling deploys only new commits, and does not retry a failed one', async (t) => {
  let builds = 0;
  const { world, context } = setup(t, { build: async () => { builds++; throw new Error('nope'); } });
  await poll(context);
  await poll(context);
  assert.equal(builds, 1);
  world.head = 'bbbbbbb2';
  await poll(context);
  assert.equal(builds, 2);
});

test('polling retries when GitHub could not be reached', async (t) => {
  const { store, system, context } = setup(t);
  const fetchCommit = system.fetchCommit;
  system.fetchCommit = async () => { throw new Error('offline'); };
  await poll(context);
  assert.equal(store.state('moba').live, null);
  system.fetchCommit = fetchCommit;
  await poll(context);
  assert.equal(store.state('moba').live.sha, 'aaaaaaa1');
});

test('polling recovers a deploy that was interrupted', async (t) => {
  const { store, context } = setup(t);
  await deploy(game, context);
  store.updateState('moba', { phase: 'building' });
  await poll(context);
  assert.equal(store.state('moba').phase, 'idle');
});

test('one unreachable repo does not block other games', async (t) => {
  const { store, system, context } = setup(t);
  store.saveGame({ ...game, name: 'aaa', webPort: 20002 });
  const remoteHead = system.remoteHead;
  system.remoteHead = async (g) => { if (g.name === 'aaa') throw new Error('gone'); return remoteHead(); };
  await poll(context);
  assert.ok(store.state('aaa').checkError);
  assert.equal(store.state('moba').live.sha, 'aaaaaaa1');
});

test('adding a game registers its address and ports, once', async (t) => {
  const { store, context } = setup(t);
  await addGame('chess', 'https://github.com/kim/chess.git', context);
  assert.deepEqual(store.game('chess'), {
    name: 'chess', repo: 'https://github.com/kim/chess', url: 'https://chess.example.com', webPort: 20002, udpPort: 10002,
  });
  await assert.rejects(addGame('chess', 'https://github.com/kim/chess', context), /already taken/);
});
