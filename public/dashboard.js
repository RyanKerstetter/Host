const PHASES = ['pulling', 'building', 'starting'];
const STATUS = {
  running: ['good', 'Running'],
  pulling: ['busy', 'Pulling from GitHub'],
  building: ['busy', 'Building'],
  starting: ['busy', 'Restarting'],
  down: ['bad', 'Not responding'],
  'update-failed': ['bad', 'Update failed'],
  'never-started': ['bad', 'Failed to start'],
  waiting: ['busy', 'Waiting for first build'],
};
const FAILED_WHILE = {
  pulling: 'could not be pulled from GitHub',
  building: 'did not build',
  starting: 'built but did not start correctly',
};

const list = document.querySelector('#games');
const summary = document.querySelector('#summary');
const connection = document.querySelector('#connection');

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function link(href, text, className) {
  const node = element('a', className, text);
  node.href = href;
  node.title = text; // Long text is cut off on the page.
  return node;
}

function age(date) {
  const seconds = Math.max(0, (Date.now() - new Date(date)) / 1000);
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) {
    const count = Math.floor(seconds / size);
    if (count) return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

function timestamp(date) {
  const node = element('time', '', age(date));
  node.dateTime = date;
  node.title = new Date(date).toLocaleString();
  return node;
}

// Stepping by the golden angle never repeats a hue and keeps neighboring slots far apart.
function signHue(slot) {
  return (slot * 137.508) % 360;
}

function note(game) {
  if (game.status === 'update-failed' || game.status === 'never-started') {
    const what = game.failure.message ? `“${game.failure.message}”` : 'The latest version';
    const outcome = game.status === 'update-failed' ? ' The previous version is still running.' : '';
    return `${what} ${FAILED_WHILE[game.failure.stage]}.${outcome}`;
  }
  if (game.status === 'down') return 'The game is not answering its health check.';
  return '';
}

function memoryText({ usage }) {
  return usage ? `${Math.round(usage.memoryBytes / 1024 ** 2)} MB` : 'Not available';
}

function cpuText({ usage }) {
  if (!usage) return 'Not available';
  return usage.cpuPercent === null ? 'Measuring…' : `${usage.cpuPercent}% of one core`;
}

// Usage changes constantly, so it is updated in place instead of redrawing the list.
function showUsage(games) {
  games.forEach((game, i) => {
    list.children[i].querySelector('.memory').textContent = memoryText(game);
    list.children[i].querySelector('.cpu').textContent = cpuText(game);
  });
}

function render(game) {
  const [tone, label] = STATUS[game.status];
  const details = element('div', 'details', element('p', 'status', label));

  const step = PHASES.indexOf(game.status);
  if (step >= 0) {
    const steps = element('div', 'steps', ...PHASES.map((_, i) =>
      element('span', i < step ? 'done' : i === step ? 'now' : '')));
    steps.setAttribute('aria-hidden', 'true');
    details.append(steps);
  }
  const text = note(game);
  if (text) details.append(element('p', 'note', text));
  if (game.githubUnreachable) details.append(element('p', 'note', 'Could not check GitHub for updates.'));

  const facts = element('dl', '');
  const fact = (term, ...value) => facts.append(
    element('div', '', element('dt', '', term), element('dd', '', ...value)));
  if (PHASES.includes(game.status)) fact('Started', timestamp(game.phaseSince));
  fact('Health', game.healthy ? 'Healthy' : 'Not responding');
  facts.append(
    element('div', '', element('dt', '', 'Memory'), element('dd', 'memory')),
    element('div', '', element('dt', '', 'CPU'), element('dd', 'cpu')),
  );
  if (game.commit) {
    fact('Last commit', timestamp(game.commit.committedAt));
    fact('Change', link(`${game.repo}/commit/${game.commit.sha}`, game.commit.message || game.commit.sha.slice(0, 7)));
    fact('Updated', timestamp(game.deployedAt));
  }
  fact('Code', link(game.repo, game.repo.replace('https://github.com/', '')));
  details.append(facts);

  const marquee = link(game.url, game.name, `marquee${game.healthy ? '' : ' unlit'}`);
  marquee.style.setProperty('--hue', signHue(game.slot));
  return element('li', `game ${tone}`, marquee, details);
}

let shown = '';

async function refresh() {
  try {
    const response = await fetch('/api/games');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { games } = await response.json();
    connection.textContent = '';

    // Redraw only on a change (or a new minute, for ages) so keyboard focus isn't lost.
    const version = JSON.stringify(games.map((game) => ({ ...game, usage: null }))) + Math.floor(Date.now() / 60000);
    if (version !== shown) {
      const focused = document.activeElement?.href;
      list.replaceChildren(...games.map(render));
      if (focused) [...list.querySelectorAll('a')].find((a) => a.href === focused)?.focus();
      shown = version;
    }
    showUsage(games);
    const up = games.filter((game) => game.healthy).length;
    summary.textContent = games.length
      ? `${up} of ${games.length} ${games.length === 1 ? 'game' : 'games'} up`
      : 'No games yet. Add one with: sudo gamehost add <name> <github-url>';
  } catch {
    connection.textContent = 'Can’t reach the server. Trying again every few seconds.';
  }
}

refresh();
setInterval(refresh, 4000);
