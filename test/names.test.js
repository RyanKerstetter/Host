import assert from 'node:assert/strict';
import test from 'node:test';
import { checkName, checkRepo, nextPorts } from '../src/names.js';

test('accepts names that work as a subdomain', () => {
  for (const name of ['moba', 'a', 'tower-defense-2']) assert.equal(checkName(name), name);
});

test('rejects unsafe, reserved, and overlong names', () => {
  for (const name of [undefined, '', 'Moba', '-a', 'a-', '../etc', 'a.b', 'a b', 'www', 'dashboard', 'a'.repeat(21)]) {
    assert.throws(() => checkName(name));
  }
});

test('normalizes GitHub addresses and rejects anything else', () => {
  assert.equal(checkRepo('https://github.com/kim/moba.git'), 'https://github.com/kim/moba');
  assert.equal(checkRepo('https://github.com/kim/my.game/'), 'https://github.com/kim/my.game');
  for (const repo of [undefined, 'ext::sh -c id', '--upload-pack=x', 'https://evil.com/a/b', 'https://github.com/a/..', 'http://github.com/a/b']) {
    assert.throws(() => checkRepo(repo));
  }
});

test('gives each game its own ports and reuses freed ones', () => {
  assert.deepEqual(nextPorts([]), { webPort: 20001, udpPort: 10001 });
  assert.deepEqual(nextPorts([{ webPort: 20001 }, { webPort: 20003 }]), { webPort: 20002, udpPort: 10002 });
  assert.throws(() => nextPorts(Array.from({ length: 100 }, (_, i) => ({ webPort: 20001 + i }))));
});
