# Backups

**Status: Implemented (local encrypted backups; remote targets planned).**

Engine: `scripts/backup/lockbyte-backup.js` (Node, no new dependencies). Restic/Borg were evaluated; neither is installed here, so a native AES-256-GCM encrypted tar format is used. A restic adapter is planned.

## Contents

- MongoDB collections as newline-delimited Extended JSON via the installed `mongodb` driver (no `mongodump` required).
- Encrypted `storage/files` and `storage/quarantine` (temp is excluded).
- `.env.example`, `docker-compose.yml` and ClamAV config. `.env` is included **only** with `BACKUP_INCLUDE_SECRETS=true` / `--include-secrets`.
- `manifest.json` with timestamp, host, collection counts, file counts/bytes and config list.

## Commands

```
node scripts/backup/lockbyte-backup.js init
LOCKBYTE_BACKUP_PASSPHRASE=... node scripts/backup/lockbyte-backup.js backup --manual
node scripts/backup/lockbyte-backup.js list
node scripts/backup/lockbyte-backup.js verify <name>
node scripts/backup/lockbyte-backup.js status
node scripts/backup/lockbyte-backup.js prune
```

`BACKUP_SKIP_DB=true` skips MongoDB (used in file-only restore tests). Admin API: `GET /api/admin/backups/status`, `GET /api/admin/backups`, `POST /api/admin/backups`.

## Encryption and verification

AES-256-GCM with scrypt-derived key (16-byte salt, 12-byte IV, 16-byte tag), streamed. The backup is decrypted and verified immediately; a job is marked `SUCCESS` only if the auth tag, manifest, expected paths and recorded SHA-256 all pass. A failed job is marked `FAILED`, its archive removed, and the error recorded in state.

## Retention and scheduling

Daily (default 7) and weekly (default 4) retention via `prune`. The Node API can schedule backups with `BACKUP_ENABLED=true` and `BACKUP_SCHEDULE_HOURS`. A host cron/systemd timer is recommended for homelab use.

## Passphrase separation

Store `LOCKBYTE_BACKUP_PASSPHRASE` (or a 0600 passphrase file) **outside** the backup destination. See [RESTORE_GUIDE.md](RESTORE_GUIDE.md).
