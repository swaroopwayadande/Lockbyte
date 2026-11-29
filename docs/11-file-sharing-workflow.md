# File sharing workflow

## Direct sharing

- Owner (or admin) calls `POST /api/files/:id/permissions` with a user id from the same organization and `VIEWER`/`EDITOR`.
- The target must exist, belong to the same organization and be active. A notification is delivered to that user.
- Permissions can be changed or revoked; owner access cannot be revoked. Every change is audited and generates a notification.
- Downloads check ownership or an explicit permission on every request; the internal storage name is never exposed.

## Expiring links

- `POST /api/files/:id/links` creates a 32-byte base64url token. Only its SHA-256 hash is stored. The raw token is returned once.
- Options: expiry (1 hour–90 days), optional bcrypt-hashed password, maximum download count. Organization policy can disable links entirely.
- `GET /api/shares/t/:token` returns only file name, size, MIME and link state — no internal id or storage path. Repeated access to expired/exhausted links feeds `EXPIRED_LINK_ACCESS`.
- `POST /api/shares/t/:token/download` validates state and password, decrypts the file server-side, increments counters, appends a bounded access log and streams safe download headers.
- Links can be revoked by the creator or an admin; revocation is immediate.

## Security properties

Tokens are unguessable (256 bits of entropy), never used as database keys in raw form, and checked against the owning organization on download. No predictable public URL exists, and cross-organization access tests cover both direct shares and links.
