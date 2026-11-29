# Audit logging

`services/audit.log(req, payload)` appends an `AuditLog` record with organization, user, action, resource type/id, result, IP, user agent, timestamp and sanitized metadata. Passwords, tokens, secrets, recovery codes and file contents are stripped by key name and value length limits.

## Recorded actions

Registration, login success/failure, logout, MFA setup/enable/disable/recovery regeneration, password change, refresh-token reuse, user create/role change/suspend/reactivate, organization settings, folder create/delete, file upload/reject/update/download/view/delete/share/permission change/revoke, share link create/revoke/download, detection rule changes, security event updates.

## Integrity and access

- Mongoose `pre` hooks reject updates and deletes on `AuditLog`, and saving an existing document throws. There are no update/delete endpoints.
- Only `ADMIN` can read logs or export CSV (`GET /api/audit/export`, capped at 5,000 rows per export).
- Filters: date range, user, action, result and severity metadata. Lists are paginated.

## Relationship to SecurityEvent

`AuditLog` is the forensic "what happened" record. `SecurityEvent` is a derived alert produced by detection rules from those actions. Both are stored separately so alert lifecycle changes never modify the audit trail.
