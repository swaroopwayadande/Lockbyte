# Security controls

| Threat | Control |
|---|---|
| Broken access control / IDOR / BOLA | Org-scoped queries on every collection; `canAccessFile` on every file operation; 404 instead of 403 for cross-org resources |
| Broken authentication | bcrypt cost 12, progressive lockout, strict rate limits, short JWTs, rotating hashed refresh tokens, family-reuse revocation |
| Session hijacking | HttpOnly + Secure + SameSite=Strict cookies, no localStorage tokens, status checks on every request, session revocation on password change/suspension |
| CSRF | SameSite=Strict plus double-submit CSRF token on all mutations |
| NoSQL injection | Zod schemas with `.strict()`, explicit ObjectId validation, rejection of object values where strings are expected |
| Stored/reflected XSS | React auto-escaping, Helmet CSP (`default-src 'none'` on API responses), output sanitization of filenames |
| Path traversal | Randomized storage names validated by regex; resolved paths checked to remain inside the storage directory |
| Unrestricted upload | Extension allowlist, declared MIME check, magic-byte detection, text-content heuristics, size and count limits, no static serving |
| Privilege escalation | Server-side role checks; managers cannot create/assign privileged roles; self-role-change blocked |
| Sensitive data exposure | Password hash `select: false`; token hashes only; encrypted TOTP seeds; redacting structured logger; production errors generic |
| Security misconfiguration | Helmet, strict CORS allowlist, disabled `x-powered-by`, request size limits, production startup checks for secrets/Redis/ClamAV |
| Brute force | Login rate limit by IP+email, lockout, MFA rate limit, refresh rate limit, global limiter |
| Malware | ClamAV INSTREAM scanning, quarantine, fail-closed production, explicit dev bypass warning |
| File integrity | AES-256-GCM with per-chunk tags bound to file id and index; tampering fails decryption |
| Audit tampering | Append-only Mongoose hooks and no mutation routes |

## Operational cautions

- The in-process cache fallback is for local development only.
- The environment master key must be generated randomly and protected; a real KMS is recommended.
- HTTPS is required for `COOKIE_SECURE=true`.
- `npm audit --omit=dev` reports 0 vulnerabilities for both packages (after upgrading Zod 4, file-type 22 and React Router 7).
- With `REDIS_ENABLED=true`, rate-limit counters use a shared Redis store rather than process-local memory.
- `POST /api/admin/rotate-keys` re-wraps file DEKs under the current KEK without touching ciphertext.
