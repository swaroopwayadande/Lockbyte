# File upload workflow

1. `multer` memory storage receives up to 10 files of at most `MAX_FILE_SIZE_MB` each. Nothing is written to a public directory.
2. `validateFile` checks:
   - non-empty buffer and configured size limit;
   - sanitized filename (path components, control characters and unsafe characters removed);
   - extension against the allowlist;
   - declared browser MIME against the extension's accepted types;
   - magic bytes via `file-type`; text formats additionally require plausible UTF-8 and few control characters.
3. A random DEK and base IV are generated; the plaintext is encrypted in 1 MiB AES-256-GCM chunks with per-chunk tags bound to the file context.
4. The ciphertext is written to `storage/quarantine/` under a random 32-hex `.enc` name.
5. The original in-memory buffer is sent to ClamAV via `INSTREAM`.
   - `CLEAN`: continue.
   - `SKIPPED_DEV`: continue only when scanning is explicitly disabled outside production; the response and UI carry a warning.
   - `INFECTED` or `ERROR` in production: quarantine file deleted, `MalwareScan` recorded, user notified, `MALWARE_DETECTED` alert generated, upload rejected.
6. Duplicate detection (same owner + SHA-256 + filename + CLEAN status) returns the existing file instead of storing another copy.
7. A `File` record is created with encryption metadata and the scan id; quarantine file is renamed into `storage/files/`.
8. `FILE_UPLOADED` is written to the audit log.

## Defences

No browser-supplied name or MIME is trusted for storage decisions. Storage names are generated server-side and validated by a strict regex before any filesystem access, preventing path traversal. Files are never served statically.
