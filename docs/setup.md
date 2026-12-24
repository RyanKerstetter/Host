# Set up the server

You need a Linode account and a domain name.

## 1. Create the Linode

- **Image:** Ubuntu 24.04 LTS
- **Plan:** the 1 GB shared plan
- **Region:** the one closest to your players
- **SSH key:** add yours
- **Backups:** recommended, because this is the only copy of your games' saves

If you attach a Linode Cloud Firewall, allow inbound TCP 22, 80, and 443, and UDP 10001-10100. The installer sets up the server's own firewall with the same rules.

## 2. Point your domain at it

Add these records where your domain's DNS is managed, using the Linode's IP address:

| Type | Name | Value |
|---|---|---|
| A | `@` | the Linode's IPv4 address |
| A | `*` | the Linode's IPv4 address |

If you use Cloudflare for DNS, set both records to "DNS only".

## 3. Install

Put this project on GitHub, then on the server:

```bash
git clone https://github.com/<you>/<this-repo>.git ~/gamehost
cd ~/gamehost
sudo bash install.sh example.com
```

Open `https://dashboard.example.com`. The first visit can take a minute while the HTTPS certificate is issued.

To upgrade later, run `git pull` in `~/gamehost` and run the installer again. Games and saves are kept.

## 4. Optional settings

Edit `/etc/gamehost/config.json`. Changes apply on the next update check.

- **`discordWebhook`:** posts update results to a channel. In Discord, open the channel's settings, then Integrations, then Webhooks.
- **`githubToken`:** needed only for private repos. Create a fine-grained token with read-only "Contents" access to those repos. A fine-grained token covers one owner, so keep private games in one GitHub organization.

## 5. Host the starter game first

This checks that UDP works before anyone builds on it. Copy the contents of `template/` into a new GitHub repo, then:

```bash
sudo gamehost add hello https://github.com/<you>/<repo>
```

Open `https://hello.example.com` on two devices, with one on mobile data. Both should show "2 playing", and each should see the other's dot move. If it stays on "Connecting…", check that UDP 10001-10100 is allowed in the Linode Cloud Firewall.

## When something goes wrong

- **A game failed to build:** `sudo gamehost logs <name> --build`
- **A game isn't responding:** `sudo gamehost logs <name>`
- **Builds are killed or very slow:** the server is probably out of memory. Resize to the 2 GB plan.
- **A game needs more than 400 MB of memory:** run `sudo systemctl edit game@<name>`, add `[Service]` and `MemoryMax=600M`, then `sudo systemctl restart game@<name>`.
- **A game needs a password or API key:** put `KEY=value` lines in `/etc/gamehost/secrets/<name>.env`, then restart it the same way.
- **The disk is filling up:** `sudo du -sh /srv/games/*` shows which game is using it. Games have no size limit.
