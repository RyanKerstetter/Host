import fs from 'node:fs/promises';
import path from 'node:path';

// Linux keeps these figures for each systemd service, and any user may read them.
const CGROUPS = '/sys/fs/cgroup/system.slice/system-game.slice';
// Readings further apart than this would show an old average, not what is happening now.
const MAX_GAP_MS = 90_000;

const field = (text, name) => Number(text.match(new RegExp(`^${name} (\\d+)$`, 'm'))[1]);

export function createUsageMeter({ root = CGROUPS, now = () => performance.now() } = {}) {
  const previous = new Map();

  // cpuPercent is a share of one core. It is null until there are two readings to compare.
  return async function measure(name) {
    const read = (file) => fs.readFile(path.join(root, `game@${name}.service`, file), 'utf8');
    let memory, memoryStat, cpuStat;
    try {
      [memory, memoryStat, cpuStat] = await Promise.all(['memory.current', 'memory.stat', 'cpu.stat'].map(read));
    } catch {
      previous.delete(name);
      return null; // These files only exist while the game is running.
    }

    const reading = { at: now(), cpuMs: field(cpuStat, 'usage_usec') / 1000 };
    const last = previous.get(name);
    previous.set(name, reading);
    const elapsed = last ? reading.at - last.at : 0;
    const comparable = elapsed > 0 && elapsed <= MAX_GAP_MS && reading.cpuMs >= last.cpuMs;
    return {
      // Leaves out file cache, which Linux frees when something else needs the memory.
      memoryBytes: Math.max(0, Number(memory) - field(memoryStat, 'inactive_file')),
      cpuPercent: comparable ? Math.round((reading.cpuMs - last.cpuMs) / elapsed * 1000) / 10 : null,
    };
  };
}
