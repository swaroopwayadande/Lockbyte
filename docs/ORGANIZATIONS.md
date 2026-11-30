# Organizations and personal workspaces

**Status: Implemented.**

## Personal accounts

Registering without an organization name creates a private workspace named `<Name>'s Personal` with `type: personal`. Files, folders, links and security events are scoped to that workspace. A personal account can join organizations through invitations without losing its private files.

## Organizations

Registering with an organization name creates `type: organization`, makes the registrant the owner (`ADMIN` user role, `OWNER` membership) and seeds detection rules. Organization settings control external links, employee sharing and storage quota.

## Invitations

Admin-only endpoints:

- `GET /api/organizations/members`
- `GET /api/organizations/invitations`
- `POST /api/organizations/invitations` with `{ email, role: ADMIN|MEMBER|VIEWER, expiresInHours? }` — returns a one-time token.
- `POST /api/organizations/invitations/:id/revoke`

Only a hash of the token is stored. Tokens are bound to one email and organization, expire (default 7 days), are single-use, and lock after five failed attempts. The UI shows the token once and provides an invite acceptance page at `/invite/:token`.

## Workspace switcher

The top bar lists personal + joined workspaces. Switching validates membership server-side, updates the active workspace and issues a fresh session. No file data crosses workspaces.
