# Security controls

**Status: Implemented controls listed below; independent penetration test not performed.**

## Implemented

- Password hashing (bcrypt 12), progressive lockout, MFA/TOTP and recovery codes, rotating refresh tokens with reuse detection, HttpOnly cookies, CSRF tokens, strict CORS allowlist, Helmet/CSP, no sensitive headers.
- Backend authorization on every route; workspace/membership checks; cross-workspace queries return 404.
- File validation: extension + category policy, declared MIME check, magic-byte detection, UTF-8 checks, archive metadata limits, path traversal/symlink/encryption rejection.
- Streaming AES-256-GCM with per-chunk tags and unique DEKs; key versioning and rotation.
- Quarantine-before-release malware pipeline; no CLEAN on scan error; admin-only rescan/quarantine operations.
- Deterministic detection rules for failed logins, MFA failures, excessive downloads, unauthorized access, mass deletes, privilege changes, malware, expired links and process execution.
- Append-only audit log model, in-app notifications, Security Center with real scanner/monitor/backup health.
- Backup encryption with a separately stored passphrase; path traversal checks on restore.

## Carried out

- 38 backend tests and 13 frontend tests pass, covering RBAC/IDOR, NoSQL injection, MFA, encryption tampering, upload validation, malware states, workspaces and invitations.
- Live ClamAV health, clean scan and EICAR detection verified.
- Process monitor unit tests and a harmless `test-rules` exercise pass.
- Backup encryption/verification/restore-to-temp tests pass.

## Not yet done

Independent penetration test, YARA, eBPF, object storage, remote backup targets, automatic response actions. Do not expose Lockbyte directly to the internet; use a VPN/reverse proxy.
