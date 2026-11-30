"""Bounded, time-windowed duplicate suppression."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from typing import Callable, Iterable, Optional

from core.util import stable_hash


class Deduplicator:
    """Suppress repeat detections with the same rule, PID, executable and argv.

    A process that repeatedly triggers the same rule is reported once per
    window. Memory is bounded both by time and by ``max_entries``.
    """

    def __init__(
        self,
        window_seconds: float,
        max_entries: int,
        clock: Optional[Callable[[], float]] = None,
    ) -> None:
        if window_seconds < 0:
            raise ValueError("window_seconds must be >= 0")
        if max_entries < 1:
            raise ValueError("max_entries must be >= 1")
        self._window = float(window_seconds)
        self._max_entries = int(max_entries)
        self._clock = clock or time.monotonic
        self._entries: "OrderedDict[str, float]" = OrderedDict()
        self._lock = threading.Lock()

    @staticmethod
    def make_key(rule_id: str, pid: int, exe: Optional[str], argv: Iterable[str]) -> str:
        return stable_hash(
            [
                "dedup-v1",
                str(rule_id),
                str(pid),
                exe or "",
                "\x1f".join(str(item) for item in argv),
            ]
        )

    def is_duplicate(
        self, rule_id: str, pid: int, exe: Optional[str], argv: Iterable[str]
    ) -> bool:
        """Record a detection and return True if it falls inside an open window."""

        now = self._clock()
        key = self.make_key(rule_id, pid, exe, argv)
        with self._lock:
            self._prune(now)
            first_seen = self._entries.get(key)
            if first_seen is not None and now - first_seen < self._window:
                return True
            self._entries[key] = now
            self._entries.move_to_end(key)
            while len(self._entries) > self._max_entries:
                self._entries.popitem(last=False)
            return False

    def _prune(self, now: float) -> None:
        if self._window <= 0:
            self._entries.clear()
            return
        expired = [
            key
            for key, timestamp in self._entries.items()
            if now - timestamp >= self._window
        ]
        for key in expired:
            self._entries.pop(key, None)

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)
