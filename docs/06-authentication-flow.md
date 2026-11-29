# Authentication flow

## Registration

1. Zod validates name, email, password, confirmation and organization name.
2. Email uniqueness is checked; an organization slug is generated and deduplicated.
3. Both `Organization` and the first `User` are created atomically in logic (owner id pre-generated); the user is `ADMIN`.
4. Detection rules are seeded for the organization.
5. A 15-minute access JWT and a 30-day random refresh token are issued in cookies.

## Login

1. Rate limit keyed by IP + submitted email.
2. User lookup includes the password hash; missing users still perform an audit write without revealing existence.
3. `bcrypt.compare` verifies the password. Failures increment `failedLoginAttempts`; after five failures a progressive lockout (up to one hour) is applied and a `FAILED_LOGIN` rule is evaluated.
4. If MFA is enabled and no code is supplied, the API returns `202 { mfaRequired: true }`. The client resubmits credentials with `mfaCode` or `recoveryCode`.
5. On success: counters reset, device/IP observed for heuristic alerts, new session issued, `LOGIN_SUCCESS` audited.

## Cookies and tokens

| Cookie | Contents | Attributes |
|---|---|---|
| `lockbyte_session` | Access JWT (15 min) | HttpOnly, Secure in prod, SameSite=Strict, Path=/ |
| `lockbyte_refresh` | Random 32-byte token (30 days) | HttpOnly, Secure in prod, SameSite=Strict, Path=/api/auth |
| `lockbyte_csrf` | Random non-secret token | Not HttpOnly, SameSite=Strict, Path=/ |

Refresh tokens are stored only as SHA-256 hashes with a `familyId` and generation. Rotation issues a new token and revokes the old one. If a revoked token is replayed, the whole family is revoked and an `UNAUTHORIZED_ACCESS` event is created.

## Logout and invalidation

Logout revokes the current token family and clears cookies. Suspending a user or changing a password revokes all refresh tokens for that user. Access JWTs remain valid until their short expiry, so suspension is enforced again on every authenticated request by checking the user and organization status.
