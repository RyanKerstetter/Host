import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const GAMES = '/srv/games';
const LOGS = '/var/log/gamehost';
const ENV = '/var/lib/gamehost/env';
const CADDY = '/etc/caddy/games';

export const buildLog = (name) => path.join(LOGS, `${name}.log`);

export function run(command, args, { env, output, timeout = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['ignore', output ?? 'pipe', output ?? 'pipe'],
      timeout,
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr?.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} failed (${signal ?? `exit ${code}`}) ${stderr.trim().slice(-500)}`.trim()));
    });
  });
}

export async function isHealthy(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(2000), redirect: 'manual',
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export function createSystem({ githubToken } = {}) {
  const user = (name) => `game-${name}`;
  const dir = (name, ...rest) => path.join(GAMES, name, ...rest);
  const unit = (name) => `game@${name}.service`;

  const gitEnv = { GIT_TERMINAL_PROMPT: '0' };
  if (githubToken) {
    // Passed through the environment so the token never appears in the process list.
    const login = Buffer.from(`x-access-token:${githubToken}`).toString('base64');
    Object.assign(gitEnv, {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${login}`,
    });
  }
  const git = (args) => run('git', args, { env: gitEnv });
  const repoGit = (name, ...args) => git([`--git-dir=${dir(name, 'repo.git')}`, ...args]);

  return {
    async createGame({ name, url, webPort, udpPort }) {
      const account = user(name);
      await run('id', ['-u', account]).catch(() => run('useradd', [
        '--system', '--user-group', '--no-create-home', '--home-dir', dir(name, 'home'),
        '--shell', '/usr/sbin/nologin', account,
      ]));
      fs.mkdirSync(dir(name, 'releases'), { recursive: true });
      fs.mkdirSync(dir(name, 'repo.git'), { recursive: true, mode: 0o700 });
      await run('install', ['-d', '-m', '700', '-o', account, '-g', account, dir(name, 'home'), dir(name, 'data')]);
      await repoGit(name, 'init', '--quiet', '--bare');

      fs.mkdirSync(ENV, { recursive: true });
      fs.writeFileSync(path.join(ENV, `${name}.env`), [
        'NODE_ENV=production', 'HOST=127.0.0.1', `PORT=${webPort}`, `UDP_PORT=${udpPort}`,
        `DATA_DIR=${dir(name, 'data')}`, `HOME=${dir(name, 'home')}`, '',
      ].join('\n'));

      const site = path.join(CADDY, `${name}.caddy`);
      fs.writeFileSync(site, `${new URL(url).host} {\n\treverse_proxy 127.0.0.1:${webPort}\n}\n`);
      try {
        await run('caddy', ['validate', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile']);
        await run('systemctl', ['reload', 'caddy']);
      } catch (error) {
        fs.rmSync(site, { force: true });
        throw error;
      }
      await run('systemctl', ['enable', '--quiet', unit(name)]);
    },

    async removeGame({ name }, { purge }) {
      await run('systemctl', ['disable', '--now', '--quiet', unit(name)]);
      fs.rmSync(path.join(CADDY, `${name}.caddy`), { force: true });
      await run('systemctl', ['reload', 'caddy']);
      fs.rmSync(path.join(ENV, `${name}.env`), { force: true });
      if (purge) {
        fs.rmSync(dir(name), { recursive: true, force: true });
        await run('userdel', [user(name)]);
      } else {
        for (const part of ['releases', 'repo.git', 'current']) {
          fs.rmSync(dir(name, part), { recursive: true, force: true });
        }
      }
    },

    async remoteHead({ repo }) {
      const output = await git(['ls-remote', repo, 'refs/heads/main']);
      const sha = output.split(/\s/)[0];
      if (!sha) throw new Error('The repo has no main branch.');
      return sha;
    },

    async fetchCommit({ name, repo }) {
      await repoGit(name, 'fetch', '--quiet', '--depth=1', '--no-tags', repo, '+refs/heads/main:refs/heads/main');
      const output = await repoGit(name, 'log', '-1', '--format=%H%n%ct%n%s', 'refs/heads/main');
      const [sha, seconds, ...subject] = output.trimEnd().split('\n');
      return { sha, message: subject.join(' ').slice(0, 200), committedAt: new Date(seconds * 1000).toISOString() };
    },

    async createRelease({ name }, sha) {
      const release = `${sha.slice(0, 12)}-${Date.now()}`;
      const target = dir(name, 'releases', release);
      await run('install', ['-d', '-m', '750', '-o', user(name), '-g', user(name), target]);
      try {
        // Unpack as the game's user so a repo can never write outside its own folder.
        await run('bash', ['-c',
          'set -o pipefail; git --git-dir="$1" archive "$2" | runuser -u "$3" -- tar -x -C "$4"',
          'extract', dir(name, 'repo.git'), sha, user(name), target]);
      } catch (error) {
        fs.rmSync(target, { recursive: true, force: true });
        throw error;
      }
      return release;
    },

    async build({ name }, release) {
      const target = dir(name, 'releases', release);
      const log = fs.openSync(buildLog(name), 'w', 0o600);
      try {
        await run('systemd-run', [
          '--quiet', '--wait', '--pipe', '--collect',
          `--uid=${user(name)}`, `--gid=${user(name)}`, `--working-directory=${target}`,
          `--setenv=HOME=${dir(name, 'home')}`, '--setenv=CI=true',
          '-p', 'MemoryMax=700M', '-p', 'RuntimeMaxSec=600', '-p', 'CPUWeight=20',
          '-p', 'NoNewPrivileges=yes', '-p', 'PrivateTmp=yes',
          '-p', 'ProtectHome=yes', '-p', 'ProtectSystem=strict',
          '-p', `ReadWritePaths=${target} ${dir(name, 'home')}`,
          '/bin/bash', '-c', 'npm ci --no-audit --no-fund && npm run build --if-present',
        ], { output: log, timeout: 660_000 });
      } catch {
        throw new Error(`Build failed. See: gamehost logs ${name} --build`);
      } finally {
        fs.closeSync(log);
      }
    },

    async activate({ name }, release) {
      const link = dir(name, 'current');
      fs.rmSync(`${link}.new`, { force: true });
      fs.symlinkSync(path.join('releases', release), `${link}.new`);
      fs.renameSync(`${link}.new`, link);
      await run('systemctl', ['restart', unit(name)]);
    },

    stop: ({ name }) => run('systemctl', ['stop', unit(name)]),

    async waitUntilHealthy({ webPort }) {
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await isHealthy(webPort)) return true;
        await sleep(1000);
      }
      return false;
    },

    async deleteRelease({ name }, release) {
      fs.rmSync(dir(name, 'releases', release), { recursive: true, force: true });
    },

    async pruneReleases({ name }, keep) {
      for (const release of fs.readdirSync(dir(name, 'releases'))) {
        if (!keep.includes(release)) await this.deleteRelease({ name }, release);
      }
    },
  };
}
