"""Base class for process collectors."""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable, Dict, Optional

from core.models import ProcessSnapshot
from core.util import iso8601_utc

LOGGER = logging.getLogger(__name__)
SnapshotCallback = Callable[[ProcessSnapshot], None]


class BaseCollector(threading.Thread):
    """A collector runs in a daemon thread and reports health continuously."""

    name = "base"
    note = ""
    selection_reason = ""

    def __init__(self, on_snapshot: SnapshotCallback) -> None:
        super().__init__(name=f"collector-{self.name}", daemon=True)
        self._on_snapshot = on_snapshot
        self._stop_event = threading.Event()
        self._status = "starting"
        self._last_error: Optional[str] = None
        self._last_read_at: Optional[float] = None
        self._events_emitted = 0
        self._callback_errors = 0
        self._lock = threading.Lock()

    def run(self) -> None:  # pragma: no cover - integration behaviour
        try:
            self._collect_loop()
        except Exception as exc:  # keep the monitor alive and expose the fault
            LOGGER.exception("collector %s stopped unexpectedly", self.name)
            self._set_status("failed", str(exc))
        finally:
            if self._status not in {"failed"}:
                self._set_status("stopped")

    def _collect_loop(self) -> None:
        raise NotImplementedError

    def stop(self, timeout: float = 5.0) -> None:
        self._stop_event.set()
        if self.is_alive():
            self.join(timeout=timeout)

    @property
    def stopping(self) -> bool:
        return self._stop_event.is_set()

    def _set_status(self, status: str, error: Optional[str] = None) -> None:
        with self._lock:
            self._status = status
            if error:
                self._last_error = error
            elif status in {"running"}:
                self._last_error = None

    def _mark_read(self) -> None:
        with self._lock:
            self._last_read_at = time.time()

    def _emit(self, snapshot: ProcessSnapshot) -> None:
        try:
            self._on_snapshot(snapshot)
            with self._lock:
                self._events_emitted += 1
        except Exception:
            with self._lock:
                self._callback_errors += 1
            LOGGER.exception("event callback failed for pid %s", snapshot.pid)

    def health(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "name": self.name,
                "status": self._status,
                "available": self._status == "running",
                "last_error": self._last_error,
                "last_read_at": (
                    iso8601_utc_from_epoch(self._last_read_at) if self._last_read_at else None
                ),
                "events_emitted": self._events_emitted,
                "callback_errors": self._callback_errors,
                "note": self.note,
            }


def iso8601_utc_from_epoch(value: float) -> str:
    from datetime import datetime, timezone

    return iso8601_utc(datetime.fromtimestamp(value, tz=timezone.utc))
