# Lockbyte documentation

Lockbyte — Secure File Sharing & Threat Detection Platform. Tagline: **Share Freely. Protect Relentlessly.**

This folder is the canonical documentation set. The older numbered documents remain for historical detail; where they conflict, these documents describe the current implementation.

## Current status at a glance

| Area | Status |
|---|---|
| Personal + organization workspaces, invitations, roles | Implemented |
| Expanded categorized file allowlist (85 extensions by default) | Implemented |
| Categorized policy, magic-byte/MIME validation, archive metadata inspection | Implemented |
| Disk-backed uploads, streaming AES-256-GCM encryption | Implemented |
| ClamAV scanning with health, versions, queue, rescan, quarantine states | Implemented |
| Python process-execution monitor with auditd/psutil and local IPC | Implemented (psutil fallback is best-effort) |
| Encrypted backups, verification, retention, safe restore | Implemented (file + MongoDB via driver; test-restore verified) |
| Security Center with real scanner/monitor/backup status | Implemented |
| Docker Compose homelab stack | Implemented |
| YARA engine, eBPF collector, object storage, remote backup targets | Planned / not supported yet |

## Start here

- New to homelabs: [HOMELAB_BEGINNER_GUIDE.md](HOMELAB_BEGINNER_GUIDE.md)
- Deployment: [DEPLOYMENT.md](DEPLOYMENT.md) and [DOCKER_GUIDE.md](DOCKER_GUIDE.md)
- Configuration: [ENVIRONMENT.md](ENVIRONMENT.md)
- Security model: [SECURITY.md](SECURITY.md), [THREAT_MODEL.md](THREAT_MODEL.md)
- Remaining gaps: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)
- Test results: [TESTING.md](TESTING.md)
- Full project report: [PROJECT_REPORT.md](PROJECT_REPORT.md) · [PDF](PROJECT_REPORT.pdf)
