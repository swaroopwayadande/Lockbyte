# Authorization

**Status: Implemented.**

Authorization is enforced on the backend for every operation. Frontend role checks only hide controls.

## Contexts

1. **Personal workspace** — private organization owned by one user; no other member can see its files.
2. **Organization Owner/Admin** — `User.role = ADMIN`, membership role `OWNER`/`ADMIN`; can manage members, invitations, security center and all files.
3. **Organization Member/Viewer** — `EMPLOYEE`/`VIEWER`; sees own uploads and explicitly shared files. Viewer is read-only.

## Enforcement points

- `requireAuth` resolves the user, active organization and a valid active membership. Legacy users are auto-healed into a membership on first request.
- `requireRole` / `requireMinRole` guard admin routes.
- `canAccessFile` requires same workspace plus ownership or an explicit permission.
- Quarantine, backup and rescan endpoints are admin-only; downloads/shares require `status === CLEAN` and `storageArea === 'files'`.
- Detection counters, audit logs and notifications are scoped by `organizationId`.

Known gap: some member-management endpoints still use the legacy `EMPLOYEE/MANAGER/ADMIN` role names; invitation roles map onto them (`MEMBER → EMPLOYEE`, `VIEWER → VIEWER`).
