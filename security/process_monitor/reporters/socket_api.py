"""Request handling for the local Unix socket protocol."""

from __future__ import annotations

from typing import Any, Callable, Dict, Mapping, Optional

from core.severity import Severity, parse_severity
from reporters.state import EventStore


class ProtocolError(Exception):
    """A malformed but valid-JSON socket request."""


class MonitorAPI:
    """Newline-delimited JSON command dispatcher.

    Only a local Unix stream socket is used; there is no TCP listener.
    """

    COMMANDS = ("health", "events", "alerts", "status")

    def __init__(
        self,
        event_store: EventStore,
        health_provider: Callable[[], Dict[str, Any]],
        status_provider: Callable[[], Dict[str, Any]],
        max_limit: int = 1000,
        default_limit: int = 20,
    ) -> None:
        self._store = event_store
        self._health_provider = health_provider
        self._status_provider = status_provider
        self._max_limit = max(1, int(max_limit))
        self._default_limit = max(1, min(int(default_limit), self._max_limit))

    def handle_request(self, request: Any) -> Dict[str, Any]:
        if not isinstance(request, Mapping):
            return self._error("request must be a JSON object")
        command = request.get("command")
        if not isinstance(command, str):
            return self._error("request.command must be a string")
        command = command.strip().lower()
        try:
            if command == "health":
                return self._health()
            if command == "status":
                return self._status()
            if command == "events":
                limit = self._limit(request.get("limit"), self._default_limit)
                events = self._store.recent(limit)
                return {"ok": True, "events": events, "count": len(events)}
            if command == "alerts":
                minimum = parse_severity(request.get("min_severity", "HIGH"))
                limit = self._limit(request.get("limit"), 100)
                alerts = self._store.alerts(minimum, limit)
                return {
                    "ok": True,
                    "alerts": alerts,
                    "count": len(alerts),
                    "min_severity": minimum.value,
                }
            return self._error(
                "unknown command", commands=list(self.COMMANDS)
            )
        except (ProtocolError, ValueError) as exc:
            return self._error(str(exc))
        except Exception as exc:  # provider bugs must not kill the socket handler
            return self._error(f"internal error: {type(exc).__name__}")

    def _health(self) -> Dict[str, Any]:
        data = self._health_provider()
        if not isinstance(data, dict):
            raise ProtocolError("health provider returned a non-object")
        response = {"ok": True}
        response.update(data)
        return response

    def _status(self) -> Dict[str, Any]:
        data = self._status_provider()
        if not isinstance(data, dict):
            raise ProtocolError("status provider returned a non-object")
        response = {"ok": True}
        response.update(data)
        return response

    def _limit(self, value: Any, default: int) -> int:
        if value is None:
            return default
        if isinstance(value, bool) or not isinstance(value, int):
            raise ProtocolError("limit must be a positive integer")
        if value < 1:
            raise ProtocolError("limit must be a positive integer")
        return min(value, self._max_limit)

    @staticmethod
    def _error(message: str, **extra: Any) -> Dict[str, Any]:
        response = {"ok": False, "error": message}
        response.update(extra)
        return response
