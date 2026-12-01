# Testing

## Commands

```bash
npm test              # both suites
npm run test:server   # backend
npm run test:client   # frontend
```

Last verified run: **40 backend tests and 14 frontend tests passed**, plus the live ClamAV E2E check and zero production dependency vulnerabilities.

## Backend (Vitest + Supertest)

`server/tests/setup.js` boots an in-memory MongoDB (pinned to a published binary version), and `helpers.js` provides CSRF-aware Supertest agents and fixtures.

| File | Coverage |
|---|---|
| `auth.test.js` | registration, hashing, login, lockout, refresh rotation/reuse, MFA, CSRF, NoSQL injection |
| `files.test.js` | upload/encryption/download, GCM tamper detection, validation, RBAC/cross-org isolation, links, expiry, audit |
| `security.test.js` | RBAC, privilege escalation, IDOR, append-only audit, detection thresholds, suspension |
| `encryption.test.js` | unique keys/IVs, AAD chunk binding, log redaction, token hashing |
| `rotation.test.js` | re-wrapping a DEK under the current KEK without altering ciphertext |
| `cache.test.js` | shared rate-limit store increment/decrement/reset |

## Live verification

`npm --prefix server run test:live` starts an in-memory MongoDB and runs the real Express app with `MALWARE_SCANNING_ENABLED=true` against a live `clamd` on `127.0.0.1:3310`. It verified:

- a clean text upload was scanned `CLEAN`, encrypted, downloaded and decrypted;
- an EICAR test file was detected as `Eicar-Test-Signature`, rejected, and produced a CRITICAL `MALWARE_DETECTED` event;
- `MalwareScan` records and `/api/security/stats` reflected both results.

This test found and fixed a real bug in the malware-user-notification call.

## Frontend (Vitest + React Testing Library)

| File | Coverage |
|---|---|
| `login.test.jsx` | credential login, MFA step, backend error display |
| `files.test.jsx` | empty state, real API data, upload dialog, error state |
| `admin.test.jsx` | backend-derived metrics, error state |
| `security.test.jsx` | Security Center alerts, scanner health and review dialog |
| `format.test.js` | formatting utilities |

## Notes

Tests do not fake results: assertions call the real Express app and real encryption code. The regular unit suite uses development mode; the separate live script exercises ClamAV against a real daemon. See [20-known-limitations.md](20-known-limitations.md).
