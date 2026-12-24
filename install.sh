#!/bin/bash
# Sets up (or upgrades) the game host on a fresh Ubuntu 24.04 server.
set -euo pipefail

usage="Usage: sudo bash install.sh <domain> [--no-firewall]"
domain="${1:-}"
firewall=yes
[[ "${2:-}" == "--no-firewall" ]] && firewall=no

[[ $EUID -eq 0 ]] || { echo "$usage" >&2; exit 1; }
if [[ ! "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$ ]]; then
  echo "$usage   (for example: sudo bash install.sh example.com)" >&2
  exit 1
fi
source_dir="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

echo "== Installing packages"
apt-get update -q
apt-get install -yq ca-certificates curl git gnupg ufw
install -d /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
  > /etc/apt/sources.list.d/nodesource.list
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
echo "deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" \
  > /etc/apt/sources.list.d/caddy.list
apt-get update -q
apt-get install -yq nodejs caddy

if [[ -z "$(swapon --show)" ]]; then
  echo "== Adding 2 GB of swap for builds"
  [[ -f /swapfile ]] || fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Installing gamehost"
if [[ "$source_dir" != /opt/gamehost ]]; then
  rm -rf /opt/gamehost
  install -d /opt/gamehost
  cp -r "$source_dir"/{package.json,bin,src,public,systemd} /opt/gamehost/
fi
chown -R root:root /opt/gamehost
chmod -R u=rwX,go=rX /opt/gamehost
install -m 755 /opt/gamehost/bin/gamehost /usr/local/bin/gamehost
install -m 644 /opt/gamehost/systemd/* /etc/systemd/system/
install -d /srv/games /etc/caddy/games /var/lib/gamehost/{games,state,env}
install -d -m 700 /var/log/gamehost /etc/gamehost /etc/gamehost/secrets
if [[ ! -f /etc/gamehost/config.json ]]; then
  (umask 077; printf '{\n  "domain": "%s",\n  "discordWebhook": "",\n  "githubToken": ""\n}\n' "$domain" > /etc/gamehost/config.json)
elif ! grep -q "\"domain\": \"$domain\"" /etc/gamehost/config.json; then
  echo "This server is already set up for a different domain. Edit /etc/gamehost/config.json first." >&2
  exit 1
fi

if [[ -f /etc/caddy/Caddyfile ]] && ! grep -q 'games/\*\.caddy' /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-gamehost
fi
cat > /etc/caddy/Caddyfile <<CADDY
dashboard.$domain {
	reverse_proxy 127.0.0.1:19000
}

$domain {
	redir https://dashboard.$domain/
}

import /etc/caddy/games/*.caddy
CADDY

if [[ $firewall == yes ]]; then
  echo "== Configuring the firewall"
  # Allow whichever SSH port is really in use, so this can't lock you out.
  mkdir -p /run/sshd
  ssh_ports="$(sshd -T | awk '$1 == "port" { print $2 }')"
  [[ -n "$ssh_ports" ]] || { echo "Could not find the SSH port, so the firewall was left alone." >&2; exit 1; }
  for port in $ssh_ports; do ufw allow "$port/tcp"; done
  ufw allow 80/tcp
  ufw allow 443
  ufw allow 10001:10100/udp
  ufw --force enable
fi

systemctl daemon-reload
systemctl enable --quiet caddy gamehost-dashboard gamehost-poll.timer
systemctl restart gamehost-dashboard gamehost-poll.timer
systemctl reload-or-restart caddy

echo
echo "Done. Dashboard: https://dashboard.$domain"
echo "Add a game with: sudo gamehost add <name> https://github.com/<owner>/<repo>"
