# System architecture

```
Browser
  │  HTTPS + JSON, cookies, X-CSRF-Token
  ▼
Vite SPA (client/)
  │  Axios (withCredentials + refresh interceptor)
  ▼
Express API (server/app.js → routes/ → controllers/)
  ├── middleware/      auth, RBAC, CSRF, Zod validation, rate limits, errors
  ├── services/
  │     auth/          tokens, MFA, session cookies
  │     file/          validation
  │     encryption/    AES-256-GCM, key wrapping, chunk tags
  │     malware/       ClamAV INSTREAM client
  │     detection/     rule evaluation from MongoDB + counter cache
  │     audit/         append-only event writer
  │     notification/  DB records + Socket.IO fan-out
  │     crypto/        token hashing, app-secret encryption
  │     cache/         Redis with in-process dev fallback
  │     storage/       safe path resolution and file IO
  ├── models/          Mongoose schemas and indexes
  └── sockets/         authenticated socket rooms
        │
        ├── MongoDB ── all persistent data
        ├── Redis ──── counters and dedupe keys
        ├── ClamAV ─── scan results
        └── storage/ ── ciphertext only
```

## Request lifecycle

1. `helmet`, strict `cors`, JSON parser (1 MB limit), `cookie-parser`.
2. `issueCsrf` guarantees a CSRF cookie; `requireCsrf` checks the double-submit header on non-GET requests.
3. Global rate limiter, then route-specific limiter (login, refresh, MFA, link access).
4. `requireAuth` verifies the access JWT, loads the user and checks user + organization status.
5. Zod validators reject unknown keys and wrong types before any database query (NoSQL injection defence).
6. Controller performs organization-scoped queries and resource-level authorization.
7. Sensitive operations call `audit.log` and, where relevant, `detection.evaluate`.
8. Central error handler emits a safe message; 5xx details are never exposed in production.

## Isolation strategy

Every org-owned schema has `organizationId`. Controllers never query a resource by id alone — they combine `_id` with `req.organizationId`. Share links are the exception by design: they are looked up by a SHA-256 hash of a 32-byte random token, and still validate the resource's organization on download.
