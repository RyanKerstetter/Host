import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { checkName, checkRepo, nextPorts } from './names.js';
import { deploy, poll } from './deploy.js';
import { createNotifier } from './notify.js';
import { createStore } from './store.js';
import { buildLog, createSystem, isHealthy } from './system.js';

const USAGE = `Usage: gamehost <command>

  add <name> <github-url>    Host a new game at <name>.<your domain>
  deploy <name>              Update a game from main now
  remove <name> [--purge]    Stop hosting a game (--purge also deletes its saved data)
  list                       Show every game
  logs <name> [--build]      Show a game's output, or its last build
  poll                       Check every game for new commits (the timer runs this)`;

export async function addGame(name, repo, context) {
  const { store, system, domain } = context;
  checkName(name);
  repo = checkRepo(repo);
  if (store.game(name)) throw new Error(`"${name}" is already taken.`);
  const game = { name, repo, url: `https://${name}.${domain}`, ...nextPorts(store.games()) };
  await system.remoteHead(game);
  await system.createGame(game);
  store.saveGame(game);
  return { game, deployed: await deploy(game, context) };
}

function requireGame(store, name) {
  const game = store.game(checkName(name));
  if (!game) throw new Error(`There is no game called "${name}".`);
  return game;
}

async function main([command, ...args]) {
  if (!command || command === 'help' || command === '--help') return console.log(USAGE);

  const config = JSON.parse(fs.readFileSync('/etc/gamehost/config.json', 'utf8'));
  const store = createStore();
  const context = {
    store, system: createSystem(config), notify: createNotifier(config.discordWebhook), domain: config.domain,
  };

  if (command === 'add') {
    const { game, deployed } = await addGame(args[0], args[1], context);
    console.log(`Registered ${game.url} (UDP port ${game.udpPort})`);
    if (!deployed) {
      console.error('Its first version did not start. It will try again on the next push to main.');
      process.exitCode = 1;
    }
  } else if (command === 'deploy') {
    if (!(await deploy(requireGame(store, args[0]), context))) process.exitCode = 1;
  } else if (command === 'remove') {
    const game = requireGame(store, args[0]);
    const purge = args.includes('--purge');
    await context.system.removeGame(game, { purge });
    store.remove(game.name);
    console.log(`Removed ${game.name}.${purge ? '' : ` Saved data is still in /srv/games/${game.name}/data`}`);
  } else if (command === 'list') {
    for (const game of store.games()) {
      const health = (await isHealthy(game.webPort)) ? 'healthy' : 'not responding';
      console.log(`${game.name.padEnd(21)}${health.padEnd(16)}${game.url}  web ${game.webPort}  udp ${game.udpPort}`);
    }
  } else if (command === 'logs') {
    const { name } = requireGame(store, args[0]);
    const [program, programArgs] = args.includes('--build')
      ? ['tail', ['-n', '200', buildLog(name)]]
      : ['journalctl', ['-u', `game@${name}`, '-n', '200', '--no-pager']];
    process.exitCode = spawnSync(program, programArgs, { stdio: 'inherit' }).status ?? 1;
  } else if (command === 'poll') {
    await poll(context);
  } else {
    throw new Error(`Unknown command "${command}".\n\n${USAGE}`);
  }
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
