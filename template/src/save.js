import fs from 'node:fs';
import path from 'node:path';

// The game host gives each game its own private folder that survives updates and
// restarts. Anything written elsewhere is lost on the next update.
const DATA_DIR = process.env.DATA_DIR ?? './data';
fs.mkdirSync(DATA_DIR, { recursive: true });

export function load(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${name}.json`), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export function save(name, value) {
  const file = path.join(DATA_DIR, `${name}.json`);
  // Write then rename, so a crash mid-save can't leave a broken file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}
