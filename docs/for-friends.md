# Make a game for the server

The easiest start is to copy the [starter game](../template/), a small multiplayer game that already follows every rule here.

## Run it on your computer

You need Node 24.

```bash
npm install
npm run build
npm start
```

Open http://127.0.0.1:3000 in two windows.

## Put it online

1. Push your game to GitHub, with the version you want live on `main`.
2. Send Ryan the repo address and the name you want, such as `moba`.

After that, every push to `main` goes live by itself, usually within a few minutes. **Updating disconnects everyone who's playing**, so work on another branch and merge to `main` when you're ready.

Check progress on the server's dashboard. If an update fails, the previous version keeps running. Push a fix to try again.

## What your game needs

- **`package.json` and `package-lock.json`** in the top folder of the repo. Commit both.
- **A `start` script** that runs the server. `prestart` and `poststart` scripts are not run.
- **A `build` script**, only if your game needs building.
- **A `/health` page** that answers with status 200 once the game is ready, within 30 seconds of starting.
- **These settings**, read from `process.env`:

| Setting | Use it for |
|---|---|
| `HOST` and `PORT` | Your web server's address: `server.listen(PORT, HOST)` |
| `UDP_PORT` | geckos: `geckos({ multiplex: true, portRange: { min: UDP_PORT, max: UDP_PORT } })` |
| `DATA_DIR` | The folder for your saves |

They arrive as text, so convert the ports with `Number(...)`.

In the browser, connect with `geckos({ url: location.origin, port: null })`.

## Saving files

Your game has its own private folder at `process.env.DATA_DIR`. Read and write anything you like there. It survives updates and restarts, and other games can't see it.

```js
import { load, save } from './save.js'; // from the starter game

const scores = load('scores', []);
scores.push({ name: 'Kim', points: 40 });
save('scores', scores);
```

- Save **only** in `DATA_DIR`. The rest of your game's folder is read-only while it runs.
- Save as things happen, not only when the game shuts down.
- Updates keep old saves, so new versions need to be able to read them.
- The disk is shared by every game, so delete files you no longer need.

## Limits

- Your game can use up to 400 MB of memory, and its build up to 700 MB.
- Don't put passwords or API keys in the repo. Ask Ryan to add them on the server, and read them from `process.env`.
