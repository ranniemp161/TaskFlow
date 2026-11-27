#!/usr/bin/env bash
# Rebuilds the TaskFlow host setup on Ubuntu 24.04 (Docker already installed).
#
#   sudo bash ~/deploy/setup-vm.sh
#
# Safe to re-run: every step checks or overwrites with the same result.
# It never touches secrets. Afterwards, by hand: /opt/taskflow/.env,
# `docker login ghcr.io`, `docker compose up -d`, `tailscale up`.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
    echo "Run with sudo: sudo bash $0" >&2
    exit 1
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
APP_USER="${SUDO_USER:-rannie}"
APP_DIR=/opt/taskflow

step() { printf '\n== %s\n' "$*"; }

step "Checking prerequisites"
for cmd in docker nginx ufw openssl curl; do
    command -v "$cmd" > /dev/null || { echo "Missing: $cmd" >&2; exit 1; }
done
docker compose version > /dev/null

step "Docker access for $APP_USER"
if id -nG "$APP_USER" | grep -qw docker; then
    echo "Already in the docker group."
else
    usermod -aG docker "$APP_USER"
    echo "Added to the docker group. Log out and SSH in again before using docker."
fi

step "Docker log rotation (10 MB x 3 per container)"
if ! cmp -s "$HERE/docker/daemon.json" /etc/docker/daemon.json 2>/dev/null; then
    [ -f /etc/docker/daemon.json ] && cp -a /etc/docker/daemon.json "/etc/docker/daemon.json.bak.$(date +%s)"
    install -m 644 "$HERE/docker/daemon.json" /etc/docker/daemon.json
    python3 -m json.tool /etc/docker/daemon.json > /dev/null
    systemctl restart docker
    echo "Installed; Docker restarted. Recreate running containers to apply."
else
    echo "Already configured."
fi

step "App folder $APP_DIR"
install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR"
install -m 644 -o "$APP_USER" -g "$APP_USER" "$HERE/compose.yaml" "$APP_DIR/compose.yaml"
if [ -f "$APP_DIR/.env" ]; then
    chown "$APP_USER:$APP_USER" "$APP_DIR/.env"
    chmod 600 "$APP_DIR/.env"
    echo ".env present (permissions set to 600)."
else
    echo ".env missing - create it before starting the app (see README step)."
fi

step "Self-signed certificate for 127.0.0.1"
if [ ! -f /etc/ssl/private/taskflow.key ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
        -keyout /etc/ssl/private/taskflow.key \
        -out /etc/ssl/certs/taskflow.crt \
        -subj "/CN=TaskFlow local" \
        -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" 2> /dev/null
    echo "Created."
else
    echo "Already exists."
fi
chmod 600 /etc/ssl/private/taskflow.key

step "NGINX sites"
install -m 644 "$HERE/nginx/taskflow-ratelimit.conf" /etc/nginx/conf.d/taskflow-ratelimit.conf
install -m 644 "$HERE/nginx/taskflow-upstream.conf" /etc/nginx/snippets/taskflow-upstream.conf
install -m 644 "$HERE/nginx/taskflow-proxy.conf" /etc/nginx/snippets/taskflow-proxy.conf
install -m 644 "$HERE/nginx/taskflow.conf" /etc/nginx/sites-available/taskflow
install -m 644 "$HERE/nginx/taskflow-tailnet.conf" /etc/nginx/sites-available/taskflow-tailnet
ln -sfn /etc/nginx/sites-available/taskflow /etc/nginx/sites-enabled/taskflow
rm -f /etc/nginx/sites-enabled/default   # the link only; sites-available/default stays
if [ -f /etc/ssl/tailscale/ubuntu-vps-lab.crt ]; then
    ln -sfn /etc/nginx/sites-available/taskflow-tailnet /etc/nginx/sites-enabled/taskflow-tailnet
    echo "Tailnet site enabled."
else
    echo "Tailnet site waits for its certificate (renew-taskflow-cert enables it)."
fi
nginx -t
systemctl reload nginx

step "Firewall (SSH, HTTP, HTTPS)"
ufw allow OpenSSH > /dev/null
ufw allow 'Nginx HTTP' > /dev/null
ufw allow 'Nginx HTTPS' > /dev/null
ufw status | sed -n '1p;/ALLOW/p'

step "Tailscale package"
if ! command -v tailscale > /dev/null; then
    curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/noble.noarmor.gpg \
        -o /usr/share/keyrings/tailscale-archive-keyring.gpg
    curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/noble.tailscale-keyring.list \
        -o /etc/apt/sources.list.d/tailscale.list
    apt-get update -qq
    apt-get install -y -qq tailscale
fi
systemctl enable --now tailscaled > /dev/null
tailscale version | head -1

step "Certificate renewal timer"
install -m 755 "$HERE/tailscale/renew-taskflow-cert" /usr/local/sbin/renew-taskflow-cert
install -m 644 "$HERE/tailscale/taskflow-cert-renew.service" /etc/systemd/system/
install -m 644 "$HERE/tailscale/taskflow-cert-renew.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now taskflow-cert-renew.timer > /dev/null
echo "Timer enabled."

step "Done. Remaining manual steps:"
cat <<EOF
  1. nano $APP_DIR/.env && chmod 600 $APP_DIR/.env     (DATABASE_URL, PORT=3000)
  2. docker login ghcr.io -u ranniemp161                (classic token, read:packages)
  3. cd $APP_DIR && docker compose pull && docker compose up -d
  4. sudo tailscale up                                   (approve in browser)
  5. sudo /usr/local/sbin/renew-taskflow-cert            (gets cert, enables tailnet site)
EOF
