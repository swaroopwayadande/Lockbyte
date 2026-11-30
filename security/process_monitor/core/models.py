"""Internal data models used between collectors, detectors, and reporters."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Sequence, Tuple

from core.severity import Severity


@dataclass(frozen=True)
class AncestryEntry:
    """One ancestor in a process chain, closest parent first."""

    pid: int
    comm: Optional[str] = None
    exe: Optional[str] = None
    uid: Optional[int] = None
    username: Optional[str] = None
    ppid: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "pid": self.pid,
            "ppid": self.ppid,
            "comm": self.comm,
            "exe": self.exe,
            "uid": self.uid,
            "username": self.username,
        }


@dataclass(frozen=True)
class ProcessSnapshot:
    """A single observed process execution event before rule evaluation."""

    pid: int
    ppid: Optional[int]
    uid: Optional[int]
    gid: Optional[int]
    username: Optional[str]
    exe: Optional[str]
    comm: Optional[str]
    argv: Tuple[str, ...]
    cwd: Optional[str]
    timestamp: datetime
    collector: str
    ancestry: Tuple[AncestryEntry, ...] = ()
    source_id: Optional[str] = None

    @property
    def parent_exe(self) -> Optional[str]:
        return self.ancestry[0].exe if self.ancestry else None


@dataclass(frozen=True)
class Detection:
    """A rule match ready to be turned into an event record."""

    rule_id: str
    severity: Severity
    reason: str


@dataclass(frozen=True)
class ScopeResult:
    """Why (or why not) a process is considered in monitoring scope."""

    in_scope: bool
    reasons: Tuple[str, ...]
    service_match: bool = False
    monitored_pid_match: bool = False
    descendant_of_service: bool = False
    service_ancestor_depth: Optional[int] = None
    nearest_service_ancestor_uid: Optional[int] = None
    path_match: bool = False
    from_lockbyte_path: bool = False
    executable_under_writable: bool = False
    cwd_under_writable: bool = False
    writable_argv_path: bool = False
    effective_exe: Optional[str] = None
    related_file_id: Optional[str] = None

    @property
    def worker_context(self) -> bool:
        """True when this process is itself or a descendant of a monitored worker."""

        return self.service_match or self.monitored_pid_match or self.descendant_of_service


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
