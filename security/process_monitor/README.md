# Lockbyte process execution monitor

A standalone, defensive Python 3 service that records **actual process execution events** attributable to Lockbyte services, accounts or storage paths. It does not execute uploaded files, kill processes or delete files.

## Install

```
python3 -m pip install -r requirements.txt
```

## Run

```
python3 lockbyte_process_monitor.py start --foreground
python3 lockbyte_process_monitor.py start          # daemon
python3 lockbyte_process_monitor.py health
python3 lockbyte_process_monitor.py events --limit 20
python3 lockbyte_process_monitor.py alerts
python3 lockbyte_process_monitor.py status
python3 lockbyte_process_monitor.py stop
python3 lockbyte_process_monitor.py test-rules     # harmless examples
```

## Collectors

- **auditd (preferred)**: reads `EXECVE`/`SYSCALL` records from `/var/log/audit/audit.log`. Needs read permission (e.g. membership of `adm`/`audit` group or a narrow sudo rule). Grant this only to the monitor, never to the web app.
- **psutil (fallback)**: polls new processes. It **can miss short-lived processes** and does not provide complete visibility. `health` always names the active collector and the reason for fallback.

Set `collector: auditd|psutil|auto` in `config.yaml`.

## Scope and rules

Edit `config.yaml` for monitored paths, service names/accounts and known-good executables. Edit `rules/process_rules.yaml` for severity and conditions. Only matching in-scope events are emitted.

## Output and IPC

- JSONL log with size rotation (`log_path`, `max_log_bytes`, `backup_count`).
- Unix domain socket (mode 0600) with newline JSON commands: `health`, `status`, `events`, `alerts`. No TCP listener.
- Sensitive arguments are redacted. Deduplication window is configurable.

## Tests

```
python3 -m unittest discover -s tests -v
```

See `../../docs/PROCESS_MONITORING.md` for integration details and systemd example (`systemd/lockbyte-process-monitor.service.example`).
