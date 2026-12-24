import fs from 'node:fs';
import http from 'node:http';
import geckos from '@geckos.io/server';
import { load, save } from './save.js';

// The game host sets these. The defaults are for running on your own computer.
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 3000);
const UDP_PORT = Number(process.env.UDP_PORT ?? 10001);

const file = (name) => fs.readFileSync(new URL(`../public/${name}`, import.meta.url));
const pages = {
  '/': ['text/html; charset=utf-8', file('index.html')],
  '/client.js': ['text/javascript; charset=utf-8', file('client.js')],
};

const server = http.createServer((request, response) => {
  const path = request.url.split('?')[0];
  if (path === '/health') return response.end('ok'); // Required by the game host.
  if (!Object.hasOwn(pages, path)) return response.writeHead(404).end('Not found');
  const [type, body] = pages[path];
  response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
});

// Every player shares one UDP port, so min and max must both be UDP_PORT.
const io = geckos({ multiplex: true, portRange: { min: UDP_PORT, max: UDP_PORT } });
io.addServer(server);

const players = new Map();
const stats = load('stats', { visits: 0 });

io.onConnection((channel) => {
  stats.visits++;
  save('stats', stats);
  players.set(channel.id, { id: channel.id, x: 0.5, y: 0.5, hue: Math.floor(Math.random() * 360) });
  channel.on('move', (position) => {
    const player = players.get(channel.id);
    // Never trust what a browser sends.
    if (!player || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return;
    player.x = Math.min(1, Math.max(0, position.x));
    player.y = Math.min(1, Math.max(0, position.y));
  });
  channel.onDisconnect(() => players.delete(channel.id));
});

setInterval(() => io.emit('state', { players: [...players.values()], visits: stats.visits }), 1000 / 30);

server.listen(PORT, HOST, () => console.log(`Playing at http://${HOST}:${PORT}`));
