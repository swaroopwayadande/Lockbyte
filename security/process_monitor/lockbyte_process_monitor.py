#!/usr/bin/env python3
"""Lockbyte defensive process-execution monitor.

Detects actual process execution events (Linux auditd EXECVE, with a psutil
polling fallback) that are attributable to Lockbyte services, service accounts
or configured upload/temp storage directories. It never executes uploaded
files and never kills processes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import signal
import socket
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import yaml

BASE_DIR = Path(os.environ.get("LOCKBYTE_ROOT", Path(__file__).resolve().parent.parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from collectors.auditd import AuditdCollector  # noqa: E402
from collectors.psutil_collector import PsutilCollector  # noqa: E402
from detectors.redaction import redact_argv  # noqa: E402
from detectors.rules import SEVERITY_ORDER, evaluate  # noqa: E402
from reporters.jsonl import JsonlReporter  # noqa: E402
from reporters.socket_server import MonitorSocket  # noqa: E402

SEVERITY_MIN = "INFO"
MAX_MEMORY_EVENTS = 1000


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def resolve_path(value: str) -> str:
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = BASE_DIR / path
    return str(path.resolve())


def load_yaml(path: Path) -> Dict:
    with open(path, "r", encoding="utf-8") as handle:
        return yaml.safe_load(handle) or {}


class ProcessMonitor:
    def __init__(self, config: Dict, rules: List[Dict]):
        self.config = config
        self.rules = rules
        self.stop_event = threading.Event()
        self.reporter = JsonlReporter(
            resolve_path(config.get("log_path", "/tmp/lockbyte-process-monitor.jsonl")),
            int(config.get("max_log_bytes", 10 * 1024 * 1024)),
            int(config.get("backup_count", 3)),
        )
        self.events: List[Dict] = []
        self.dedup: Dict[str, float] = {}
        self.started_at = time.time()
        self.last_event_at: Optional[str] = None
        self.monitored_paths = [resolve_path(p) for p in config.get("monitored_paths", [])]
        self.known_good = set(config.get("known_good", []))
        self.service_accounts = set(config.get("service_accounts", []))
        self.monitored_processes = {str(x).lower() for x in config.get("monitored_processes", [])}
        self.alert_min_severity = str(config.get("alert_min_severity", "MEDIUM")).upper()
        self.dedup_window = float(config.get("dedup_window_seconds", 30))
        self.audit = AuditdCollector(
            resolve_path(config.get("audit_log", "/var/log/audit/audit.log")),
            float(config.get("poll_interval_seconds", 1.0)),
        )
        self.psutil_collector = PsutilCollector(float(config.get("poll_interval_seconds", 1.0)))
        self.mode = self._select_collector()
        self.socket = MonitorSocket(
            resolve_path(config.get("socket_path", "/tmp/lockbyte-process-monitor.sock")),
            self.dispatch,
        )

    def _select_collector(self) -> str:
        requested = str(self.config.get("collector", "auto")).lower()
        if requested == "auditd":
            return "auditd" if self.audit.available() else "psutil"
        if requested == "psutil":
            return "psutil"
        return "auditd" if self.audit.available() else "psutil"

    def collector(self):
        return self.audit if self.mode == "auditd" else self.psutil_collector

    def _scoped(self, event: Dict) -> bool:
        exe = event.get("exe") or ""
        cwd = event.get("cwd") or ""
        exe_name = (exe.rsplit("/", 1)[-1] or "").lower()
        if any(path and (exe.startswith(path) or cwd.startswith(path)) for path in self.monitored_paths):
            return True
        if exe_name in self.monitored_processes:
            return True
        if self.service_accounts and event.get("username") in self.service_accounts:
            return True
        return False

    def _ancestry(self, ppid: int) -> List[str]:
        names = []
        try:
            import psutil
            for _ in range(8):
                if not ppid:
                    break
                proc = psutil.Process(ppid)
                names.append(proc.name())
                ppid = proc.ppid()
        except Exception:
            pass
        return names

    def enrich(self, raw: Dict) -> Optional[Dict]:
        """Add attribution and redaction, returning None for out-of-scope events."""
        if not self._scoped(raw):
            return None
        exe = raw.get("exe") or ""
        argv = redact_argv(raw.get("argv") or [])
        from_path = any(exe.startswith(p) or str(raw.get("cwd") or "").startswith(p) for p in self.monitored_paths)
        related = None
        for value in argv:
            import re
            match = re.search(r"\b[a-f0-9]{24}\b", value)
            if match:
                related = match.group(0)
                break
        return {
            "timestamp": utcnow(),
            "pid": raw.get("pid"),
            "ppid": raw.get("ppid"),
            "uid": raw.get("uid"),
            "username": raw.get("username"),
            "exe": exe,
            "argv": argv,
            "parent_exe": " / ".join(self._ancestry(int(raw.get("ppid") or 0))[:2]) or None,
            "cwd": raw.get("cwd"),
            "ancestry": self._ancestry(int(raw.get("ppid") or 0)),
            "from_lockbyte_path": from_path,
            "from_monitored_path": from_path,
            "executable_file": from_path and exe not in self.known_good and bool(exe),
            "related_file_id": related,
            "collector": raw.get("collector") or self.mode,
        }

    def process(self, raw: Dict) -> Optional[Dict]:
        enriched = self.enrich(raw)
        if not enriched:
            return None
        rule = evaluate(enriched, self.rules, self.alert_min_severity)
        if not rule:
            return None
        digest = hashlib.sha256(json.dumps(enriched["argv"], sort_keys=True).encode()).hexdigest()[:12]
        key = f"{rule['rule_id']}:{enriched['pid']}:{enriched['exe']}:{digest}"
        now = time.time()
        if self.dedup.get(key, 0) + self.dedup_window > now:
            return None
        self.dedup[key] = now
        if len(self.dedup) > 2000:
            self.dedup = {k: v for k, v in self.dedup.items() if v + self.dedup_window > now}
        event = {
            "event_id": str(uuid.uuid4()),
            **enriched,
            "severity": rule["severity"],
            "rule_id": rule["rule_id"],
            "detection_reason": rule["detection_reason"],
        }
        self.events.append(event)
        if len(self.events) > MAX_MEMORY_EVENTS:
            self.events = self.events[-MAX_MEMORY_EVENTS:]
        self.last_event_at = event["timestamp"]
        self.reporter.write(event)
        return event

    def alerts(self, min_severity: Optional[str] = None) -> List[Dict]:
        threshold = SEVERITY_ORDER.get(str(min_severity or self.alert_min_severity).upper(), 0)
        return [e for e in self.events if SEVERITY_ORDER.get(e["severity"], 0) >= threshold]

    def health(self) -> Dict:
        collector = self.collector()
        tick_age = time.time() - getattr(collector, "last_tick", 0)
        healthy = tick_age < 10 and not getattr(collector, "last_error", None)
        return {
            "ok": True,
            "healthy": healthy,
            "status": "running" if not self.stop_event.is_set() else "stopping",
            "collector": self.mode,
            "auditd_available": self.audit.available(),
            "fallback_reason": None if self.mode == "auditd" else "auditd EXECVE log not readable; using psutil polling (may miss short-lived processes)",
            "last_tick": datetime.fromtimestamp(getattr(collector, "last_tick", 0), timezone.utc).isoformat(),
            "last_error": getattr(collector, "last_error", None),
            "events_seen": len(self.events),
            "last_event_at": self.last_event_at,
            "uptime_seconds": int(time.time() - self.started_at),
            "socket_path": self.socket.path,
        }

    def dispatch(self, request: Dict) -> Dict:
        command = str(request.get("command", "")).lower()
        if command == "health":
            return self.health()
        if command == "status":
            return {"ok": True, "status": "running" if not self.stop_event.is_set() else "stopping", "collector": self.mode}
        if command == "events":
            limit = min(int(request.get("limit") or 50), 500)
            return {"ok": True, "events": self.events[-limit:]}
        if command == "alerts":
            return {"ok": True, "alerts": self.alerts(request.get("min_severity"))}
        return {"ok": False, "error": f"Unknown command: {command}"}

    def run(self) -> None:
        self.socket.start()
        signal.signal(signal.SIGTERM, lambda *_: self.stop_event.set())
        signal.signal(signal.SIGINT, lambda *_: self.stop_event.set())
        print(json.dumps({"message": "process monitor started", **self.health()}), flush=True)
        try:
            for raw in self.collector().stream(self.stop_event):
                self.process(raw)
        finally:
            self.socket.stop()
            print(json.dumps({"message": "process monitor stopped"}), flush=True)


def ipc_command(path: str, request: Dict) -> Dict:
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
        client.settimeout(5)
        client.connect(path)
        client.sendall((json.dumps(request) + "\n").encode("utf-8"))
        data = b""
        while not data.endswith(b"\n"):
            chunk = client.recv(4096)
            if not chunk:
                break
            data += chunk
    return json.loads(data.decode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Lockbyte process execution monitor")
    parser.add_argument("command", choices=["start", "stop", "status", "health", "events", "alerts", "test-rules", "version"])
    parser.add_argument("--foreground", action="store_true")
    parser.add_argument("--config", default=str(Path(__file__).parent / "config.yaml"))
    parser.add_argument("--limit", type=int, default=50)
    args = parser.parse_args()

    if args.command == "version":
        print("lockbyte-process-monitor 1.0.0")
        return

    config = load_yaml(Path(args.config))
    rules = load_yaml(Path(__file__).parent / "rules" / "process_rules.yaml").get("rules", [])
    pid_path = resolve_path(config.get("pid_file", "/tmp/lockbyte-process-monitor.pid"))
    socket_path = resolve_path(config.get("socket_path", "/tmp/lockbyte-process-monitor.sock"))

    if args.command == "start":
        if args.foreground:
            ProcessMonitor(config, rules).run()
            return
        if os.path.exists(pid_path):
            with open(pid_path, "r", encoding="utf-8") as handle:
                pid = int(handle.read().strip() or 0)
            if pid and os.path.exists(f"/proc/{pid}"):
                print(json.dumps({"ok": False, "error": f"already running as PID {pid}"}))
                return
        pid = os.fork()
        if pid:
            with open(pid_path, "w", encoding="utf-8") as handle:
                handle.write(str(pid))
            os.chmod(pid_path, 0o600)
            print(json.dumps({"ok": True, "pid": pid}))
            return
        os.setsid()
        log = open(resolve_path(config.get("log_path", "/tmp/lockbyte-process-monitor.jsonl")) + ".service.log", "a")
        os.dup2(log.fileno(), 1)
        os.dup2(log.fileno(), 2)
        ProcessMonitor(config, rules).run()

    elif args.command == "stop":
        if not os.path.exists(pid_path):
            print(json.dumps({"ok": False, "error": "not running"}))
            return
        with open(pid_path, "r", encoding="utf-8") as handle:
            pid = int(handle.read().strip())
        os.kill(pid, signal.SIGTERM)
        os.unlink(pid_path)
        print(json.dumps({"ok": True, "pid": pid}))

    elif args.command in ("status", "health", "events", "alerts"):
        if not os.path.exists(socket_path):
            print(json.dumps({"ok": False, "error": "monitor is not running (socket unavailable)", "healthy": False}))
            return
        command = {"status": "status", "health": "health", "events": "events", "alerts": "alerts"}[args.command]
        request = {"command": command}
        if args.command == "events":
            request["limit"] = args.limit
        print(json.dumps(ipc_command(socket_path, request), sort_keys=True, default=str))

    elif args.command == "test-rules":
        config = {
            **config,
            "alert_min_severity": "INFO",
            "service_accounts": sorted(set(config.get("service_accounts", [])) | {"lockbyte"}),
        }
        monitor = ProcessMonitor(config, rules)
        temp_dir = resolve_path(config.get("monitored_paths", ["server/storage/temp"])[0])
        samples = [
            {"pid": 100, "ppid": os.getpid(), "uid": 1000, "username": "lockbyte", "exe": "/bin/bash", "argv": ["bash", "-c", "true"], "cwd": temp_dir, "collector": "test"},
            {"pid": 101, "ppid": os.getpid(), "uid": 1000, "username": "lockbyte", "exe": f"{temp_dir}/payload.py", "argv": ["python3", "payload.py"], "cwd": temp_dir, "collector": "test"},
            {"pid": 102, "ppid": os.getpid(), "uid": 1000, "username": "someone", "exe": "/usr/bin/ls", "argv": ["ls"], "cwd": "/home/someone", "collector": "test"},
            {"pid": 103, "ppid": os.getpid(), "uid": 1000, "username": "lockbyte", "exe": "/usr/bin/curl", "argv": ["curl", "--password=hunter2", "https://example.test"], "cwd": temp_dir, "collector": "test"},
        ]
        for sample in samples:
            event = monitor.process(sample)
            print(json.dumps({
                "exe": sample["exe"],
                "in_scope": monitor._scoped(sample),
                "event": event,
            }, sort_keys=True, default=str))


if __name__ == "__main__":
    main()
