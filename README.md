# Lockbyte

**Share Freely. Protect Relentlessly.**

Lockbyte is a self-hostable personal cloud drive with optional organization workspaces. Files are encrypted, validated and malware-scanned; a separate host monitor watches for suspicious process execution, and encrypted backups make recovery possible.

- **Full name:** Lockbyte – Secure File Sharing & Threat Detection Platform
- **Category:** Cybersecurity SaaS / Secure File Management
- **Technology:** MERN Stack (React, Node.js, Express, MongoDB), Redis and Socket.IO

Every displayed metric comes from MongoDB aggregation and every security alert is produced by a server-side detection rule.

> **Status:** 40 backend tests, 14 frontend tests, 12 process-monitor tests and 5 backup tests pass. Live ClamAV/EICAR, live API, streamed downloads and a live MongoDB backup/restore drill were verified. See [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for what remains. Canonical docs: [docs/README.md](docs/README.md). Project report: [Markdown](docs/PROJECT_REPORT.md) · [PDF](docs/PROJECT_REPORT.pdf).

## Features

- Personal accounts and optional organization workspaces with a switcher, memberships and single-use email-bound invitations
- Server-side RBAC with `OWNER/ADMIN/MEMBER/VIEWER` membership roles and tenant isolation
- Short-lived JWT access tokens, rotating hashed refresh tokens, HttpOnly/Secure/SameSite cookies, CSRF double-submit tokens
- TOTP MFA with QR setup, single-use recovery codes and reauthentication to disable
- Multi-file drag-and-drop upload with progress, folder support and filename/MIME/magic-byte validation
- Per-file AES-256-GCM encryption with unique DEK, 1 MiB authenticated chunks, wrapped keys and key versioning
- Expanded categorized allowlist (85 extensions), magic-byte/MIME validation and archive-bomb protections
- Disk-backed uploads, streaming AES-256-GCM, ClamAV queue/health/rescan with fail-closed quarantine states
- Python process-execution monitor (auditd/psutil) with local IPC and Security Center alerts
- Encrypted, verified backups with retention and safe restore drills
- Direct sharing (viewer/editor), revocation and token-gated expiring links with optional password and download limits
- Append-only audit log with filters and CSV export
- Rule-based detection engine generating real security events with configurable thresholds
- Socket.IO notifications scoped to authenticated user and organization rooms
- Admin dashboard with real aggregations: users, files, storage, links, alerts, malware results
- Recharts analytics; responsive light UI with loading, empty, error and confirmation states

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

| Overview | My Files |
| --- | --- |
| ![Lockbyte Overview dashboard showing security event totals, a 14-day events chart, alert severity distribution and recent incidents with dummy data](docs/screenshots/overview.png) | ![Lockbyte My Files page showing dummy folders and files with clean and quarantined scan states, sizes and upload dates](docs/screenshots/my-files.png) |

| Security Center | Admin dashboard |
| --- | --- |
| ![Lockbyte Security Center showing rule-generated alerts, scanner and monitor health, event charts and an incident table with dummy data](docs/screenshots/security-center.png) | ![Lockbyte Administration dashboard showing dummy organization totals, recent activity volume and risk indicators](docs/screenshots/admin-dashboard.png) |

## Testing

```bash
npm test              # backend + frontend
npm run test:server   # 40 backend tests (Supertest + in-memory MongoDB)
npm run test:client   # 14 frontend tests (Vitest + React Testing Library)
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

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

## Documentation index

See [docs/README.md](docs/README.md) for all 20 design and operations documents.
