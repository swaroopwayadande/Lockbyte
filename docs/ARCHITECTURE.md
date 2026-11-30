# Architecture

**Status: Implemented (evolving).**

## Components

- **React client** (`client/`) — Vite + Tailwind, light theme, route-level code splitting. Talks to the API over REST with CSRF tokens and cookies, plus Socket.IO for live notifications.
- **Express API** (`server/`) — CommonJS Node.js service. Handles auth, workspaces, files, folders, shares, audit, detection, notifications and admin operations.
- **MongoDB** — Users, organizations, memberships, invitations, files, folders, links, scans, security events, audit logs, process events.
- **Redis** (optional) — shared rate-limit/detection counters. Without it, an in-process fallback is used (single instance only).
- **ClamAV (`clamd`)** — Signature scanner reached over a private TCP connection using `zINSTREAM`. Config in `deploy/clamav/clamd.conf`.
- **Python process monitor** (`security/process_monitor/`) — separate defensive service; Linux auditd EXECVE collector with psutil fallback; local Unix socket IPC.
- **Backup engine** (`scripts/backup/`) — encrypted, verified backups of MongoDB and encrypted file storage.
- **Storage** — encrypted permanent files in `storage/files`, encrypted/quarantined uploads in `storage/quarantine`, disposable plaintext uploads in `storage/temp`.

## Upload path

1. Multer writes the upload to `storage/temp` on disk (never fully buffered in RAM).
2. `services/file/validation.js` checks filename, extension/category policy, declared MIME, magic bytes (`file-type`), UTF-8 for text, and archive metadata.
3. `services/encryption/index.js` streams AES-256-GCM encryption into `storage/quarantine` with a unique DEK per file and per-1 MiB auth tags.
4. `services/malware/queue.js` runs a bounded-concurrency scan of the plaintext temp file through ClamAV.
5. Only a `CLEAN` verdict moves the encrypted bytes to `storage/files` and marks the `File` record `CLEAN`. `INFECTED`, `ERROR`, `SKIPPED_DEV` and `SCANNING` files are never downloadable or shareable.
6. Temp plaintext is deleted in all paths.

Scheduled and manual rescans decrypt to a temp path, rescan, and either release or quarantine the file.

## Workspace model

Every user owns a personal organization (private workspace) and may join other organizations through single-use invitations. `User.organizationId` is the *active* workspace; a membership record authorizes each workspace. The backend resolves authorization from memberships and the active workspace, never from frontend state.
