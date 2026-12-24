import fs from 'node:fs';
import path from 'node:path';

// The registry holds each game's settings; state holds what its deploys are doing.
// The unprivileged dashboard reads both, so neither may contain secrets.
export function createStore(root = '/var/lib/gamehost') {
  const file = (kind, name) => path.join(root, kind, `${name}.json`);

  function read(kind, name) {
    try {
      return JSON.parse(fs.readFileSync(file(kind, name), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  function write(kind, name, value) {
    const target = file(kind, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Rename is atomic, so the dashboard never reads a half-written file.
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(value, null, 2), { mode: 0o644 });
    fs.renameSync(`${target}.tmp`, target);
  }

  return {
    games() {
      const dir = path.join(root, 'games');
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir)
        .filter((entry) => entry.endsWith('.json'))
        .map((entry) => read('games', entry.slice(0, -5)))
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    game: (name) => read('games', name),
    saveGame: (game) => write('games', game.name, game),
    state: (name) => ({
      phase: 'idle', live: null, attemptedSha: null, failure: null, checkError: null,
      ...read('state', name),
    }),
    updateState(name, changes) {
      const next = { ...this.state(name), ...changes };
      write('state', name, next);
      return next;
    },
    remove(name) {
      for (const kind of ['games', 'state']) fs.rmSync(file(kind, name), { force: true });
    },
  };
}
