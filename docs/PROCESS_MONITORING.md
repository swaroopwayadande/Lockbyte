# Process execution monitoring

**Status: Implemented (best-effort on psutil; auditd preferred).**

Location: `security/process_monitor/`. It is a **separate Python 3 service**, never mixed into the web app. Uploading a file does not execute it; this monitor watches actual process-execution events.

## Detection sources

1. **Linux auditd** — parses `EXECVE` records from `/var/log/audit/audit.log`, correlates with `SYSCALL` records by audit ID, and reads PID, PPID, UID, executable, argv and cwd. Requires read access to the audit log; give that privilege only to this monitor, never to the web app.
2. **psutil fallback** — polls new processes. Documented limitation: it can miss short-lived processes and does **not** provide complete visibility. Health always reports which collector is active and why a fallback was chosen.

## Scope and rules

Config (`config.yaml`) limits monitoring to configured service names, service accounts and Lockbyte paths (`server/storage/{temp,quarantine,files}`). Rules (`rules/process_rules.yaml`) detect shells from workers, interpreters/scripts from upload dirs, ELF execution from temp, network utilities, sudo/su/chmod, and unusual Node children. Severity: INFO/LOW/MEDIUM/HIGH/CRITICAL.

Every event records event ID, UTC timestamp, PID/PPID, UID/username, executable, parent process and ancestry, cwd, whether it came from a Lockbyte path, related file ID (best effort), severity, rule and reason. Sensitive arguments are redacted; no passwords, tokens or keys are logged.

## IPC and integration

Local Unix socket only (default `/tmp/lockbyte-process-monitor.sock`, mode 0600). Commands: `health`, `status`, `events`, `alerts`. The Node backend polls high-severity alerts, stores them as `ProcessExecutionEvent`, raises `PROCESS_EXECUTION` security events, and exposes `GET /api/security/monitor/*`. The Security Center shows monitor health and never claims it is healthy when the socket is unreachable.

CLI: `start [--foreground]`, `stop`, `status`, `health`, `events`, `alerts`, `test-rules`. JSONL logs rotate by size. Events are deduplicated within a configurable window. No automatic process killing or file deletion.

## Tests

12 stdlib unit tests cover audit parsing, redaction, rules, scoping, deduplication, health and JSONL rotation. `test-rules` exercises harmless shell/Python examples. No real malware is executed.

## Planned

eBPF collector, tamper-evident event log, configurable response actions (disabled by default).
