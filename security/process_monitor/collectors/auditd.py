"""Linux auditd EXECVE collector.

Parses audit records of the form:
  type=SYSCALL msg=audit(1234.567:42): ... pid=1234 ppid=1 uid=1000 exe="/bin/sh" ...
  type=EXECVE  msg=audit(1234.567:42): argc=2 a0="sh" a1="-c"
and correlates them by the audit event id (the part after the colon).
"""

import os
import re
import time
from typing import Dict, Iterator, Optional

KV = re.compile(r'(\w+)=(?:"((?:[^"\\]|\\.)*)"|([^\s]+))')
AUDIT_ID = re.compile(r"msg=audit\(([^)]*)\)")


def parse_kv(text: str) -> Dict[str, str]:
    result = {}
    for match in KV.finditer(text or ""):
        key = match.group(1)
        value = match.group(2) if match.group(2) is not None else (match.group(3) or "")
        result[key] = value.replace('\\"', '"')
    return result


def audit_event_id(text: str) -> Optional[str]:
    match = AUDIT_ID.search(text or "")
    if not match:
        return None
    return match.group(1).split(":")[-1]


def parse_audit_line(line: str) -> Optional[Dict]:
    """Parse one audit line into a normalized partial event."""
    if not line or "msg=audit(" not in line:
        return None
    fields = parse_kv(line)
    kind = fields.get("type")
    if kind not in ("SYSCALL", "EXECVE"):
        return None
    event_id = audit_event_id(line)
    return {"type": kind, "id": event_id, "fields": fields}


class AuditdCollector:
    def __init__(self, log_path: str, poll_interval: float = 1.0):
        self.log_path = log_path
        self.poll_interval = poll_interval
        self.pending: Dict[str, Dict] = {}
        self.last_error = None
        self.last_tick = time.time()

    def available(self) -> bool:
        return os.path.isfile(self.log_path) and os.access(self.log_path, os.R_OK)

    def feed(self, line: str) -> Optional[Dict]:
        """Feed an audit line; return a merged event when EXECVE completes it."""
        record = parse_audit_line(line)
        if not record or not record["id"]:
            return None
        event_id = record["id"]
        entry = self.pending.setdefault(event_id, {"syscall": None, "execve": None})
        if record["type"] == "SYSCALL":
            entry["syscall"] = record["fields"]
        else:
            entry["execve"] = record["fields"]
        if entry["syscall"] and entry["execve"]:
            self.pending.pop(event_id, None)
            return self._merge(entry["syscall"], entry["execve"])
        return None

    @staticmethod
    def _merge(syscall: Dict, execve: Dict) -> Dict:
        args = []
        for key in sorted((k for k in execve if re.fullmatch(r"a\d+", k)), key=lambda k: int(k[1:])):
            args.append(execve[key])
        exe = syscall.get("exe") or (args[0] if args else "")
        return {
            "pid": int(syscall.get("pid") or 0),
            "ppid": int(syscall.get("ppid") or 0),
            "uid": int(syscall.get("uid") or syscall.get("euid") or 0),
            "username": None,
            "exe": exe,
            "argv": args,
            "cwd": syscall.get("cwd"),
            "comm": syscall.get("comm"),
            "audit_id": syscall.get("msg", ""),
            "collector": "auditd",
        }

    def stream(self, stop_event) -> Iterator[Dict]:
        """Tail the audit log and yield process execution events."""
        with open(self.log_path, "r", encoding="utf-8", errors="replace") as handle:
            handle.seek(0, os.SEEK_END)
            while not stop_event.is_set():
                self.last_tick = time.time()
                line = handle.readline()
                if not line:
                    stop_event.wait(self.poll_interval)
                    continue
                try:
                    event = self.feed(line)
                    if event:
                        yield event
                except Exception as error:  # keep collecting on malformed records
                    self.last_error = str(error)
