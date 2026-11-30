"""psutil polling fallback collector.

WARNING: this cannot guarantee complete process-execution visibility. Short-lived
processes that start and exit between polls are missed. Use auditd for reliable
EXECVE visibility where possible.
"""

import time
from typing import Dict, Iterator, Set, Tuple

import psutil


class PsutilCollector:
    def __init__(self, poll_interval: float = 1.0):
        self.poll_interval = poll_interval
        self.seen: Set[Tuple[int, float]] = set()
        self.last_error = None
        self.last_tick = time.time()

    def snapshot(self) -> Iterator[Dict]:
        for proc in psutil.process_iter(
            attrs=["pid", "ppid", "uids", "username", "exe", "cmdline", "cwd", "create_time", "name"]
        ):
            try:
                info = proc.info
                key = (info["pid"], info.get("create_time") or 0)
                if key in self.seen:
                    continue
                self.seen.add(key)
                uid = None
                if info.get("uids"):
                    uid = info["uids"].real
                yield {
                    "pid": info["pid"],
                    "ppid": info.get("ppid") or 0,
                    "uid": uid,
                    "username": info.get("username"),
                    "exe": info.get("exe") or info.get("name") or "",
                    "argv": list(info.get("cmdline") or []),
                    "cwd": info.get("cwd"),
                    "comm": info.get("name"),
                    "audit_id": None,
                    "collector": "psutil",
                }
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        # Bound memory: keep only processes still alive.
        alive = {p.pid for p in psutil.process_iter(attrs=["pid"])}
        self.seen = {key for key in self.seen if key[0] in alive}

    def stream(self, stop_event) -> Iterator[Dict]:
        # Prime the snapshot so we only report processes created after start.
        list(self.snapshot())
        while not stop_event.is_set():
            self.last_tick = time.time()
            try:
                for event in self.snapshot():
                    yield event
            except Exception as error:
                self.last_error = str(error)
            stop_event.wait(self.poll_interval)
