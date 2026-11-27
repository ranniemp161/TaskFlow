# Deploying TaskFlow to the Ubuntu VM

Everything the VM needs, except secrets, lives in this folder. A fresh VM (Ubuntu 24.04 with Docker) can be rebuilt in about 10 minutes.

## Rebuild

From Windows, in the repo root:

```powershell
# VirtualBox port rule for HTTPS (HTTP 8000->80 and SSH 2222->22 already exist)
& "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" controlvm "Ubuntu-VPS-Lab" natpf1 "HTTPS,tcp,127.0.0.1,8443,,443"
# Copy this folder to the VM
scp -P 2222 -r deploy rannie@127.0.0.1:~/
```

On the VM:

```bash
sudo bash ~/deploy/setup-vm.sh
```

Then the manual steps it prints: create `/opt/taskflow/.env`, `docker login ghcr.io`, `docker compose up -d`, `sudo tailscale up`, `sudo /usr/local/sbin/renew-taskflow-cert`.

If a Tailscale machine named `ubuntu-vps-lab` already exists in the admin console, delete it before `tailscale up`, otherwise the VM becomes `ubuntu-vps-lab-1` and the certificate name no longer matches.

## What goes where

| File | Installed to |
|---|---|
| `compose.yaml` | `/opt/taskflow/compose.yaml` |
| `docker/daemon.json` | `/etc/docker/daemon.json` (log rotation) |
| `nginx/taskflow-ratelimit.conf` | `/etc/nginx/conf.d/` (per-IP sign-in limit zone) |
| `nginx/taskflow-upstream.conf` | `/etc/nginx/snippets/` (proxy settings) |
| `nginx/taskflow-proxy.conf` | `/etc/nginx/snippets/` (routing, sign-in rate limit) |
| `nginx/taskflow.conf` | `/etc/nginx/sites-available/taskflow` (127.0.0.1:8443, self-signed) |
| `nginx/taskflow-tailnet.conf` | `/etc/nginx/sites-available/taskflow-tailnet` (Let's Encrypt via Tailscale) |
| `tailscale/renew-taskflow-cert` | `/usr/local/sbin/` |
| `tailscale/taskflow-cert-renew.{service,timer}` | `/etc/systemd/system/` |

## Update the app

```bash
cd /opt/taskflow && docker compose pull && docker compose up -d
```
