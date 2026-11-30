# Migration

**Status: safe, idempotent migration provided.**

`node scripts/migrate-workspaces.js` connects with `MONGODB_URI` and:

1. Marks pre-existing organizations with `type: organization` (without changing names, files or owners).
2. Creates an `OrganizationMembership` for each user who lacks one, using `OWNER` for the org owner and `ADMIN`/`MEMBER` from the legacy role.
3. Seeds missing detection rules for every organization.

It never deletes or rewrites user data and can be run repeatedly.

## New registrations

No migration is required for new accounts: personal registration creates a personal organization plus an `OWNER` membership; organization registration creates an organization workspace.

## Versioned changes in this upgrade

- `File.status` gained `PENDING`, `SCANNING`, `ERROR`, `SKIPPED_DEV`, `QUARANTINED`; existing `CLEAN`, `UPLOADING`, `REJECTED`, `FAILED` values remain valid.
- `File` gained `storageArea`, `category`, `riskLevel`, `previewPolicy`, `signatureVerified`, `activeContent`, `archive`, `lastScanAt`. Missing values default safely: legacy files are assumed to be in `storageArea: files`; they remain downloadable only while `status: CLEAN`.
- `MalwareScan` gained `scanType`, `engineVersion`, `signatureVersion`, `initiatedBy`.

Run a backup before any migration. See [BACKUPS.md](BACKUPS.md).
