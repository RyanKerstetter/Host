const RESERVED = new Set(['www', 'api', 'admin', 'dashboard', 'mail']);

export function checkName(name) {
  // 20 characters keeps the Linux user "game-<name>" under its 32-character limit.
  if (!/^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/.test(name ?? '')) {
    throw new Error('Game names use 1-20 lowercase letters, digits, or hyphens, and cannot start or end with a hyphen.');
  }
  if (RESERVED.has(name)) throw new Error(`"${name}" is reserved. Choose another name.`);
  return name;
}

export function checkRepo(repo) {
  const match = /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repo ?? '');
  if (!match || /^\.+$/.test(match[2])) {
    throw new Error('Use the repo address in this form: https://github.com/owner/repo');
  }
  return `https://github.com/${match[1]}/${match[2]}`;
}

const MAX_GAMES = 100;

export function nextPorts(games) {
  const used = new Set(games.map((game) => game.webPort));
  for (let slot = 1; slot <= MAX_GAMES; slot++) {
    if (!used.has(20000 + slot)) return { webPort: 20000 + slot, udpPort: 10000 + slot };
  }
  throw new Error(`All ${MAX_GAMES} game slots are in use.`);
}
