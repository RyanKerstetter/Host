import fs from 'node:fs';
import http from 'node:http';
import { createStore } from './store.js';
import { isHealthy } from './system.js';
import { createUsageMeter } from './usage.js';

// Turns stored state plus a live health check into what the page shows.
export function describe(game, state, healthy) {
  let status = 'running';
  if (state.phase !== 'idle') status = state.phase;
  else if (!state.live) status = state.failure ? 'never-started' : 'waiting';
  else if (!healthy) status = 'down';
  else if (state.failure) status = 'update-failed';

  const commit = state.live && {
    sha: state.live.sha, message: state.live.message, committedAt: state.live.committedAt,
  };
  return {
    name: game.name, url: game.url, repo: game.repo, status, healthy, commit,
    slot: game.webPort - 20000, // Unique to each game, so the page can give each its own color.
    phaseSince: state.phase === 'idle' ? null : state.phaseSince,
    deployedAt: state.live?.deployedAt ?? null,
    failure: state.failure,
    githubUnreachable: Boolean(state.checkError),
  };
}

const asset = (name, type) => [fs.readFileSync(new URL(`../public/${name}`, import.meta.url)), type];

export function createDashboard({ store, checkHealth = isHealthy, measure = createUsageMeter(), cacheMs = 3000 }) {
  const assets = {
    '/': asset('index.html', 'text/html; charset=utf-8'),
    '/dashboard.css': asset('dashboard.css', 'text/css; charset=utf-8'),
    '/dashboard.js': asset('dashboard.js', 'text/javascript; charset=utf-8'),
  };
  let cached = null;
  let expires = 0;

  // Shared by all visitors, so a busy dashboard doesn't flood the games with health checks.
  function snapshot() {
    if (!cached || Date.now() > expires) {
      expires = Date.now() + cacheMs;
      cached = Promise.all(store.games().map(async (game) => {
        const [healthy, usage] = await Promise.all([checkHealth(game.webPort), measure(game.name)]);
        return { ...describe(game, store.state(game.name), healthy), usage };
      }));
    }
    return cached;
  }

  return http.createServer(async (request, response) => {
    const send = (status, type, body) => {
      response.writeHead(status, {
        'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'",
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      if (!['GET', 'HEAD'].includes(request.method)) return send(405, 'text/plain', 'Method not allowed');
      if (pathname === '/api/games') {
        return send(200, 'application/json', JSON.stringify({ games: await snapshot() }));
      }
      if (Object.hasOwn(assets, pathname)) return send(200, assets[pathname][1], assets[pathname][0]);
      return send(404, 'text/plain', 'Not found');
    } catch (error) {
      cached = null;
      console.error(error);
      return send(500, 'text/plain', 'Something went wrong');
    }
  });
}

if (import.meta.main) {
  createDashboard({ store: createStore() }).listen(19000, '127.0.0.1');
}
