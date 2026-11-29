# File encryption workflow

## Key hierarchy

```
FILE_ENCRYPTION_MASTER_KEY (env, KEK, version v1)
        │  AES-256-GCM wrap (random IV + tag)
        ▼
per-file DEK (32 random bytes, never persisted in plaintext)
        │  AES-256-GCM, 1 MiB chunks
        ▼
ciphertext on disk
```

- The KEK is 32+ bytes from `FILE_ENCRYPTION_MASTER_KEY`, base64-decoded. It is never logged or stored in MongoDB.
- `FILE_ENCRYPTION_CURRENT_VERSION` labels the active KEK. Previous KEKs live in `FILE_ENCRYPTION_PREVIOUS_KEYS` as a JSON map so older files remain decryptable.
- Each file gets a unique DEK, unique 8-byte base IV and per-chunk 4-byte counter. AAD is `fileId:counter`, so chunks cannot be reordered or moved between files.
- `File.encryption` stores `algorithm`, `keyVersion`, `wrappedKey`, `iv`, `authTags[]` and `chunkSize`.

## Decryption

The wrapped DEK is unwrapped with the KEK of its recorded version, each chunk is decrypted with its derived IV and verified against its GCM tag, and the count of chunks is checked against the tag list. Any authentication failure returns a generic 500 and logs only the file id and reason.

## Rotation

`rewrapMetadata(metadata)` unwraps the DEK with the old KEK and re-wraps it under the current version without touching ciphertext. An administrator endpoint can be added to iterate files and persist re-wrapped metadata; the service is already implemented in `services/encryption/index.js`.

## Future KMS integration

The `masterKeys()` function is the only place that resolves key material. Replacing it with a KMS `GenerateDataKey`/`Decrypt` call does not change the file format, chunk layout or metadata schema.
