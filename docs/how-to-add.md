# How to add a game

This guide is for anyone putting a browser game on this server, including AI coding agents. It covers everything the game's repo needs.

**Only the server's owner can add a game.** You can prepare the repo yourself, but you must then [contact the owner](#contact-the-owner) to have it hosted. The owner is the person who gave you this guide or the link to the server.

**If you are an AI agent:** make and test the changes in the game's repo, then give your user the filled-in message from [Contact the owner](#contact-the-owner) to send. Don't try to log in to the server or run `gamehost` commands. If you don't know the owner, the game's name, or the server's domain, ask your user.

## How hosting works

- The game is a Node.js web server in its own GitHub repo. It serves its own pages.
- It gets its own address, `https://<name>.<domain>`, at the root of that address. The host handles HTTPS.
- About once a minute, the host checks the repo's `main` branch. For a new commit, it unpacks a fresh copy, runs `npm ci`, runs the `build` script if there is one, and starts the game with the `start` script.
- If the build or start fails, the host goes back to the previous version.

## Requirements

- [ ] The repo is on GitHub, and the version to host is on a branch named `main`.
- [ ] `package.json` and `package-lock.json` are committed in the top folder of the repo, and `npm ci` works.
- [ ] The game runs on Linux with Node 24.
- [ ] `package.json` has a `start` script that runs the server and keeps running.
- [ ] If the game needs building, `package.json` has a `build` script.
- [ ] The web server listens on `HOST` and `PORT` from the environment.
- [ ] `GET /health` returns status 200 within 30 seconds of starting. It must not redirect or need a login.
- [ ] Anything the game saves goes in the `DATA_DIR` folder.
- [ ] If the game uses UDP, it uses only `UDP_PORT`.
- [ ] No passwords or API keys are in the repo.

### Settings the host provides

Read these from `process.env` when the game starts. They arrive as text, so convert the ports with `Number(...)`.

| Setting | Use it for |
|---|---|
| `HOST`, `PORT` | The web server's address |
| `UDP_PORT` | The one public UDP port for this game |
| `DATA_DIR` | The full path of the folder for saved files |
| `NODE_ENV` | Always `production` |

Don't hard-code the ports. They are different for each game. These settings are **not** available to the `build` script.

## Web server

This is the smallest server that meets the requirements, not counting the game's own pages:

```js
import http from 'node:http';

const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 3000);

const server = http.createServer((request, response) => {
  if (request.url === '/health') return response.end('ok');
  // Serve the game's pages here.
  response.writeHead(404).end('Not found');
});

server.listen(PORT, HOST);
```

With Express, use `app.get('/health', (request, response) => response.send('ok'))` and `app.listen(PORT, HOST)`.

In the browser, use the page's own address and never `localhost` or a fixed port. For example, use `fetch('/api/scores')`.

## Multiplayer

Use either of these. A single-player game needs neither.

**WebSockets** (including Socket.IO) work through the web server on `PORT`. Connect to the page's own address:

```js
const socket = new WebSocket(`wss://${location.host}`); // use ws:// when testing on your computer
```

**geckos.io** sends live traffic over UDP. All players must share the one UDP port:

```js
// Server. `server` is the http server from above.
import geckos from '@geckos.io/server';

const UDP_PORT = Number(process.env.UDP_PORT ?? 10001);
const io = geckos({ multiplex: true, portRange: { min: UDP_PORT, max: UDP_PORT } });
io.addServer(server);
```

```js
// Browser. `port: null` is required, because geckos otherwise uses port 9208.
import geckos from '@geckos.io/client';

const channel = geckos({ url: location.origin, port: null });
```

The geckos server package depends on `node-datachannel`, which has an install script. If npm blocks it, allow it in `package.json` as the starter game does.

## Saving files

Save only in `DATA_DIR`. It is private to the game and survives updates and restarts.

**A folder inside the repo won't work, even if it is gitignored.** Each update starts from a fresh copy of the repo, and the game can't write to that copy while it runs.

```js
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR ?? './data'; // ./data is for your own computer
fs.mkdirSync(DATA_DIR, { recursive: true });

const file = path.join(DATA_DIR, 'scores.json');

function saveScores(scores) {
  // Write then rename, so a crash can't leave a half-written file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(scores));
  fs.renameSync(`${file}.tmp`, file);
}

function loadScores() {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
}
```

- Any file type works, including SQLite databases. Add your local save folder to `.gitignore`.
- Save as things happen, not only at shutdown. On an update the game gets `SIGTERM`, then has 10 seconds to stop.
- New versions must be able to read old saves. If an update fails, the previous version starts again with the same files, so avoid changes it can't read.
- If the game already has saves to bring over, tell the owner. They have to copy them to the server.
- The disk is shared by every game, so delete files you no longer need.

## Limits and common problems

- **Memory:** 400 MB while running and 700 MB while building.
- **Build time:** 10 minutes.
- **`prestart` and `poststart` don't run.** Put that work in `build`.
- **Development packages:** `devDependencies` are installed, so build tools can stay there.
- **Git submodules and Git LFS files aren't downloaded.** Commit those files normally.
- **The game must be in the repo's top folder.** A subfolder can't be hosted on its own.
- **No compilers, Docker, or database servers are provided.** npm packages with native code need a ready-made Linux version. For a database, use files or SQLite.
- **Upper and lower case matter in file names on Linux**, even if they don't on your computer.
- **Only the web address and `UDP_PORT` can be reached from outside.** Other ports are blocked.
- **Passwords and API keys:** read them from `process.env` when the game starts, and send the owner their names. Send the values privately. They aren't available during the build.

## Test it first

Run this in the game's folder with Node 24. It uses the host's settings and a save folder outside the repo.

macOS, Linux, or Git Bash:

```bash
npm ci
npm run build --if-present
HOST=127.0.0.1 PORT=3000 UDP_PORT=10001 NODE_ENV=production DATA_DIR="$(mktemp -d)" node --run start
```

Windows PowerShell:

```powershell
npm ci
npm run build --if-present
$env:HOST='127.0.0.1'; $env:PORT='3000'; $env:UDP_PORT='10001'; $env:NODE_ENV='production'
$env:DATA_DIR="$env:TEMP\game-data"
node --run start
```

Then check that:

1. `http://127.0.0.1:3000/health` returns status 200.
2. The game works at `http://127.0.0.1:3000`. For multiplayer, open it in two windows.
3. Saves appear in the `DATA_DIR` folder, and the game wrote nothing inside the repo.
4. Saves are still there after you restart the game with the same `DATA_DIR`.

## Contact the owner

Push the finished game to `main`, then send the owner this:

```text
Please add my game to the server.

Name:
Repo: https://github.com/<owner>/<repo>
Private repo: yes / no
Passwords or API keys it needs (names only): none
Existing saves to copy over: yes / no
```

- **Name:** this becomes the web address. Use 1-20 lowercase letters, digits, or hyphens, and don't start or end with a hyphen. `www`, `api`, `admin`, `dashboard`, and `mail` are reserved.
- **Private repo:** the owner needs read access to it before it can be added. The dashboard publicly shows the repo's address and the title of its latest commit.

## After it is added

- Open `https://<name>.<domain>`. If it is multiplayer, test it on two devices, with one on mobile data.
- **Every push to `main` goes live by itself**, usually within a few minutes, and disconnects everyone who is playing. Work on another branch and merge when you're ready.
- Check progress at `https://dashboard.<domain>`.

| Dashboard shows | What to do |
|---|---|
| Pulling, Building, or Restarting | Wait. An update is in progress. |
| Running | Nothing. The latest version is live. |
| Update failed | The previous version is normally still running. Fix the problem and push again. |
| Failed to start | No version has worked yet. Fix the problem and push again. |
| Not responding | `/health` isn't answering. The game may have crashed, and is restarted automatically if so. |
| Could not check GitHub | Check that the repo still exists and has a `main` branch. If it is private, ask the owner to check their access. |

A commit that fails to build or start isn't tried again until you push a new one. Contact the owner to see the game's logs, retry an update, change a password or API key, rename the game, or remove it.

## Starter game

The [starter game](../template/) is a small multiplayer game that follows every rule here. Copy it to begin a new game, or compare against it when adapting one. If you can't open the link, ask the owner for a copy.
