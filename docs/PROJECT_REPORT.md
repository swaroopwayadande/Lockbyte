<div class="title-page">

# LOCKBYTE

### Secure File Sharing & Threat Detection Platform

**Share Freely. Protect Relentlessly.**

A Project Report

Submitted by

**Swaroop Wayadande**

December 2026

Technology stack: React · Node.js · Express · MongoDB · Redis · ClamAV · Socket.IO · Python

Repository: `github.com/swaroopwayadande/Lockbyte`

</div>

<div class="page-break"></div>

## Abstract

Lockbyte is a self-hostable secure file-sharing and threat-detection platform designed for small organizations and homelabs. It combines the everyday experience of a personal cloud drive with controls that are usually spread across several separate products: per-file encryption at rest, malware scanning before a file is released, role-based access control, expiring and password-protected share links, an append-only audit trail, rule-based security alerts, a host process monitor, and encrypted backups.

The system is implemented as a MERN application. A React single-page application talks to an Express REST API; MongoDB stores users, workspaces, files, shares, scans, audit records and security events; Redis is used as an optional shared counter store; ClamAV scans uploads; Socket.IO delivers real-time notifications; and a separate Python service watches process execution through auditd or a psutil fallback.

The most important design decision is that the server never trusts the browser for authorization and never releases an uploaded file until it has been validated, encrypted and scanned. Files are streamed to temporary storage, validated by extension, category, declared MIME type, magic bytes and archive metadata, encrypted with AES-256-GCM using a unique data encryption key per file, written to a quarantine area, scanned by ClamAV, and only then moved to permanent storage. A failed or unavailable scan never produces a clean file. The same philosophy applies to sharing: tokens are stored as hashes, links expire, optional passwords are hashed, and download limits are enforced server-side.

The implementation is supported by 71 automated tests across four suites: 40 backend tests, 14 frontend tests, 12 process-monitor tests and 5 backup-engine tests. A ClamAV live check verified a clean file and correctly quarantined the EICAR test signature. The production frontend build succeeds and the production dependency audit reports zero vulnerabilities. During report preparation the complete user interface was exercised in a browser; two runtime defects were found and fixed, and regression tests were added. The project is therefore complete as a self-hosted version 1, with the remaining production-scale limitations documented openly rather than hidden.

<div class="page-break"></div>

## Table of Contents

1. [Introduction](#1-introduction)
2. [Existing Systems and Proposed Approach](#2-existing-systems-and-proposed-approach)
3. [System Analysis](#3-system-analysis)
4. [System Design](#4-system-design)
5. [Implementation](#5-implementation)
6. [Testing and Verification](#6-testing-and-verification)
7. [Deployment and Operation](#7-deployment-and-operation)
8. [Results and Discussion](#8-results-and-discussion)
9. [Conclusion](#9-conclusion)
10. [References](#10-references)
11. [Appendix A: REST API Summary](#appendix-a-rest-api-summary)
12. [Appendix B: Configuration Reference](#appendix-b-configuration-reference)

<div class="page-break"></div>

# 1. Introduction

## 1.1 Background and Motivation

Small organizations increasingly depend on file sharing for contracts, designs, reports, backups and client documents. Consumer services make this convenient, but they often provide limited visibility into who accessed a file, weak separation between personal and organizational data, and little protection against malicious uploads. A small team that wants encryption at rest, auditability, malware scanning and self-hosting usually has to assemble several unrelated tools.

Lockbyte was built around a simple idea: file sharing and security telemetry should be part of the same product. Every file operation already produces useful security data. Instead of treating that data as an afterthought, Lockbyte records it, evaluates it against deterministic rules, and presents the result in the same interface that people use to manage their files.

The project is also a practical study of secure backend design. It demonstrates how authentication, authorization, encryption, upload validation, malware scanning, audit logging, backups and a separate host-monitoring service can be composed into a coherent application without pretending that any single control is sufficient on its own.

## 1.2 Problem Statement

The problem addressed by Lockbyte can be stated as follows:

> Small teams need a file-sharing platform that they can host themselves, that protects stored files with strong encryption, that blocks malicious uploads before release, that enforces access control on the server, and that gives administrators real evidence of suspicious activity — without requiring a large security operations team.

Conventional drive products optimise for convenience. Security products optimise for monitoring. Lockbyte attempts to provide a defensible middle ground: a usable file manager whose default path is the secure path.

## 1.3 Objectives

The project pursued the following objectives:

1. Provide personal and organization workspaces with server-side membership and role checks.
2. Allow users to upload, organize, search, download and share files.
3. Encrypt every stored file with AES-256-GCM and a unique key per file.
4. Validate file type and content before accepting an upload.
5. Scan uploads with ClamAV and quarantine anything that is not explicitly clean.
6. Support direct file permissions and token-gated, expiring share links.
7. Record security-relevant activity in an append-only audit log.
8. Generate security events from configurable detection rules.
9. Monitor process execution on the host with a separate defensive service.
10. Provide encrypted, verifiable backups and a documented restore procedure.
11. Present real data in an administrative dashboard rather than placeholder metrics.
12. Document known limitations honestly and provide repeatable tests.

## 1.4 Scope

**In scope:** authentication and MFA, workspace management, invitations, RBAC, file upload and folder organization, encryption at rest, malware scanning, file sharing, expiring links, audit logging, security alerts, a security dashboard, process monitoring, backups, Docker deployment and automated tests.

**Out of scope for this version:** email delivery, external identity providers, object storage, multi-node file storage, Kubernetes, an HSM or cloud KMS, eBPF collection, automatic response actions, and Office document rendering. These are listed in the project's known-limitations document and are not presented as finished features.

## 1.5 Report Organisation

Section 2 compares Lockbyte with existing approaches. Section 3 states functional and non-functional requirements. Section 4 describes the architecture and data design. Section 5 explains the implementation. Section 6 presents test results and verification. Section 7 describes deployment. Section 8 discusses results, limitations and future work. Section 9 concludes. The appendices summarise the API and configuration.

<div class="page-break"></div>

# 2. Existing Systems and Proposed Approach

## 2.1 Existing Categories

**Consumer cloud drives** such as Google Drive, Dropbox and OneDrive provide excellent synchronisation and collaboration. However, they are hosted services; the organisation does not control the storage layer, cannot inspect the full security pipeline, and may face data-residency or compliance constraints.

**Self-hosted collaboration suites** such as Nextcloud provide file storage, sharing, calendars and many plugins. They are powerful but large. Security features such as malware scanning, detailed audit trails and host monitoring are typically separate applications or add-ons, and the operational surface is considerable.

**Enterprise file-sharing products** provide granular policy and auditing, but they are usually commercial, cloud-first and priced for larger organisations.

**Security monitoring tools** such as SIEM platforms provide excellent visibility but do not solve file sharing. Integrating a drive with a SIEM is possible but requires additional engineering and operational maturity.

## 2.2 Lockbyte's Position

Lockbyte is deliberately narrower than a general collaboration suite. It focuses on the file-sharing workflow and embeds the security controls directly in that workflow. The result is a system that is small enough to understand, self-host and audit, while still demonstrating end-to-end security behaviour.

| Capability | Consumer drive | Nextcloud | Lockbyte |
|---|---|---|---|
| Self-hosted | No | Yes | Yes |
| Per-file encryption at rest | Provider-managed | Optional / module | Built in, AES-256-GCM, unique DEK |
| Malware scan before release | Provider-managed | Plugin | Built in, quarantine-first |
| Server-side RBAC and tenant isolation | Provider-managed | Yes | Yes, memberships and resource checks |
| Expiring, password-protected links | Limited | Yes | Yes, hashed tokens and download limits |
| Append-only audit log | Limited | Plugin | Built in at the model layer |
| Rule-based security alerts | No | No | Built in |
| Host process monitor | No | No | Separate Python service |
| Encrypted backups | Provider-managed | External tooling | Built in, verified restore |
| Operational complexity | Low | Medium–high | Medium |

## 2.3 Design Principles

The implementation follows five principles:

1. **Server-side authority.** The browser is never the source of an authorization decision.
2. **Fail closed.** A file that has not passed validation and scanning is not downloadable or shareable.
3. **Least data exposure.** Passwords, refresh tokens, share tokens and MFA seeds are never stored in plaintext.
4. **Append-only evidence.** Security-relevant events are recorded and cannot be edited through the application.
5. **Honest scope.** Features that are not implemented are documented as limitations, not simulated.

<div class="page-break"></div>

# 3. System Analysis

## 3.1 Functional Requirements

| ID | Requirement |
|---|---|
| FR-01 | A visitor can register a personal or organization account. The first account becomes the workspace administrator. |
| FR-02 | A user can log in, refresh a session, log out, change a password and enable TOTP MFA with recovery codes. |
| FR-03 | An administrator can invite members by email, assign a role, revoke an invitation and suspend or reactivate accounts. |
| FR-04 | A user can upload one or more files with progress reporting; uploads are validated and scanned before release. |
| FR-05 | A user can create folders and organize owned files. |
| FR-06 | A user can search, star, preview, download and delete files according to permission. |
| FR-07 | A file owner can grant viewer or editor access to another member of the same workspace. |
| FR-08 | A file owner can create an expiring share link with an optional password and download limit, and revoke it later. |
| FR-09 | An unauthenticated visitor with a valid token can view link metadata and download the file if the link is active and the password, expiry and limit checks pass. |
| FR-10 | The system records audit records for authentication, file, share, administrative and security actions. |
| FR-11 | The system evaluates detection rules and creates security events for repeated failed logins, MFA failures, excessive downloads, unauthorized access, mass deletes, privilege changes, malware and expired-link access. |
| FR-12 | An administrator can view aggregated metrics, scanner health, process-monitor health, backup status, quarantined files, scans and audit activity. |
| FR-13 | A user can receive in-app notifications and mark them read. |
| FR-14 | An administrator can rotate file encryption keys without rewriting ciphertext. |
| FR-15 | The system can create, verify and restore encrypted backups of MongoDB and file storage. |

## 3.2 Non-Functional Requirements

| Category | Requirement |
|---|---|
| Security | Passwords hashed with bcrypt; MFA seeds encrypted; tokens hashed; CSRF protection; strict CORS; Helmet headers; server-side authorization on every route. |
| Confidentiality | Files encrypted at rest with AES-256-GCM and unique per-file keys. |
| Integrity | Per-chunk GCM authentication tags, SHA-256 file digests and tamper detection on download. |
| Availability | Health endpoint, scanner health, process-monitor health and backup status are visible in the UI. |
| Performance | Streamed uploads and downloads; 1 MiB authenticated chunks; bounded scan concurrency; indexed MongoDB queries. |
| Usability | Responsive light interface with loading, empty, error and confirmation states. |
| Maintainability | Modular services, central configuration, validation schemas, automated tests and documentation. |
| Portability | Node.js 20+, Docker Compose deployment, local filesystem storage. |
| Auditability | Append-only audit records with filters and CSV export. |
| Recoverability | Encrypted backups with verification and documented restore drill. |

## 3.3 Hardware and Software Requirements

**Development machine**

| Item | Minimum | Recommended |
|---|---|---|
| CPU | 2 cores | 4 cores |
| RAM | 4 GB | 8 GB |
| Disk | 5 GB free | 20 GB free |
| OS | Linux, macOS or Windows with WSL | Linux |
| Runtime | Node.js 20+, Python 3.10+ | Node.js 22+, Python 3.12+ |
| Database | MongoDB 7 | MongoDB 7 |
| Scanner | ClamAV 1.x (optional in development) | ClamAV 1.4+ with current signatures |

**Deployment**

A single Linux VM with Docker Compose is sufficient for a homelab. The reference stack contains MongoDB, Redis, ClamAV, the API, the static client and the process monitor. A reverse proxy or VPN should terminate TLS; the API should not be exposed directly to the internet.

## 3.4 Feasibility

**Technical feasibility.** All components are mature open-source technologies. The MERN stack provides a familiar development model, MongoDB suits document-oriented metadata, and ClamAV exposes a simple streaming protocol.

**Economic feasibility.** The software stack is open source and can run on modest hardware. The main cost is storage and the operational effort of maintaining backups and scanner signatures.

**Operational feasibility.** Docker Compose packages the services into a repeatable stack. Health endpoints and the Security Center make failures visible. The documented limitations make the operational boundary clear.

**Schedule feasibility.** The project was delivered incrementally: core authentication and file handling first, then encryption and scanning, then workspaces, detection, process monitoring, backups and documentation.

<div class="page-break"></div>

# 4. System Design

## 4.1 High-Level Architecture

Lockbyte is a three-tier application with two supporting services. The client is a React SPA. The API is an Express application. MongoDB is the system of record. Redis is an optional shared counter store. ClamAV is reached over a private TCP connection. Encrypted files live on the local filesystem. A Python process monitor and a Node.js backup engine operate alongside the API.

![Figure 1: High-level system architecture](report-assets/architecture.png)

The client performs rendering and user interaction only. It does not decide whether a user may download a file, revoke a link or view an event. Those decisions are made by the API from the authenticated session, the active workspace and the resource record.

## 4.2 Component Responsibilities

| Component | Technology | Responsibility |
|---|---|---|
| Client SPA | React 18, Vite 5, Tailwind 3, React Router 7 | Screens, forms, charts, upload progress and real-time notifications |
| API | Node.js, Express 4, Mongoose 8 | Authentication, authorization, validation, business logic, aggregation and audit |
| Database | MongoDB 7 | Users, workspaces, memberships, files, folders, links, scans, events, audit logs |
| Cache | Redis 7 (optional) | Shared rate-limit and detection counters; in-process fallback in development |
| Scanner | ClamAV 1.4 | Signature-based malware detection over `zINSTREAM` |
| Storage | Local filesystem | Temporary uploads, encrypted quarantine and encrypted permanent files |
| Real-time | Socket.IO 4 | User- and organization-scoped notifications |
| Process monitor | Python 3, auditd/psutil | Records in-scope process execution and exposes JSONL/Unix-socket queries |
| Backup engine | Node.js | Streams encrypted archives of MongoDB and file storage, verifies and restores them |

## 4.3 Upload, Encryption and Scanning Pipeline

The upload pipeline is the most security-sensitive path in the system. The ordering is intentional: validation happens before encryption, scanning happens before release, and the plaintext temporary file is deleted in every outcome.

![Figure 2: Upload, encryption and malware-scanning workflow](report-assets/upload-flow.png)

The steps are:

1. Multer writes the incoming upload to `storage/temp`, so the file is never buffered whole in memory.
2. The validator checks the filename, extension, enabled category, declared MIME type, detected magic bytes, UTF-8 content where applicable, and archive metadata (entry count, expanded size, compression ratio and nesting depth).
3. A unique 256-bit data encryption key (DEK) is generated. The plaintext is streamed through AES-256-GCM in 1 MiB chunks, each with its own IV and authentication tag bound to the file identifier and chunk index.
4. The DEK is wrapped with the environment key-encryption key (KEK) and stored in the file metadata, together with the key version, IV, tags and chunk size.
5. Ciphertext is written to `storage/quarantine`; the file is marked `SCANNING`.
6. ClamAV scans the plaintext temporary file.
7. On `CLEAN`, the ciphertext is moved to `storage/files`, the file status becomes `CLEAN`, and the audit record is written.
8. On `INFECTED`, the file remains quarantined, the status becomes `QUARANTINED`, a security event is created, the uploader is notified, and the audit record is a failure.
9. On `ERROR` or an unavailable scanner, the file remains quarantined and cannot be downloaded or shared. Development mode uses the explicit `SKIPPED_DEV` state, which is also non-downloadable.
10. Temporary plaintext is deleted in all paths.

This design means that a compromised or misconfigured scanner cannot silently produce a clean file. The absence of a positive `CLEAN` verdict is a denial, not an approval.

## 4.4 Authentication and Session Design

Lockbyte uses short-lived JWT access tokens and long-lived, rotating refresh tokens. Access tokens are signed with `JWT_ACCESS_SECRET` and expire after 15 minutes by default. Refresh tokens are random values; only their SHA-256 hashes are stored in MongoDB. Every refresh rotates the token. If an already-used refresh token is presented again, the entire token family is revoked, which limits the usefulness of a stolen refresh token.

![Figure 3: Authentication and session workflow](report-assets/auth-flow.png)

Session cookies are `HttpOnly`, `SameSite=Strict` by default and `Secure` in production. CSRF protection uses a double-submit token: a readable CSRF cookie and an `X-CSRF-Token` header must match. The API also applies a strict CORS allowlist and rate limiting.

MFA is implemented with TOTP. The shared secret is encrypted at rest, recovery codes are stored as bcrypt hashes and are single-use, and disabling MFA requires reauthentication. Account lockout is progressive: repeated failures increase the delay up to a maximum, and the event is recorded in the audit log and evaluated by the detection engine.

## 4.5 Workspaces, Membership and RBAC

Every user owns a personal workspace and may belong to additional organizations. The `User.organizationId` field is the *active* workspace, while an `OrganizationMembership` record authorizes access to each workspace. The API resolves the active workspace from the authenticated user and verifies membership on every request. It never trusts a workspace identifier supplied by the client.

Membership roles are `OWNER`, `ADMIN`, `MEMBER` and `VIEWER`. The legacy user role field (`ADMIN`, `MANAGER`, `EMPLOYEE`, `VIEWER`) is retained for compatibility with administrative endpoints. Resource-level checks are separate: a member may see the workspace, but may only download a file if they own it, have been granted viewer/editor access, or hold an administrative role permitted by the operation. Cross-workspace resource identifiers return 404 rather than leaking existence.

## 4.6 Threat Detection Design

Detection is deterministic and explainable. Each rule has a type, a threshold, a time window, a severity and an enabled flag. Counters are stored in Redis when enabled, or in an in-process store for single-instance development. When the threshold is reached, the API creates a `SecurityEvent` and emits a notification to the relevant user and organization rooms.

![Figure 4: Rule-based threat detection workflow](report-assets/detection-flow.png)

The rule types are: failed login, new-device login, new-IP login, MFA failure, excessive download, unauthorized access, mass delete, privilege change, malware detected and expired-link access. Thresholds are configurable through environment variables and can be changed in the Security Center. This is deliberately not a machine-learning or UEBA system; the documentation states that clearly.

## 4.7 Database Design

MongoDB stores sixteen collections. The central relationships are shown below.

![Figure 5: Entity-relationship overview of the main collections](report-assets/er-diagram.png)

| Collection | Purpose | Notable fields |
|---|---|---|
| `users` | Accounts | email, passwordHash, role, status, active organization, MFA state, lockout state |
| `organizations` | Personal and team workspaces | name, slug, type, owner, plan, sharing and storage settings |
| `organizationmemberships` | Workspace authorization | organizationId, userId, role, status |
| `organizationinvitations` | Single-use invitations | email, role, tokenHash, expiry, accepted/revoked state |
| `folders` | User folders | organizationId, ownerId, parentId, name, soft delete |
| `files` | File metadata and encryption envelope | original name, storage name, SHA-256, status, encryption metadata, permissions |
| `shares` (`ShareLink`) | Public token links | tokenHash, passwordHash, expiry, max downloads, access log |
| `malwarescans` | Scan records | fileId, status, engine, signature, duration |
| `securityevents` | Detection alerts | type, severity, status, description, metadata, resolution |
| `detectionrules` | Configurable thresholds | type, threshold, windowMs, severity, enabled |
| `auditlogs` | Append-only activity | action, resource, result, IP, user agent, timestamp |
| `processexecutionevents` | Host process telemetry | eventId, exe, argv, ancestry, severity, rule |
| `notifications` | In-app notifications | user, type, title, message, read state |
| `mfaconfigurations` | MFA secrets and recovery hashes | encrypted secret, hashed recovery codes, enabled state |
| `refreshtokens` | Refresh-token families | token hash, family, generation, expiry, revocation |
| `userdevices` | Known devices | device id, IP, user agent, first/last seen |

MongoDB indexes support the common access paths: tenant-scoped file lists, folder contents, permission lookups, status filters, security-event timelines, audit filters and TTL expiry for refresh tokens.

## 4.8 API Design

The API exposes 74 REST endpoints under `/api`. It uses JSON request and response bodies, HTTP status codes, cookie-based authentication, CSRF headers for state-changing browser requests, and pagination for list endpoints. Responses follow a consistent envelope:

```json
{
  "success": true,
  "data": { }
}
```

Errors return `{ "success": false, "error": "message" }` with an appropriate status code. Validation uses Zod schemas; identifiers are checked before database access; list endpoints cap page size; and audit export is bounded. Appendix A lists the endpoint groups.

## 4.9 User Interface Design

The React client uses a light, calm visual language with a persistent sidebar, a top bar with search and notifications, and content cards. Routes are lazy-loaded to keep the initial bundle smaller. Each data-driven screen has loading, empty and error states. The main screens are:

- **Overview** — security metrics, charts, recent incidents and workspace summary.
- **My Files** — upload, folders, search, star, preview, download, share and delete.
- **Shared With Me** — files granted by other members.
- **Shared Links** — create, inspect and revoke expiring links.
- **Team Members** — members, invitations and roles.
- **Security Center** — alerts, severity distribution, scanner/monitor/backup health and rule configuration.
- **Activity Logs** — filterable audit trail with CSV export.
- **Administration** — organization-wide metrics, files and scans.
- **Settings** — profile, password, MFA and session controls.
- **Public share page** — link metadata, password prompt and download.

<div class="page-break"></div>

# 5. Implementation

## 5.1 Technology Stack

| Layer | Technology | Version / notes |
|---|---|---|
| Client | React | 18.3 |
| Build tool | Vite | 5.4 |
| Styling | Tailwind CSS | 3.4 |
| Routing | React Router | 7.18 |
| Charts | Recharts | 2.15 |
| HTTP client | Axios | 1.7 |
| Real-time client | Socket.IO client | 4.8 |
| API | Node.js / Express | Node 20+, Express 4.21 |
| Database | MongoDB / Mongoose | MongoDB 7, Mongoose 8.9 |
| Validation | Zod | 4.6 |
| Authentication | jsonwebtoken, bcryptjs, speakeasy | JWT, bcrypt cost 12, TOTP |
| Uploads | Multer | disk-backed, size and count limits |
| File typing | file-type | magic-byte detection |
| Cache | Redis | optional; in-process fallback |
| Scanner | ClamAV | `zINSTREAM` over TCP |
| Process monitor | Python + psutil/auditd | standalone service |
| Testing | Vitest, Supertest, Testing Library, unittest, node:test | 71 automated tests |
| Deployment | Docker, Docker Compose, Nginx | single-VM homelab stack |

## 5.2 Backend Structure

The server is organised by responsibility:

```text
server/
  app.js                 Express application and middleware
  server.js              HTTP server, database connection, schedulers
  config/                environment, logger, file-type registry
  models/                16 Mongoose models
  routes/                REST route definitions
  controllers/           request handling and business logic
  services/
    auth/                tokens, sessions, MFA
    crypto/              random tokens and hashing
    encryption/          AES-256-GCM streaming and key wrapping
    file/                validation and archive inspection
    malware/             ClamAV client, queue, rescan, optional YARA
    detection/           rules, counters, security events
    storage/             path resolution and quarantine-to-files moves
    audit/               append-only audit service
    backup/              scheduler and CLI integration
    monitor/             Unix-socket client for the Python monitor
    notification/        in-app notifications and Socket.IO
  middleware/            auth, CSRF, RBAC, rate limiting, errors
  validators/            Zod request schemas
  sockets/               Socket.IO rooms and events
  tests/                 backend test suites and live E2E
```

## 5.3 Authentication Implementation

Registration creates the organization, the first user and an `OWNER` membership in one flow. The first user receives the `ADMIN` role. Login performs a bcrypt comparison, checks lockout state, optionally verifies MFA, resets failure counters on success, and issues the access/refresh cookie pair. Failed logins update the lockout delay and feed the detection engine.

Access tokens contain the user id, active organization id, role and token type. The server verifies signature, issuer, audience and expiry on every request. Refresh tokens are random 32-byte values; the database stores only their SHA-256 hash. Rotation increments the generation and records the replacement hash. Reuse of an old token revokes the family and produces a failure audit record.

## 5.4 File Validation and Encryption

The file-type registry defines seven categories and 85 extensions by default. Each entry declares the accepted magic MIME types, whether the format is text, whether inline preview is allowed, and whether it is active or high-risk content. High-risk formats are disabled unless `HIGH_RISK_FILES_ENABLED=true`.

Validation rejects mismatches between the filename extension, declared MIME type and detected content. Text formats must be valid UTF-8. Archives are inspected for entry count, expanded size, compression ratio and nesting depth; encrypted or password-protected archives are rejected because their contents cannot be inspected. SVG is treated as active content and is download-only.

Encryption uses a unique DEK per file. The DEK is wrapped by the current KEK from the environment. The ciphertext is written in 1 MiB chunks; each chunk has its own IV and GCM tag, and the additional authenticated data includes the file identifier and chunk index. This prevents chunk swapping and truncation. Downloads decrypt to a temporary path, verify every tag, and remove the plaintext afterwards. Key rotation re-wraps the DEK under the new key version; the ciphertext is not rewritten.

## 5.5 Malware Scanning

The ClamAV client sends the `zINSTREAM` command and streams the file in chunks. The scanner queue limits concurrency and queue length, so a burst of uploads cannot exhaust the daemon. Timeouts and connection errors are treated as scan errors, not clean results. A rescan scheduler can decrypt a quarantined or previously scanned file to a temporary path, scan it again, and release or quarantine it.

The state machine is explicit: `PENDING`, `SCANNING`, `CLEAN`, `INFECTED`, `ERROR`, `QUARANTINED` and `SKIPPED_DEV`. Only `CLEAN` files in the `files` storage area can be downloaded, previewed or shared. The UI warns when scanning is disabled in development.

## 5.6 Sharing and Permissions

Direct sharing grants a user `VIEWER` or `EDITOR` access to a file. The grant is stored on the file record and checked on every download, preview, update and share operation. Editors may update or delete the file; viewers may only read it.

Public links are token-gated. A 32-byte random token is returned once to the creator; only its SHA-256 hash is stored. A link has an expiry, an optional bcrypt-hashed password, an optional download limit and an access log. The public download flow checks revocation, expiry, password, download count and file status before decrypting. Each outcome is recorded in the access log.

## 5.7 Detection Engine and Security Center

Detection is invoked by authentication, file, account and process events. A Redis-backed counter increments per rule subject and window; without Redis, an in-process store is used. When the threshold is reached, the service creates a `SecurityEvent`, emits a Socket.IO notification and writes an audit record. Administrators can filter events by type, severity and status, review details, add investigation notes and change status.

The Security Center also displays real scanner health, process-monitor health and backup status. These cards call the corresponding backend endpoints; there is no mock data.

## 5.8 Process Monitor

The process monitor is a standalone Python 3 service. It prefers auditd, reading `EXECVE` and `SYSCALL` records, and falls back to psutil polling when auditd is unavailable. It filters events by configured paths, services and accounts, applies YAML rules, redacts sensitive arguments, deduplicates events and writes JSONL with size rotation. It exposes a Unix domain socket with mode `0600` for `health`, `status`, `events` and `alerts` commands. The web API polls alerts and imports them into the Security Center as process-execution events.

The monitor is defensive: it does not execute uploaded files, kill processes or delete data. The psutil fallback can miss short-lived processes, and the health endpoint names the active collector so operators are not misled.

## 5.9 Audit Logging and Notifications

Audit records capture the organization, user, action, resource, result, IP, user agent, metadata and timestamp. The Mongoose model blocks updates and deletes, making the log append-only at the application layer. The UI provides filters and CSV export, capped per request to avoid unbounded memory use.

Notifications are stored in MongoDB and delivered in real time through Socket.IO rooms scoped to the user and organization. They cover malware detections, security events and other account activity.

## 5.10 Administrative Dashboard

The admin overview uses MongoDB aggregations and counts: total users, active clean files, storage bytes, active links, open alerts, malware detections and file status distribution. Recent audit activity is shown as a chart and a table. The admin file and scan views support status filters, rescan actions and quarantine deletion. The numbers displayed in the UI come from the database; they are not hard-coded.

## 5.11 Backup Engine

The backup engine streams encrypted archives with AES-256-GCM and a key derived from a separately supplied passphrase using scrypt. It supports full backups of MongoDB collections and encrypted file storage, writes a manifest, verifies archive integrity, applies retention, and restores to a separate target after path-safety checks. The backup passphrase is intentionally not stored with the backup. A backup is only considered useful after a restore drill.

## 5.12 Frontend Implementation

The client is a Vite-built React application with route-level code splitting. Authentication state is held in a context; the API client attaches CSRF headers, refreshes expired access tokens once and dispatches a session-expired event when refresh fails. The UI uses a shared component library for buttons, badges, fields, modals, tables, pagination and feedback states. Charts use Recharts and are based on real aggregation data.

## 5.13 Security Controls Summary

| Control | Implementation |
|---|---|
| Password storage | bcrypt, cost 12 |
| MFA | TOTP, encrypted secret, bcrypt-hashed single-use recovery codes |
| Session security | 15-minute JWT, 30-day rotating refresh token, hashed tokens, family revocation |
| Cookies | HttpOnly, SameSite=Strict, Secure in production |
| CSRF | Double-submit cookie and header |
| CORS | Strict allowlist; wildcards rejected |
| Headers | Helmet with restrictive CSP and no framing |
| Authorization | Server-side membership and resource checks on every route |
| Tenant isolation | Organization-scoped queries; cross-tenant IDs return 404 |
| File encryption | AES-256-GCM, unique DEK, wrapped by KEK, 1 MiB authenticated chunks |
| Key rotation | Re-wrap DEKs under a new key version |
| Upload validation | Extension, category, MIME, magic bytes, UTF-8, archive limits |
| Malware | ClamAV quarantine-first; no clean result on error |
| Share links | Hashed tokens, bcrypt passwords, expiry, download limits, access log |
| Audit | Append-only model, no update/delete routes |
| Rate limiting | Redis-backed when enabled; per-process fallback otherwise |
| Backups | AES-256-GCM, scrypt passphrase derivation, verification and safe restore |

<div class="page-break"></div>

# 6. Testing and Verification

## 6.1 Strategy

Testing was layered:

1. **Unit tests** for encryption, token handling, validation, detection rules and backup primitives.
2. **Integration tests** using Supertest against the Express application with an in-memory MongoDB.
3. **Frontend tests** using Vitest and React Testing Library with mocked services.
4. **Service tests** for the Python process monitor and the Node.js backup engine.
5. **Live verification** against a real ClamAV daemon and a real HTTP server.
6. **Manual UI verification** in a browser across every route.

## 6.2 Automated Test Results

The following results were produced by running the suites in this repository.

| Suite | Files | Tests | Result |
|---|---|---|---|
| Backend (Vitest + Supertest + in-memory MongoDB) | 9 | 40 | Passed |
| Frontend (Vitest + React Testing Library) | 5 | 14 | Passed |
| Process monitor (Python unittest) | 1 | 12 | Passed |
| Backup engine (node:test) | 1 | 5 | Passed |
| **Total** | **16** | **71** | **All passed** |

The backend suite covers registration, login lockout, MFA, refresh rotation and reuse detection, CSRF, NoSQL injection, RBAC, cross-organization IDOR, encryption and tamper detection, key rotation, the shared rate-limit store, file sharing, link expiry and limits, audit logging, upload categories and malware states, and workspace invitations.

The frontend suite covers formatting, login, file listing and upload dialog, admin aggregation rendering and Security Center rendering. The Security Center test was added after a manual check found that the page crashed because a component was missing from an import list. The admin test was corrected to use the array shape actually returned by the API, which exposed a second rendering bug.

The process-monitor suite covers auditd parsing, redaction, YAML rules, scope filtering, deduplication, health reporting and JSONL rotation. The backup suite covers encrypted round trips, wrong-passphrase failure, tamper detection, concurrent-job locking, unsafe archive paths, and a full backup → verify → restore cycle.

## 6.3 Live Verification

A live ClamAV daemon was started for report preparation. The Security Center reported ClamAV 1.4.6 with signature set 28198. A clean PDF and text file were scanned and released as `CLEAN`. A file containing the EICAR antivirus test string was uploaded; ClamAV detected it, the file remained in quarantine with status `QUARANTINED`, and the detection engine created a `CRITICAL` security event titled "Malware detected in upload". The API blocked download and sharing of the quarantined file.

The project test log also records a live EICAR scan, a live clean scan, a live API upload/download flow with streamed decryption and zero temporary-file leftovers, and a live MongoDB backup → verify → restore drill to a separate database. These checks are not part of the default fast test suite because they require external services.

## 6.4 Manual UI Verification

Every application route was loaded in a headless browser with a seeded workspace containing two users, six clean files, one quarantined EICAR file, a protected share link, a pending invitation and generated security events. The routes tested were: Overview, My Files, Shared With Me, Shared Links, Team Members, Security Center, Activity Logs, Notifications, Settings, Admin Overview, Admin Files and the public share page.

The first pass found two defects:

- **Security Center crash.** `Input` was used in the review dialog but was not imported from the shared field components. Because the dialog children were constructed on every render, the page failed with an invalid element type.
- **Admin Overview crash.** The page assumed `filesByStatus` was an object, while the API returns an array of `{ _id, count }` documents. React attempted to render an object as a child.

Both defects were fixed, regression tests were added or corrected, and a second browser pass loaded all routes with zero uncaught exceptions. This exercise is a useful reminder that a green unit-test suite is not the same as a complete user-interface check.

## 6.5 Build and Dependency Verification

`npm --prefix client run build` completed successfully and produced route-level chunks. `npm --prefix server audit --omit=dev` and `npm --prefix client audit --omit=dev` reported zero vulnerabilities at the time of verification. The backend test suite completed in approximately 14 seconds; the frontend suite in approximately 2 seconds; the monitor and backup suites in under a second each.

## 6.6 Limitations of Testing

The default suite uses an in-memory MongoDB and development fallbacks; it does not replace a production load test. ClamAV is signature-based and cannot guarantee that a file is free of zero-day malware. The absence of an independent penetration test is a documented limitation. The process monitor's psutil fallback is best-effort and can miss short-lived processes. No real malware was executed; the EICAR test string is a harmless industry-standard scanner test.

<div class="page-break"></div>

# 7. Deployment and Operation

## 7.1 Local Development

```bash
npm run setup
cp .env.example .env
# set JWT_ACCESS_SECRET and FILE_ENCRYPTION_MASTER_KEY
npm run dev
```

The API listens on port 5000 and the Vite client on port 5173. MongoDB must be available. Redis and ClamAV are optional in development, but the backend labels the fallbacks clearly and refuses to start with them in production.

## 7.2 Docker Compose Deployment

The repository includes a Compose stack with MongoDB, Redis, ClamAV, the API, the client and the process monitor. Internal services are attached to a private network; only the client is published (port 8080) for a reverse proxy or VPN. Persistent volumes hold MongoDB data, Redis data, ClamAV signatures, encrypted storage, backups and monitor IPC.

```bash
cp .env.example .env
# generate secrets and review the values
docker compose up -d --build
docker compose ps
```

A reverse proxy (Caddy, Nginx or Traefik) should terminate TLS. The API should not be exposed directly to the public internet. The process monitor should run with narrowly scoped auditd permissions on the host when host-level process visibility is required.

## 7.3 Configuration

The most important variables are:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `REDIS_URL`, `REDIS_ENABLED` | Shared counter store |
| `JWT_ACCESS_SECRET` | Access-token signing key |
| `FILE_ENCRYPTION_MASTER_KEY` | KEK for file DEKs; base64 of 32+ random bytes |
| `FILE_ENCRYPTION_CURRENT_VERSION` | Active key version |
| `FILE_ENCRYPTION_PREVIOUS_KEYS` | JSON map of old KEKs for decryption |
| `STORAGE_ROOT` | Encrypted storage root |
| `MAX_FILE_SIZE_MB`, `MAX_FILES_PER_UPLOAD` | Upload limits |
| `MALWARE_SCANNING_ENABLED` | Must be true in production |
| `CLAMAV_HOST`, `CLAMAV_PORT` | Scanner address |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Cookie policy |
| `ALLOWED_ORIGINS` | Strict CORS allowlist |
| `BACKUP_*`, `LOCKBYTE_BACKUP_PASSPHRASE` | Backup destination and passphrase |
| `PROCESS_MONITOR_SOCKET` | Unix socket for the Python monitor |

Production startup rejects missing secrets and development fallbacks. Secrets must be backed up separately from the encrypted data; losing the KEK makes files unrecoverable.

## 7.4 Backup and Restore

The backup engine creates an encrypted archive, writes a manifest and verifies the result. A restore drill should be performed regularly:

1. Create a backup and verify it.
2. Restore to a separate target and database.
3. Start the application against the restored data in an isolated environment.
4. Confirm that a known file decrypts and downloads correctly.
5. Record the drill result.

A backup that has never been restored is only a hope, not a recovery plan.

## 7.5 Operational Checklist

- Use TLS through a reverse proxy or VPN.
- Set `COOKIE_SECURE=true` and a strong `JWT_ACCESS_SECRET`.
- Keep `FILE_ENCRYPTION_MASTER_KEY` and the backup passphrase outside the backup.
- Enable Redis for multi-instance or shared rate limiting.
- Keep ClamAV signatures current and monitor scanner health.
- Run the process monitor with auditd where possible.
- Review Security Center alerts and resolve or investigate them.
- Test restores, not just backups.
- Do not expose the API directly to the internet.

<div class="page-break"></div>

# 8. Results and Discussion

## 8.1 Objectives Achieved

| Objective | Status | Evidence |
|---|---|---|
| Personal and organization workspaces | Achieved | Workspace tests, invitations, membership model |
| Server-side RBAC and tenant isolation | Achieved | RBAC/IDOR tests and resource checks |
| Encrypted storage | Achieved | AES-256-GCM tests and tamper detection |
| Upload validation | Achieved | Category, MIME, magic-byte and archive tests |
| Malware quarantine | Achieved | Live ClamAV/EICAR check and scanner tests |
| Direct sharing and expiring links | Achieved | Link expiry, password and download-limit tests |
| Append-only audit | Achieved | Model-level immutability and audit tests |
| Rule-based detection | Achieved | Detection threshold tests and live alerts |
| Process monitor | Achieved (best-effort fallback) | 12 monitor tests; auditd/psutil support |
| Encrypted backups | Achieved (local targets) | 5 backup tests and restore drill |
| Admin dashboard with real data | Achieved | Aggregation-backed UI and browser verification |
| Honest documentation | Achieved | Known limitations and operational guides |

## 8.2 Screenshots

The following screenshots were captured from the running application during report preparation.

![Figure 6: Login screen](report-assets/screenshot-login.png)

![Figure 7: Security overview with real aggregated metrics](report-assets/screenshot-overview.png)

![Figure 8: File management with clean and quarantined files](report-assets/screenshot-files.png)

![Figure 9: Security Center with alerts and health checks](report-assets/screenshot-security.png)

![Figure 10: Administration dashboard](report-assets/screenshot-admin.png)

![Figure 11: Public password-protected share page](report-assets/screenshot-share.png)

## 8.3 Known Limitations

The project documents its boundaries in `docs/KNOWN_LIMITATIONS.md` and `docs/20-known-limitations.md`. The main limitations are:

- The process monitor prefers auditd but may use a psutil fallback that can miss short-lived processes; eBPF is not implemented.
- YARA is an optional adapter and is not installed in the reference environment.
- Backups use a native encrypted archive format with local destinations; remote object storage and restic/Borg adapters are not implemented.
- Key management uses an environment-provided KEK; there is no HSM, KMS or automated escrow.
- Email/SMTP notifications, passwordless authentication and external identity providers are not implemented.
- File versions, resumable uploads and Office document rendering are not implemented.
- Storage is local; object storage and multi-node shared filesystems are not supported.
- Detection is deterministic, not behavioural or machine-learning based.
- There is no independent penetration test.
- Rate limiting without Redis is process-local and unsuitable for multi-instance deployment.

These limitations do not invalidate the implementation, but they define the conditions under which it should be used. Lockbyte is appropriate for a homelab or a small self-hosted team behind a VPN; it is not presented as a replacement for a fully managed enterprise DLP platform.

## 8.4 Future Scope

1. Add a remote backup target and restic/Borg adapters.
2. Add a proper KMS/HSM integration for the KEK.
3. Add eBPF collection to the process monitor.
4. Add email and push notifications.
5. Add file versioning and resumable uploads.
6. Add object-storage and multi-node support.
7. Add event correlation and a tamper-evident audit chain.
8. Add automated response actions behind explicit administrative approval.
9. Add an independent penetration test and load test.
10. Add richer preview and collaboration features.

<div class="page-break"></div>

# 9. Conclusion

Lockbyte demonstrates that a small team can build a file-sharing platform in which security is part of the product rather than a bolt-on. The application combines workspace-aware authorization, per-file authenticated encryption, quarantine-first malware scanning, hashed and expiring share links, an append-only audit trail, deterministic threat detection, a separate host process monitor and encrypted backups.

The implementation is complete as a self-hosted version 1. All 71 automated tests pass, the production frontend build succeeds, the production dependency audit is clean, and the main workflows were exercised in a real browser with a real ClamAV daemon. The two runtime defects found during that browser pass were fixed and covered by regression tests.

The remaining gaps are explicit: email delivery, object storage, multi-node scaling, HSM/KMS integration, eBPF collection and an independent penetration test. For a homelab or small self-hosted team, Lockbyte provides a coherent, auditable and defensible file-sharing workflow. Its most important contribution is not a single feature but the discipline of making the secure path the default path — and documenting exactly where that path ends.

<div class="page-break"></div>

# 10. References

1. OWASP Foundation. *OWASP Application Security Verification Standard (ASVS)*.
2. OWASP Foundation. *OWASP Top 10*.
3. NIST. *Special Publication 800-63B: Digital Identity Guidelines — Authentication and Lifecycle Management*.
4. NIST. *Special Publication 800-38D: Recommendation for Block Cipher Modes of Operation — Galois/Counter Mode (GCM) and GMAC*.
5. M. Jones, J. Bradley, N. Sakimura. *RFC 7519: JSON Web Token (JWT)*.
6. D. M'Raihi et al. *RFC 6238: TOTP — Time-Based One-Time Password Algorithm*.
7. MongoDB Inc. *MongoDB Manual: Security, Indexes and Aggregation*.
8. OpenJS Foundation. *Express.js Documentation*.
9. Cisco Talos. *ClamAV Documentation: clamd and INSTREAM*.
10. Meta Open Source. *React Documentation*.
11. Vite. *Vite Documentation*.
12. Redis Ltd. *Redis Documentation*.
13. Node.js Foundation. *Node.js Documentation: Crypto, Streams and File System*.
14. Lockbyte repository. *Project documentation: architecture, security controls, testing, deployment and known limitations*.

<div class="page-break"></div>

# Appendix A: REST API Summary

The API exposes 74 endpoints under `/api`. The table groups them by router.

| Group | Endpoints |
|---|---|
| Health | `GET /health` |
| Auth | `GET /auth/csrf`; `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/workspace`, `/auth/invitations/:token/accept`, `/auth/change-password`; `GET /auth/me`; MFA setup, verify, recovery codes and disable |
| Users | `GET /users`; `POST /users`; `PATCH /users/:userId`; `GET /users/:userId/activity`, `/users/:userId/stats` |
| Files | `GET /files`; `POST /files/upload`; `GET /files/:fileId`, `/files/:fileId/download`, `/files/:fileId/preview`; `PATCH` and `DELETE /files/:fileId`; permission grant, update and revoke; `POST /files/:fileId/links` |
| Folders | `GET /folders`; `POST /folders`; `DELETE /folders/:folderId` |
| Shares | `GET /shares/t/:token`; `POST /shares/t/:token/download`; `GET /shares/links`; `DELETE /shares/links/:linkId` |
| Organizations | `GET` and `PATCH /organizations`; `GET /organizations/members`; list, create and revoke invitations |
| Audit | `GET /audit`; `GET /audit/export` |
| Security | `GET /security/stats`, `/security/events`, `/security/events/:eventId`, `/security/rules`, `/security/monitor/health`, `/security/monitor/events`, `/security/monitor/alerts`, `/security/process-events`; `PATCH /security/events/:eventId`, `/security/rules/:ruleId`; `POST /security/events/:eventId/acknowledge` |
| Notifications | `GET /notifications`; `PATCH /notifications/:notificationId/read`, `/notifications/read-all`; `DELETE /notifications/:notificationId` |
| Admin | `GET /admin/overview`, `/admin/files`, `/admin/links`, `/admin/scans`, `/admin/scanner`, `/admin/quarantine`, `/admin/backups/status`, `/admin/backups`; `POST /admin/links/:linkId/revoke`, `/admin/scans/rescan`, `/admin/files/:fileId/rescan`, `/admin/rotate-keys`, `/admin/backups`; `DELETE /admin/quarantine/:fileId` |

All state-changing browser requests require a matching CSRF token. All routes except registration, login, refresh, CSRF bootstrap, invitation acceptance and public share access require an authenticated session. Administrative routes require the `ADMIN` role in addition to workspace membership.

<div class="page-break"></div>

# Appendix B: Configuration Reference

The following variables are the minimum needed for a production deployment. The full list is in `.env.example` and `docs/ENVIRONMENT.md`.

```dotenv
NODE_ENV=production
PORT=5000
CLIENT_ORIGIN=https://lockbyte.example.com
ALLOWED_ORIGINS=https://lockbyte.example.com
MONGODB_URI=mongodb://mongodb:27017/lockbyte
REDIS_ENABLED=true
REDIS_URL=redis://redis:6379
JWT_ACCESS_SECRET=<at least 32 random bytes>
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
COOKIE_SECURE=true
COOKIE_SAMESITE=strict
FILE_ENCRYPTION_MASTER_KEY=<base64 of 32+ random bytes>
FILE_ENCRYPTION_CURRENT_VERSION=v1
STORAGE_ROOT=/data/storage
MAX_FILE_SIZE_MB=100
MALWARE_SCANNING_ENABLED=true
CLAMAV_HOST=clamav
CLAMAV_PORT=3310
BACKUP_ENABLED=true
BACKUP_DESTINATION=/data/backups
LOCKBYTE_BACKUP_PASSPHRASE=<separate secret>
PROCESS_MONITOR_ENABLED=true
PROCESS_MONITOR_SOCKET=/run/lockbyte/monitor.sock
```

Generate the two critical secrets with:

```bash
openssl rand -hex 32      # JWT_ACCESS_SECRET
openssl rand -base64 48   # FILE_ENCRYPTION_MASTER_KEY
```

Store the encryption key and backup passphrase separately from the data they protect. Without them, encrypted files and backups cannot be recovered.

<div class="end-note">

**Lockbyte — Share Freely. Protect Relentlessly.**

Report prepared December 2026. Test counts reflect the repository state at the time of writing: 40 backend, 14 frontend, 12 process-monitor and 5 backup tests.

</div>
