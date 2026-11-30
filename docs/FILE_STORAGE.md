# File storage

**Status: Implemented (local filesystem).**

## Layout

```
STORAGE_ROOT/
  files/        encrypted, CLEAN files (permanent)
  quarantine/   encrypted uploads not yet released, infected or failed scans
  temp/         disposable plaintext upload/scan files (never permanent)
```

All paths are configurable via `STORAGE_ROOT` / `UPLOAD_TEMP_DIR`. `services/storage/index.js` validates internal storage names against a strict regex before any filesystem access, preventing path traversal from database values or requests.

## Large files

Multer writes uploads to disk, validation reads only headers plus streamed hashes, encryption is streamed in 1 MiB chunks, and ClamAV receives a stream. A 100 MB upload does not require a 100 MB in-memory buffer. Downloads and share-link downloads decrypt to a private temp file and stream to the response, so plaintext is never held in memory as a whole; the temp file is removed on completion or error.

Limits must be consistent across layers (reverse proxy `client_max_body_size`, Express/Multer, `MAX_FILE_SIZE_MB`, ClamAV `StreamMaxLength`). The supplied ClamAV config uses 110 MB so it can handle a 100 MB upload.

## Integrity and deduplication

Each 1 MiB ciphertext chunk has a GCM tag bound to the file ID and chunk index. Download verifies every tag. Uploads are deduplicated by SHA-256 + filename + owner for `CLEAN` files. File integrity monitoring beyond decryption checks is planned.
