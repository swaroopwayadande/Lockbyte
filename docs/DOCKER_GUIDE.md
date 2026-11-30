# Docker guide

**Status: Compose stack implemented; not all images were built in this environment.**

`docker-compose.yml` defines: `mongodb`, `redis`, `clamav`, `server`, `client`, `process-monitor`.

## Private networking

All services share the `backend` network. Only `client` publishes a port (`8080:80`). MongoDB, Redis and ClamAV are **not** published. The server uses service names as hostnames (`mongodb`, `redis`, `clamav`).

## Volumes

`mongo-data`, `redis-data`, `clamav-db`, `lockbyte-storage` (`/data/storage`), `lockbyte-backups`, `monitor-ipc` (`/run/lockbyte`). Permanent data is never stored in the container layer.

## Health checks and limits

Mongo, Redis, ClamAV and the API have health checks. All services have memory limits and `restart: unless-stopped`.

## Build context

Server and client Dockerfiles expect the **repository root** as build context (configured in Compose). The server image installs `p7zip` and `tar` for archive inspection and backups and runs as the `node` user.

## Process monitor

The container uses the psutil fallback by default because auditd log access needs host privileges. The backend reads events over `/run/lockbyte/monitor.sock`. For real EXECVE visibility, either grant a narrow audit-log mount to this container or run the Python monitor as a dedicated host service.

## Commands

```
docker compose up -d --build
docker compose logs -f server
docker compose exec server node /app/scripts/backup/lockbyte-backup.js status
docker compose down
```
