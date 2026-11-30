"""Risk-level definitions shared by rules, events, and the socket API."""

from __future__ import annotations

from enum import Enum
from typing import Union


class Severity(str, Enum):
    """Supported event risk levels, ordered from least to most severe."""

    INFO = "INFO"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"

    @property
    def rank(self) -> int:
        return _RANKS[self]

    def __str__(self) -> str:  # pragma: no cover - trivial
        return self.value


_RANKS = {
    Severity.INFO: 10,
    Severity.LOW: 20,
    Severity.MEDIUM: 30,
    Severity.HIGH: 40,
    Severity.CRITICAL: 50,
}

SeverityLike = Union[str, Severity]


def parse_severity(value: SeverityLike) -> Severity:
    """Return a :class:`Severity` or raise ``ValueError`` for unknown labels."""

    if isinstance(value, Severity):
        return value
    if not isinstance(value, str):
        raise ValueError(f"severity must be a string, got {type(value).__name__}")
    try:
        return Severity(value.strip().upper())
    except ValueError as exc:
        allowed = ", ".join(item.value for item in Severity)
        raise ValueError(f"invalid severity {value!r}; expected one of: {allowed}") from exc


def severity_at_least(value: SeverityLike, minimum: SeverityLike) -> bool:
    """Return True when *value* is at least as severe as *minimum*."""

    return parse_severity(value).rank >= parse_severity(minimum).rank
