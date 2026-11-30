# Homelab beginner guide

**Status: Guide written for newcomers.**

You do **not** need to understand Kubernetes, NAS systems or advanced networking to run Lockbyte.

## Words you will see

- **VM** — a computer running inside your computer. Start with Ubuntu Server in VirtualBox or Proxmox.
- **Docker** — a way to run prepared programs without installing all their dependencies.
- **Reverse proxy** — a front door that handles HTTPS and forwards requests to Lockbyte.
- **VPN** — a private tunnel so you can reach your server from outside your home without exposing it publicly.
- **Volume** — a folder that survives container restarts.

## Simplest path

1. Install Docker and Docker Compose on a Linux VM.
2. Put the Lockbyte folder on the VM, create `.env`, and set strong random secrets.
3. Run `docker compose up -d --build`.
4. Open `http://<vm-ip>:8080` from a browser on your home network.
5. Register a personal account. Create an organization only if you want to invite others.
6. Set up a VPN and put a TLS reverse proxy in front before accessing it away from home.

## Backups

Set `LOCKBYTE_BACKUP_PASSPHRASE` in a root-only file **outside** the backup folder. Run a manual backup, then a `--dry-run` restore. Copy the backup folder to an external drive regularly.

## Safety rules

Do not forward port 5000/27017/3310/6379 to the internet. Do not run the web app as root. Keep your OS and Docker updated.
