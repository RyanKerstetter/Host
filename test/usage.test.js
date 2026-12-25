import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createUsageMeter } from '../src/usage.js';

const MB = 1024 * 1024;

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gamehost-usage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const clock = { ms: 0 };
  const set = (name, { memory = 100 * MB, cache = 0, cpuMs = 0 }) => {
    const dir = path.join(root, `game@${name}.service`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'memory.current'), `${memory}\n`);
    fs.writeFileSync(path.join(dir, 'memory.stat'), `anon 1\ninactive_file ${cache}\nactive_file 2\n`);
    fs.writeFileSync(path.join(dir, 'cpu.stat'), `usage_usec ${cpuMs * 1000}\nuser_usec 1\nsystem_usec 1\n`);
  };
  return { set, clock, measure: createUsageMeter({ root, now: () => clock.ms }) };
}

test('memory leaves out file cache that Linux can reclaim', async (t) => {
  const { set, measure } = setup(t);
  set('moba', { memory: 100 * MB, cache: 30 * MB });
  assert.equal((await measure('moba')).memoryBytes, 70 * MB);
});

test('CPU is the share of one core used since the last reading, per game', async (t) => {
  const { set, clock, measure } = setup(t);
  set('moba', { cpuMs: 1000 });
  set('chess', { cpuMs: 0 });
  assert.equal((await measure('moba')).cpuPercent, null);
  await measure('chess');
  clock.ms = 4000;
  set('moba', { cpuMs: 2000 });
  assert.equal((await measure('moba')).cpuPercent, 25);
  assert.equal((await measure('chess')).cpuPercent, 0);
});

test('CPU starts over after a restart or a long gap', async (t) => {
  const { set, clock, measure } = setup(t);
  set('moba', { cpuMs: 5000 });
  await measure('moba');
  clock.ms = 4000;
  set('moba', { cpuMs: 100 });
  assert.equal((await measure('moba')).cpuPercent, null);
  clock.ms = 3_600_000;
  set('moba', { cpuMs: 200 });
  assert.equal((await measure('moba')).cpuPercent, null);
});

test('a game that is not running has no usage', async (t) => {
  assert.equal(await setup(t).measure('moba'), null);
});
