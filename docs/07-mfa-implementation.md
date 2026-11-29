# MFA implementation

- Library: `speakeasy` TOTP (SHA-1, 6 digits, 30-second step, ±1 window tolerance).
- Setup: `POST /api/auth/mfa/setup` generates a 32-byte base32 secret, encrypts it with a key derived from `JWT_ACCESS_SECRET` using AES-256-GCM, and returns a QR data URL plus the secret for manual entry.
- Completion: `POST /api/auth/mfa/verify-setup` verifies a current TOTP code, marks the configuration enabled, generates ten recovery codes, stores their bcrypt hashes and sets `user.mfaEnabled`.
- Recovery: each code is a single-use `AAAA-BBBB` value; verification removes the matching hash after a successful bcrypt comparison.
- Login: with MFA enabled, `/api/auth/login` requires `mfaCode` (or `recoveryCode`). Repeated failures feed the `MFA_FAILURE` detection rule.
- Disabling: requires the account password and removes the configuration. Regenerating recovery codes requires an authenticated session.
- The raw secret and recovery codes are returned only at setup/regeneration time; the database contains only the encrypted secret and bcrypt hashes.

Rate limits: 20 MFA attempts per 15 minutes per IP+user.
