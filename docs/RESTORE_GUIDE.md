# Restore guide

**Status: Implemented for files and MongoDB; test-restore verified.**

## Safe restore drill

```
LOCKBYTE_BACKUP_PASSPHRASE=... node scripts/backup/lockbyte-backup.js restore <name> --dry-run
LOCKBYTE_BACKUP_PASSPHRASE=... node scripts/backup/lockbyte-backup.js restore <name> --target /tmp/lockbyte-restore-test --no-db
```

A dry run decrypts and extracts only to a temp directory and changes nothing. A target restore writes files to a separate directory. Mongo restore uses `RESTORE_MONGODB_URI` (defaults to `MONGODB_URI`) and refuses to write into non-empty collections unless `--drop` is supplied.

## Full restore (destructive)

1. Stop the API.
2. Verify the archive: `verify <name>`.
3. Restore to a temporary location first and inspect the manifest.
4. Restore files with `--force` (the current `files/` and `quarantine/` directories are renamed with a timestamp instead of being deleted).
5. Restore MongoDB with `--drop` when replacing collections.
6. If the backup included `.env`, confirm the restored `FILE_ENCRYPTION_MASTER_KEY` matches the encrypted files. Otherwise copy the key material from its separate secret store.
7. Start the API and download a known file to prove decryption works.

## Verification after restore

- `GET /api/health` returns OK.
- Sign in and open a previously encrypted file; a GCM auth error means key material does not match.
- `node scripts/backup/lockbyte-backup.js status` shows the restore record.

`recovery-check` automation and remote destinations are planned.
