# API documentation

Base URL: `http://localhost:5000/api`. All state-changing requests require `X-CSRF-Token` matching the `lockbyte_csrf` cookie. Authenticated requests send the session cookie (or `Authorization: Bearer <accessToken>` for API clients/tests).

## Authentication

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/auth/csrf` | public | Obtain CSRF cookie/token |
| POST | `/auth/register` | public | Create organization + admin |
| POST | `/auth/login` | public | Credentials; returns `202 mfaRequired` if MFA on |
| POST | `/auth/refresh` | cookie | Rotate refresh token |
| POST | `/auth/logout` | auth | Revoke token family |
| GET | `/auth/me` | auth | Current user, organization, runtime security flags |
| POST | `/auth/change-password` | auth | Change password, revoke sessions |
| POST | `/auth/mfa/setup` | auth | Begin TOTP setup |
| POST | `/auth/mfa/verify-setup` | auth | Confirm code, receive recovery codes |
| POST | `/auth/mfa/recovery-codes` | auth | Regenerate recovery codes |
| POST | `/auth/mfa/disable` | auth | Disable with password |

## Users and organization

| Method | Path | Access |
|---|---|---|
| GET | `/users` | auth (search, role, status, pagination) |
| POST | `/users` | ADMIN/MANAGER |
| PATCH | `/users/:userId` | ADMIN/MANAGER (role/status/name) |
| GET | `/users/:userId/activity` | ADMIN/MANAGER |
| GET | `/users/:userId/stats` | ADMIN/MANAGER |
| GET | `/organizations` | auth |
| PATCH | `/organizations` | ADMIN |

## Files and folders

| Method | Path | Notes |
|---|---|---|
| GET | `/files` | `scope=all|owned|shared`, search, folder, pagination |
| POST | `/files/upload` | multipart `files[]`, optional `folderId` |
| GET | `/files/:id` | file details, permissions, links |
| PATCH | `/files/:id` | rename, move, star |
| DELETE | `/files/:id` | soft delete + revoke links |
| GET | `/files/:id/download` | decrypted attachment |
| GET | `/files/:id/preview` | inline, sandboxed CSP |
| POST | `/files/:id/permissions` | grant VIEWER/EDITOR |
| PATCH | `/files/:id/permissions/:userId` | change access |
| DELETE | `/files/:id/permissions/:userId` | revoke |
| POST | `/files/:id/links` | create expiring link |
| GET/POST/DELETE | `/folders` | list, create, delete |

## Sharing, security, audit, notifications, admin

| Method | Path | Access |
|---|---|---|
| GET | `/shares/t/:token` | public token |
| POST | `/shares/t/:token/download` | public token + optional password |
| GET | `/shares/links` | auth |
| DELETE | `/shares/links/:linkId` | auth (creator/admin) |
| GET | `/security/stats` | ADMIN |
| GET/GET/PATCH | `/security/events`, `/security/events/:id` | ADMIN |
| POST | `/security/events/:id/acknowledge` | ADMIN |
| GET/PATCH | `/security/rules`, `/security/rules/:id` | ADMIN |
| GET/GET | `/audit`, `/audit/export` | ADMIN |
| GET/PATCH/PATCH/DELETE | `/notifications...` | auth |
| GET | `/admin/overview`, `/admin/files`, `/admin/links`, `/admin/scans` | ADMIN |
| POST | `/admin/links/:linkId/revoke` | ADMIN |
| POST | `/admin/rotate-keys` | ADMIN — re-wrap all file DEKs under the current key version |
| GET | `/health` | public diagnostic |

Responses use `{ success: true, data: ... }` or `{ success: false, error: "...", details?: [...] }`.
