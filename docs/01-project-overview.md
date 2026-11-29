# Project overview

**Lockbyte – Secure File Sharing & Threat Detection Platform** — *Share Freely. Protect Relentlessly.*

Lockbyte is a secure alternative to consumer file-sharing for small organizations. It combines a conventional SaaS file manager with a security monitoring layer whose data is produced by the application itself. It is a MERN-stack cybersecurity SaaS (React, Node.js, Express, MongoDB) with Redis and Socket.IO.

## Goals

1. Let an organization register, invite members and assign roles.
2. Let members upload, organize, share and download files with authenticated, per-resource authorization.
3. Protect file contents at rest with AES-256-GCM and unique keys.
4. Detect rule-based suspicious activity from authentication, file and account events.
5. Present both the file-management experience and the security telemetry in one consistent UI.

## Non-goals

- Lockbyte is not an ML/UEBA product. Alerts are deterministic thresholds documented in [13-threat-detection-logic.md](13-threat-detection-logic.md).
- The development mode is not a production deployment; see [20-known-limitations.md](20-known-limitations.md).

## Components

| Component | Technology | Responsibility |
|---|---|---|
| SPA | React, Vite, Tailwind, React Router | Rendering and user interaction only; no security decisions |
| API | Express, Mongoose | All authorization, validation, business logic and aggregation |
| Data | MongoDB | Persistent application data and audit/event records |
| Cache | Redis (dev fallback) | Rate/detection counters, dedupe markers |
| Scanner | ClamAV daemon | Malware detection before files become available |
| Real-time | Socket.IO | User-scoped notifications |
| Storage | Local filesystem | Encrypted ciphertext under randomized names |
