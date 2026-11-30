# Database

**Status: Implemented.**

MongoDB holds metadata only. File bytes are encrypted on disk; the KEK is never stored in the database.

## Collections

| Model | Purpose |
|---|---|
| `User` | Account, active workspace (`organizationId`), role, MFA, lockout state |
| `Organization` | Workspace (`type: personal|organization`), owner, settings, plan |
| `OrganizationMembership` | Unique `(userId, organizationId)`, role `OWNER/ADMIN/MEMBER/VIEWER` |
| `OrganizationInvitation` | Email-bound token hash, role, expiry, attempts, revocation |
| `File` | Metadata, status, category, risk/preview policy, encryption metadata, scan link |
| `Folder`, `ShareLink` | Folders and password/expiry/download-limited links |
| `MalwareScan` | Status, engine/signature versions, signature name, duration, scan type |
| `ProcessExecutionEvent` | Events imported from the Python monitor (deduplicated by `eventId`) |
| `SecurityEvent`, `DetectionRule`, `AuditLog`, `Notification` | Detection, append-only audit, in-app alerts |
| `MFAConfiguration`, `RefreshToken`, `UserDevice` | MFA secrets, refresh-token families, device trust |

## Important indexes

- `User`: unique email, `(organizationId, role)`, `(email, organizationId)`.
- `OrganizationMembership`: unique `(userId, organizationId)`.
- `File`: `(organizationId, ownerId, deletedAt)`, `(organizationId, status, lastScanAt)`, permission user index.
- `MalwareScan`: `(organizationId, status, createdAt)`, `fileId`.
- `ProcessExecutionEvent`: unique `eventId`, `(organizationId, timestamp)`.

## Migrations

`node scripts/migrate-workspaces.js` is idempotent: it marks existing organizations, creates missing membership records, and seeds detection rules. It never deletes data. See [MIGRATION.md](MIGRATION.md).
