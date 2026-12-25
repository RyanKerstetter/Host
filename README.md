# Game Host

Hosts many browser games on one small server. Each game gets its own address, such as `https://moba.example.com`, and updates itself when its `main` branch changes.

- [Set up the server](docs/setup.md)
- [How to add a game](docs/how-to-add.md) (send this to anyone making a game, or their AI agent)
- [Starter game](template/)

## Commands

Run these on the server:

| Command | What it does |
|---|---|
| `sudo gamehost add moba https://github.com/kim/moba` | Host a new game |
| `sudo gamehost deploy moba` | Update a game now, or retry a failed update |
| `sudo gamehost list` | Show every game and its health |
| `sudo gamehost logs moba` | Show a game's output |
| `sudo gamehost logs moba --build` | Show its last build |
| `sudo gamehost remove moba` | Stop hosting it, but keep its saves |
| `sudo gamehost remove moba --purge` | Stop hosting it and delete its saves |

The dashboard is at `https://dashboard.<your domain>`. Anyone can view it. It shows each game's memory and CPU use, and commit titles, including those from private repos.

## Where things are on the server

| Path | Contents |
|---|---|
| `/srv/games/<name>/data` | The game's saves |
| `/etc/gamehost/config.json` | Domain, Discord webhook, GitHub token |
| `/etc/gamehost/secrets/<name>.env` | Optional passwords and API keys for one game |
| `/opt/gamehost` | This program |

## Development

`npm test` runs the tests. There are no dependencies to install. See the [design](docs/superpowers/specs/2026-12-23-game-host-design.md) for how it works.
