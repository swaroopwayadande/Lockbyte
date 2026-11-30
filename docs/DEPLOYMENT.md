# Deployment

**Status: Prepared for a single VM; no Kubernetes required.**

## Recommended homelab layout

- One Linux VM (or small server) with Docker Compose.
- Reverse proxy on the host (Caddy/Nginx/Traefik) terminating TLS, or a WireGuard/Tailscale VPN. Do **not** port-forward the API directly.
- Persistent volumes for MongoDB, Redis, ClamAV signatures, encrypted storage, backups and monitor IPC.
- Backups copied to a separate external drive; passphrase stored elsewhere.

## Steps

1. Copy `.env.example` to `.env`, generate secrets (`JWT_ACCESS_SECRET`, `FILE_ENCRYPTION_MASTER_KEY`, `LOCKBYTE_BACKUP_PASSPHRASE`).
2. Review `deploy/clamav/clamd.conf` (loopback/private network, 110 MB stream limit).
3. `docker compose up -d --build`.
4. `docker compose ps` and check `/api/health` through the proxy.
5. Run `node scripts/migrate-workspaces.js` inside the server container for existing data.
6. Register your personal account at `/register`.
7. Run a backup, verify it, and perform a test restore (see RESTORE_GUIDE.md).

## Production requirements

`NODE_ENV=production` refuses missing secrets and disables development fallbacks. Redis should be enabled for multi-instance deployments. The process monitor should use auditd with narrowly scoped privileges. Keep backups off-site (external drive or future remote target).

See [DOCKER_GUIDE.md](DOCKER_GUIDE.md) and [HOMELAB_BEGINNER_GUIDE.md](HOMELAB_BEGINNER_GUIDE.md).
