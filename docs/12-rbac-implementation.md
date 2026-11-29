# RBAC implementation

| Capability | ADMIN | MANAGER | EMPLOYEE |
|---|---|---|---|
| Manage users, roles, suspension | Yes | Create employees only | No |
| Access admin dashboard, audit log, security rules | Yes | No | No |
| Upload, rename, star, delete own files | Yes | Yes | Yes (delete own) |
| Share files, create expiring links | Yes | Yes | No by default |
| View files shared with them | Yes | Yes | Yes |
| Organization settings | Yes | No | No |

## Enforcement

- `requireRole(...roles)` rejects with 403 before the controller runs. Managers are explicitly blocked from creating/assigning `ADMIN` or `MANAGER` roles.
- `canAccessFile(file, user, access)` checks organization equality, deleted state, ownership or embedded permission, and the `VIEWER < EDITOR` rank.
- User lookups for role/status changes combine `_id` with `req.organizationId`, so a valid id from another organization returns 404 (IDOR/BOLA defence).
- Users cannot change their own role or suspend themselves.
- UI role checks only hide controls; the API is authoritative.
- Privilege changes create a `PRIVILEGE_CHANGE` security event and an audit record.
