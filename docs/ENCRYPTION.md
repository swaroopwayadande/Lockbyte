# Encryption

**Status: Implemented.**

- Algorithm: **AES-256-GCM**, envelope encryption with a unique random DEK per file.
- The DEK is wrapped by a KEK from `FILE_ENCRYPTION_MASTER_KEY`; key versions (`FILE_ENCRYPTION_CURRENT_VERSION`, `FILE_ENCRYPTION_PREVIOUS_KEYS`) support rotation.
- Each 1 MiB chunk has its own IV and GCM tag; AAD binds the tag to the file ID and chunk index, so chunks cannot be reordered or swapped.
- `services/encryption/index.js` provides `encryptFile` (stream from temp file to quarantine) and `decryptFileToPath` (stream for rescans) in addition to the original buffer helpers.
- Admin endpoint `POST /api/admin/rotate-keys` re-wraps DEKs without touching ciphertext.
- Keys are never sent to the client or logged.

## Key recovery — partially implemented

`scripts/backup/lockbyte-backup.js` excludes `.env` and master keys by default. Include secrets only with explicit `--include-secrets` support/configuration and store the backup passphrase **separately** from the destination. A restore drill must verify that a sample encrypted file decrypts with the restored key material. Automated recovery-secret escrow is planned; see [BACKUPS.md](BACKUPS.md) and [RESTORE_GUIDE.md](RESTORE_GUIDE.md).
