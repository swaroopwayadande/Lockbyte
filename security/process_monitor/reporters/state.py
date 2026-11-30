"""Thread-safe in-memory event buffer and runtime counters."""

from __future__ import annotations

import threading
from collections import Counter, deque
from datetime import datetime
from typing import Any, Deque, Dict, List, Optional

from core.models import utc_now
from core.severity import Severity, severity_at_least
from core.util import iso8601_utc


class EventStore:
    """Bounded recent-event buffer used by the local Unix socket API."""

    def __init__(self, max_events: int = 500) -> None:
        if max_events < 1:
            raise ValueError("max_events must be >= 1")
        self._events: Deque[Dict[str, Any]] = deque(maxlen=max_events)
        self._lock = threading.Lock()

    def add(self, event: Dict[str, Any]) -> None:
        with self._lock:
            self._events.append(event)

    def recent(self, limit: int = 20) -> List[Dict[str, Any]]:
        with self._lock:
            events = list(self._events)
        events.reverse()
        return events[: max(0, limit)]

    def alerts(self, minimum: Severity = Severity.HIGH, limit: int = 100) -> List[Dict[str, Any]]:
        result = []
        with self._lock:
            events = list(self._events)
        for event in reversed(events):
            try:
                if severity_at_least(event.get("risk_level", "INFO"), minimum):
                    result.append(event)
                    if len(result) >= limit:
                        break
            except ValueError:
                continue
        return result

    def __len__(self) -> int:
        with self._lock:
            return len(self._events)


class MonitorStats:
    """Counters and timestamps reported through health/status."""

    def __init__(self) -> None:
        self.started_at = utc_now()
        self._lock = threading.Lock()
        self._counters: Counter[str] = Counter()
        self._by_severity: Counter[str] = Counter()
        self.last_event_at: Optional[datetime] = None
        self.last_event_rule: Optional[str] = None

    def record_event(self, event: Dict[str, Any]) -> None:
        severity = str(event.get("risk_level", "INFO"))
        with self._lock:
            self._counters["events_total"] += 1
            self._by_severity[severity] += 1
            self.last_event_at = utc_now()
            self.last_event_rule = event.get("rule_id")

    def increment(self, name: str, amount: int = 1) -> None:
        with self._lock:
            self._counters[name] += amount

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            data = dict(self._counters)
            data["events_by_severity"] = dict(self._by_severity)
            data["last_event_at"] = iso8601_utc(self.last_event_at) if self.last_event_at else None
            data["last_event_rule"] = self.last_event_rule
            data["started_at"] = iso8601_utc(self.started_at)
            data["uptime_seconds"] = max(
                0.0, (utc_now() - self.started_at).total_seconds()
            )
            return data
