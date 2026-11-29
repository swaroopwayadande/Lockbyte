# Database schema

All organization-owned collections include `organizationId`. Timestamps are Mongoose-managed. Important indexes are listed per model.

| Model | Key fields | Indexes / constraints |
|---|---|---|
| `Organization` | `name`, unique `slug`, `ownerId`, `status`, `plan`, `settings` | unique slug |
| `User` | `name`, unique lowercase `email`, `passwordHash` (select: false), `organizationId`, `role`, `status`, `mfaEnabled`, `mfaConfigId`, lockout counters, `lastLoginAt` | unique email; org+role; org+status |
| `MFAConfiguration` | `userId` unique, `encryptedSecret`, `recoveryCodeHashes`, `enabled`, `verifiedAt` | org+user |
| `RefreshToken` | `userId`, `tokenHash` unique, `familyId`, `generation`, `expiresAt`, `revokedAt`, reason | TTL on `expiresAt`; org/user/family |
| `UserDevice` | `userId`, `deviceId`, `ip`, `userAgent`, first/last seen | unique user+device |
| `Folder` | `organizationId`, `ownerId`, `parentId`, `name`, `deletedAt` | org+owner+parent |
| `File` | org/owner/folder, `originalName`, `storageName` unique, `size`, `mimeType`, `extension`, `sha256`, `status`, `encryption` subdoc, `permissions[]`, `downloadCount`, `deletedAt` | org+owner; org+folder; permission user; org+createdAt |
| `ShareLink` | org, `fileId`, `createdBy`, `tokenHash` unique, `passwordHash`, `expiresAt`, `maxDownloads`, counts, `revokedAt`, bounded `accessLog[]` | org+creator; file |
| `AuditLog` | org, `userId`, `action`, `resourceType`, `resourceId`, `result`, `ip`, `userAgent`, `metadata`, `happenedAt` | org+time; org+action+time; org+user+time; append-only hooks |
| `SecurityEvent` | org, `type`, `severity`, `title`, `description`, `userId`, `ip`, `metadata`, `status`, `resolutionNotes` | org+time; org+severity+status |
| `Notification` | org, `userId`, `type`, `title`, `message`, `data`, `read` | user+read+time |
| `DetectionRule` | org, `type`, `enabled`, `threshold`, `windowMs`, `severity` | unique org+type |
| `MalwareScan` | org, `fileId`, `status`, `signatureName`, `detail`, durations, timestamps | org+status; file |

## Relationships

`Organization 1—N User`, `User 1—N File/Folder/RefreshToken/UserDevice/Notification/MFAConfiguration`, `File 1—N ShareLink/MalwareScan`, `File N—M User` through embedded `permissions`, `Organization 1—N AuditLog/SecurityEvent/DetectionRule`.

## Notes

- `File.encryption` stores the wrapped DEK, base IV, per-chunk GCM tags, key version and chunk size — never the raw DEK.
- `ShareLink.tokenHash` is a SHA-256 digest; raw tokens exist only in the creation response.
- No raw password, TOTP secret, session token or file content is ever persisted in a readable field.
