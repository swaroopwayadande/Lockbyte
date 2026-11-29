# Lockbyte

**Share Freely. Protect Relentlessly.**

Lockbyte is a secure file-sharing and threat-detection platform designed to help organizations protect sensitive documents through encrypted storage, access management, secure sharing, malware scanning and security monitoring.

- **Full name:** Lockbyte – Secure File Sharing & Threat Detection Platform
- **Category:** Cybersecurity SaaS / Secure File Management
- **Technology:** MERN Stack (React, Node.js, Express, MongoDB), Redis and Socket.IO

Every displayed metric comes from MongoDB aggregation and every security alert is produced by a server-side detection rule.

> **Status:** Core platform implemented and verified. 29 backend tests and 13 frontend tests pass, plus a live end-to-end test against a real ClamAV daemon. Production dependency audits report 0 vulnerabilities. See [docs/20-known-limitations.md](docs/20-known-limitations.md) for the remaining operational requirements.

## Features

- Organization registration, three roles (`ADMIN`, `MANAGER`, `EMPLOYEE`) and server-side RBAC
- Short-lived JWT access tokens, rotating hashed refresh tokens, HttpOnly/Secure/SameSite cookies, CSRF double-submit tokens
- TOTP MFA with QR setup, single-use recovery codes and reauthentication to disable
- Multi-file drag-and-drop upload with progress, folder support and filename/MIME/magic-byte validation
- Per-file AES-256-GCM encryption with unique DEK, 1 MiB authenticated chunks, wrapped keys and key versioning
- ClamAV INSTREAM scanning with quarantine and fail-closed production behaviour
- Direct sharing (viewer/editor), revocation and token-gated expiring links with optional password and download limits
- Append-only audit log with filters and CSV export
- Rule-based detection engine generating real security events with configurable thresholds
- Socket.IO notifications scoped to authenticated user and organization rooms
- Admin dashboard with real aggregations: users, files, storage, links, alerts, malware results
- Recharts analytics; responsive dark SaaS UI with loading, empty, error and confirmation states

## Architecture

```
client/ (React + Vite + Tailwind)  ──HTTPS/JSON──▶  server/ (Express)
                                                      ├── MongoDB (Mongoose)
                                                      ├── Redis (rate/detection counters)
                                                      ├── ClamAV (malware scanning)
                                                      └── Socket.IO (real-time alerts)
storage/
├── quarantine/   encrypted, awaiting scan result
└── files/        encrypted, permanent storage
```

See [docs/02-system-architecture.md](docs/02-system-architecture.md) for the full design.

## Quick start

```bash
git clone <your-repo> lockbyte && cd lockbyte
npm run setup                      # installs root, server and client dependencies
cp .env.example .env               # then edit the secrets in .env
```

Generate the required secrets:

```bash
openssl rand -base64 48   # FILE_ENCRYPTION_MASTER_KEY
openssl rand -hex 32      # JWT_ACCESS_SECRET
```

Start MongoDB (and optionally Redis and ClamAV), then:

```bash
npm run dev        # API on :5000, SPA on :5173
```

Open <http://localhost:5173>, register the first account (it becomes `ADMIN`), and upload a file.

Without MongoDB the app will not start. Without Redis or ClamAV the backend uses clearly-labelled development fallbacks; production refuses to start with those fallbacks.

Full instructions: [docs/17-installation.md](docs/17-installation.md) and [docs/18-environment-configuration.md](docs/18-environment-configuration.md).

## Screenshots

> Placeholder: add captures of the Overview, My Files, Security Center and Admin dashboard here.

## Testing

```bash
npm test              # backend + frontend
npm run test:server   # 29 backend tests (Supertest + in-memory MongoDB)
npm run test:client   # 13 frontend tests (Vitest + React Testing Library)
npm --prefix server run test:live   # live ClamAV E2E (requires clamd on :3310)
```

See [docs/19-testing.md](docs/19-testing.md). The backend tests cover registration, login lockout, MFA, refresh rotation/reuse detection, CSRF, NoSQL injection, RBAC, cross-organization IDOR, encryption/decryption and tamper detection, key rotation, the shared rate-limit store, file sharing, link expiry/limits, audit logging and detection thresholds. The live E2E verifies a real ClamAV scan rejects the EICAR test file while a clean file is encrypted, downloaded and decrypted.

## Security notes

- Passwords hashed with bcrypt (cost 12); MFA seeds encrypted at rest; recovery codes stored as bcrypt hashes.
- Access tokens last 15 minutes; refresh tokens are random, SHA-256 hashed in MongoDB, rotated on every use, and whole families are revoked on replay.
- All queries are scoped to the authenticated organization. Resource-level authorization is enforced server-side on every file operation.
- Uploaded content is validated by extension, declared MIME and detected magic bytes; stored under randomized names; never served from a public directory.
- Audit records are append-only at the Mongoose layer; there are no update/delete routes.

Details: [docs/16-security-controls.md](docs/16-security-controls.md).

## Documentation index

See [docs/README.md](docs/README.md) for all 20 design and operations documents.
