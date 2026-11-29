# Environment configuration

Copy `.env.example` to `.env`. Never commit `.env`.

## Required in production

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `production` enables strict startup checks |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | 32+ random bytes for signing access tokens |
| `FILE_ENCRYPTION_MASTER_KEY` | Base64 of 32+ random bytes (KEK) |
| `COOKIE_SECURE` | Must be `true` over HTTPS |
| `ALLOWED_ORIGINS` | Exact origins allowed by CORS |
| `REDIS_ENABLED` | Must be `true` in production |
| `MALWARE_SCANNING_ENABLED` | Must be `true` in production |

## Important optional values

- `JWT_ACCESS_TTL` (default `15m`), `JWT_REFRESH_TTL` (default `30d`).
- `FILE_ENCRYPTION_CURRENT_VERSION`, `FILE_ENCRYPTION_PREVIOUS_KEYS` for rotation.
- `STORAGE_ROOT`, `MAX_FILE_SIZE_MB`, `MAX_FILES_PER_UPLOAD`, `ALLOWED_FILE_EXTENSIONS`.
- `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`.
- `DETECT_*` thresholds and windows.
- `SOCKET_CORS_ORIGIN`, `VITE_API_URL`, `VITE_SOCKET_URL` for the client.

## Development fallbacks

- `REDIS_ENABLED=false`: in-process counter store with a loud warning; `/auth/me` and `/health` report `cacheFallback: true`.
- `MALWARE_SCANNING_ENABLED=false`: uploads recorded as `SKIPPED_DEV`, with a permanent UI warning. Production startup throws if this is disabled.
