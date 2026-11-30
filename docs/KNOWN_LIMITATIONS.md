# Known limitations

**Status: honest list.** Items are labelled so nothing is presented as finished when it is not.

## Implemented but partial

- **Process monitor** prefers auditd but this host used the psutil fallback, which can miss short-lived processes. Health reports this explicitly. eBPF is not implemented.
- **Backups** use the native encrypted tar format with local destinations. Restic/Borg adapters and remote object storage are planned; no remote backup target is implemented. Live MongoDB backup/restore was verified against a separate test database.
- **Key recovery** relies on keeping the passphrase and (optionally) `.env` separate. No HSM/KMS or automated escrow.
- **Roles** keep legacy names (`ADMIN/MANAGER/EMPLOYEE`) for compatibility; invitation roles map onto them.
- **File versions and resumable uploads** are not implemented; duplicate detection, trash/soft-delete and folders are.
- **Inline preview** uses browser-native rendering for safe formats with a sandbox CSP. No Office document renderer or CDR.

## Planned / not supported

- A YARA adapter and extensible engine interface are implemented but YARA itself is optional and not installed here. Tamper-evident audit chain and event correlation engine are planned.
- Automatic response actions from the process monitor (disabled by design).
- Email/SMTP notifications, passwordless auth, external identity providers.
- Object storage, multi-node/shared filesystem, Kubernetes.
- Independent penetration test.

## Security caveats

- ClamAV is signature-based: it cannot guarantee malware-free files or detect zero-days.
- Encrypted/password-protected archives are rejected because they cannot be inspected.
- Uploaded scripts and executables are never executed by Lockbyte, but they are active content; keep `HIGH_RISK_FILES_ENABLED=false` unless needed.
- Do not expose the app directly to the internet; use a VPN/reverse proxy.
- A backup is only as good as a tested restore. Perform a restore drill regularly.
