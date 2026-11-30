# Threat model (plain language)

**Status: Implemented model; residual risks listed.**

## Assets

Users' private files, organization files, encryption keys, session tokens, audit trail, host process integrity.

## Trust boundaries

1. Browser → API: untrusted input; CSRF + auth required.
2. Upload → storage: untrusted bytes; validated, encrypted, quarantined and scanned before release.
3. API → ClamAV: private local connection; scanner output trusted but health/versions recorded.
4. Python monitor → API: local Unix socket, no public listener, events redacted.
5. Backup destination → restore: encrypted and verified; path traversal blocked.

## Threats addressed

- Stolen file from disk: AES-256-GCM ciphertext only.
- Renamed malicious file: magic bytes must match extension and MIME.
- ZIP bomb: entry/expanded-size/ratio/depth limits before any extraction.
- Cross-tenant access: workspace-scoped queries and membership checks.
- Infected upload: quarantine, alerts, no download/share.
- Scanner outage: fail closed (`ERROR` never CLEAN).
- Suspicious process from upload dir: auditd/psutil monitor raises a security event.
- Backup theft: AES-256-GCM with a separate passphrase.

## Residual risks

- Zero-day malware has no signature; ClamAV is not a sandbox.
- psutil fallback can miss short-lived processes.
- Uploaded active content is stored/downloaded but never executed by Lockbyte; browser previews are sandboxed or disabled.
- Local filesystem storage and local-only backups limit disaster tolerance.
- No independent penetration test yet.
