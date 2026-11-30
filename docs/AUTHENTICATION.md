# Authentication

**Status: Implemented.**

- Registration supports **personal** and **organization** accounts. Passwords are hashed with bcrypt (cost 12) and never returned.
- Login uses email/password with progressive lockout, audit logging and detection events for failed logins, new devices and new IPs.
- MFA: TOTP via `speakeasy`, one-time recovery codes, setup/verify/disable endpoints.
- Sessions: short-lived JWT access token plus rotating refresh token in an HttpOnly cookie; reuse of a revoked token revokes the whole family.
- CSRF: double-submit token endpoint (`GET /api/auth/csrf`) required on mutating requests from browsers.
- Invitation acceptance: `POST /api/auth/invitations/:token/accept`. If no account exists, a personal account is created first; if one exists, its password must be provided. Invitations are single-use, expiring, email-bound and rate/attempt limited.
- Workspace switching: `POST /api/auth/workspace` validates membership and issues a new session.

Not supported: SMTP email verification, passwordless login, external identity providers, account recovery by email.
