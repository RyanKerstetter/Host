# Game Host: Design

Status: approved by Ryan on 2026-12-23. Replaces the earlier Coolify version.

## Intent

One small server that hosts many web games, so friends can build games and Ryan can host them. Each game has its own address, and pushing to `main` updates it.

## Decided by Ryan

- Linode 1 GB VPS. No Docker: friends are trusted.
- Games use geckos.io, so live traffic is WebRTC over UDP.
- Updates are automatic from `main`, using a script that can also be run by hand.
- A dashboard lists every hosted game with its name, health, last commit age, and whether it is pulling, building, or running normally.

## Approaches considered

| Approach | Why or why not |
|---|---|
| **Scripts + systemd + Caddy (chosen)** | Light enough for 1 GB; no container networking between geckos and players |
| Coolify | Recommends 2 cores and 2 GB; UDP publishing isn't documented |
| Docker + GitHub Actions | More isolation, but more parts, and geckos has an open Docker connection issue |

Manual updates from a dashboard button were considered. They need logins and permissions, so the dashboard is read-only for now.

## How it works

- `*.<domain>` points at the server. Caddy provides HTTPS and forwards each subdomain to that game's local web port.
- Each game has one web port (20001-20100, local only) and one UDP port (10001-10100, public).
- Each game is a systemd service with its own Linux user, a memory cap, and automatic restart.
- A timer checks every repo's `main` about once a minute. New commits are deployed one at a time.

Deploy steps, with the status the dashboard shows:

1. **Pulling:** fetch `main` into a new release folder.
2. **Building:** run `npm ci`, then `npm run build` if the game has one, as the game's user.
3. **Restarting:** point the game at the new folder, restart it, and wait for `/health`.
4. **Running**, or **Update failed**. A failed build never touches the running version. A failed health check switches back to the old one.

A failed commit isn't retried until a new commit arrives or Ryan runs `gamehost deploy`.

## Saved files

- Each game gets its own private folder, passed to it as `DATA_DIR`. Other games can't read it.
- It survives updates, restarts, and removing the game (unless `--purge` is used).
- The rest of the game's files are read-only while it runs, so a save in the wrong place fails immediately instead of vanishing on the next update.
- There is no per-game size limit, so one game could fill the disk.

## Dashboard

- Public and read-only at `https://dashboard.<domain>`. The bare domain redirects there. It shows commit titles but never build logs.
- Runs as its own unprivileged user and cannot change anything.

## Non-goals

- Hosting code from strangers, zero-downtime updates, non-Node games, friends registering their own games.

## Known limits

- Updates disconnect current players for a few seconds.
- All games share one Node version.
- 1 GB probably fits two to four small games. This is an estimate, not a measurement.
- Players on networks that block UDP can't connect, because there is no TURN relay.
