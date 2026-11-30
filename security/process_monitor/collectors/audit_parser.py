"""Parser for newline-delimited Linux auditd EXECVE records.

Auditd emits an execve as several records sharing an event serial:

  type=SYSCALL msg=audit(1700000000.100:42): pid=... ppid=... exe="/bin/sh" ...
  type=EXECVE msg=audit(1700000000.100:42): argc=2 a0="sh" a1="-c"
  type=CWD msg=audit(1700000000.100:42): cwd="/var/lib/lockbyte/storage/temp"
  type=PATH msg=audit(...): item=0 name="/bin/sh" ...

They may be interleaved only in the sense that all records for one event are
written consecutively. This parser correlates by the full audit serial and
bounds both pending memory and event age.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Mapping, Optional, Tuple

from core.models import ProcessSnapshot, utc_now
from core.util import username_for_uid

_AUDIT_LINE_RE = re.compile(
    r"^(?:node=\S+\s+)?type=(?P<type>[A-Z0-9_]+)\s+"
    r"msg=audit\((?P<serial>\d+(?:\.\d+)?:\d+)\):\s*(?P<body>.*)$"
)
_FIELD_RE = re.compile(r"([A-Za-z0-9_]+(?:\[\d+\])?)=(\"(?:[^\"\\]|\\.)*\"|[^\s]+)")
_ESCAPE_RE = re.compile(r'\\(x[0-9A-Fa-f]{2}|[0-7]{3}|["\\])')
_ARG_KEY_RE = re.compile(r"a(\d+)(?:\[(\d+)\])?")
_HEX_RE = re.compile(r"[0-9A-Fa-f]+")

_MAX_ARGS = 4096
_MAX_ARG_CHARS = 131072
_PENDING_TTL_SECONDS = 30.0


@dataclass(frozen=True)
class AuditRecord:
    record_type: str
    serial: str
    timestamp: float
    fields: Mapping[str, str]


@dataclass
class _Pending:
    serial: str
    first_seen: float
    last_seen: float
    syscall: Dict[str, str] = field(default_factory=dict)
    execve: Dict[str, str] = field(default_factory=dict)
    cwd: Optional[str] = None
    proctitle: Optional[str] = None
    path_name: Optional[str] = None


def _unescape(value: str) -> str:
    def replacement(match: re.Match[str]) -> str:
        token = match.group(1)
        try:
            if token.startswith("x"):
                return chr(int(token[1:], 16))
            if len(token) == 3 and token.isdigit():
                return chr(int(token, 8))
        except ValueError:
            return match.group(0)
        return token

    return _ESCAPE_RE.sub(replacement, value)


def _decode_quoted(raw: str) -> str:
    if len(raw) >= 2 and raw[0] == '"' and raw[-1] == '"':
        return _unescape(raw[1:-1])
    return raw


def _decode_string(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    value = _decode_quoted(raw)
    if value in {"(null)", "?", ""}:
        return None
    if not raw.startswith('"') and len(value) >= 2 and len(value) % 2 == 0 and _HEX_RE.fullmatch(value):
        try:
            return bytes.fromhex(value).decode("utf-8", errors="replace")
        except ValueError:
            return value
    return value


def _decode_proctitle(raw: Optional[str]) -> Tuple[str, ...]:
    if not raw:
        return ()
    value = raw
    if value.startswith('"'):
        value = _decode_quoted(value)
        return tuple(part for part in value.split("\x00") if part)
    try:
        decoded = bytes.fromhex(value).decode("utf-8", errors="replace")
    except (ValueError, TypeError):
        return ()
    return tuple(part for part in decoded.split("\x00") if part)


def parse_fields(body: str) -> Dict[str, str]:
    """Parse audit ``key=value`` pairs, decoding quoted escape sequences."""

    fields: Dict[str, str] = {}
    for match in _FIELD_RE.finditer(body):
        key, raw = match.groups()
        fields[key] = _decode_quoted(raw)
    return fields


def parse_audit_line(line: str) -> Optional[AuditRecord]:
    """Parse one auditd line; return None for unrelated or malformed lines."""

    match = _AUDIT_LINE_RE.match(line.rstrip("\r\n"))
    if not match:
        return None
    serial = match.group("serial")
    try:
        timestamp = float(serial.rsplit(":", 1)[0])
    except ValueError:
        timestamp = 0.0
    return AuditRecord(
        record_type=match.group("type").upper(),
        serial=serial,
        timestamp=timestamp,
        fields=parse_fields(match.group("body")),
    )


def extract_execve_args(fields: Mapping[str, str]) -> Tuple[str, ...]:
    """Rebuild argv from a0, a1, ..., including split ``aN[n]`` fragments."""

    indexed: Dict[int, Dict[int, str]] = {}
    for key, raw in fields.items():
        match = _ARG_KEY_RE.fullmatch(key)
        if not match:
            continue
        index = int(match.group(1))
        fragment = int(match.group(2)) if match.group(2) is not None else 0
        if index >= _MAX_ARGS:
            continue
        value = _decode_string(raw) or ""
        if len(value) > _MAX_ARG_CHARS:
            value = value[:_MAX_ARG_CHARS]
        indexed.setdefault(index, {})[fragment] = value
    if not indexed:
        return ()
    try:
        argc = int(fields.get("argc", ""))
    except (TypeError, ValueError):
        argc = 0
    if argc <= 0:
        argc = max(indexed) + 1
    count = min(argc, max(indexed) + 1, _MAX_ARGS)
    argv = []
    for index in range(count):
        fragments = indexed.get(index, {})
        argv.append("".join(fragments[key] for key in sorted(fragments)))
    return tuple(argv)


class AuditLogParser:
    """Stateful auditd record correlator with bounded pending memory."""

    def __init__(
        self,
        audit_keys: Tuple[str, ...] = (),
        emit_grace_seconds: float = 0.25,
        max_pending_events: int = 512,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._audit_keys = {key.casefold() for key in audit_keys}
        self._grace = max(0.0, emit_grace_seconds)
        self._max_pending = max(1, max_pending_events)
        self._clock = clock
        self._pending: Dict[str, _Pending] = {}
        self.stats: Dict[str, int] = {
            "lines_seen": 0,
            "records_parsed": 0,
            "malformed_lines": 0,
            "snapshots_emitted": 0,
            "skipped_failed": 0,
            "skipped_filtered": 0,
            "pending_dropped": 0,
            "expired": 0,
        }

    def feed_line(self, line: str, now: Optional[float] = None) -> List[ProcessSnapshot]:
        """Parse and buffer one line, returning any snapshots that became ready."""

        now = self._clock() if now is None else now
        self.stats["lines_seen"] += 1
        if not line or not line.strip():
            return []
        record = parse_audit_line(line)
        if record is None:
            # auditd writes many record types; only unparseable type lines are errors.
            if "type=" in line or "msg=audit(" in line:
                self.stats["malformed_lines"] += 1
            return []
        self.stats["records_parsed"] += 1
        snapshots: List[ProcessSnapshot] = []

        if record.record_type in {"SYSCALL", "EXECVE", "CWD", "PATH", "PROCTITLE"}:
            # Records for one event are contiguous. A different serial means the
            # previous event is complete even if no CWD record was present.
            for serial in list(self._pending):
                if serial != record.serial:
                    snapshot = self._finalize(serial, now)
                    if snapshot:
                        snapshots.append(snapshot)

        pending = self._pending.get(record.serial)
        if pending is None:
            pending = _Pending(serial=record.serial, first_seen=now, last_seen=now)
            self._pending[record.serial] = pending
            self._enforce_bound(now)
        else:
            pending.last_seen = now

        if record.record_type == "SYSCALL":
            pending.syscall.update(record.fields)
        elif record.record_type == "EXECVE":
            pending.execve.update(record.fields)
        elif record.record_type == "CWD":
            pending.cwd = _decode_string(record.fields.get("cwd"))
        elif record.record_type == "PATH":
            if pending.path_name is None:
                pending.path_name = _decode_string(record.fields.get("name"))
        elif record.record_type == "PROCTITLE":
            pending.proctitle = record.fields.get("proctitle")

        if pending.execve and pending.syscall and pending.cwd is not None:
            snapshot = self._finalize(record.serial, now)
            if snapshot:
                snapshots.append(snapshot)

        snapshots.extend(self.flush(now=now))
        return snapshots

    def flush(self, now: Optional[float] = None, force: bool = False) -> List[ProcessSnapshot]:
        """Emit events that are old enough, or all complete events with *force*."""

        now = self._clock() if now is None else now
        snapshots: List[ProcessSnapshot] = []
        for serial in list(self._pending):
            pending = self._pending[serial]
            ready = bool(pending.execve and pending.syscall) and (
                force or pending.cwd is not None or now - pending.last_seen >= self._grace
            )
            expired = now - pending.first_seen > _PENDING_TTL_SECONDS
            if ready:
                snapshot = self._finalize(serial, now)
                if snapshot:
                    snapshots.append(snapshot)
            elif expired:
                self.stats["expired"] += 1
                self._pending.pop(serial, None)
        return snapshots

    def _finalize(self, serial: str, now: float) -> Optional[ProcessSnapshot]:
        pending = self._pending.pop(serial, None)
        if pending is None:
            return None
        if not pending.syscall:
            return None
        if pending.syscall.get("success", "yes").lower() in {"no", "0"}:
            self.stats["skipped_failed"] += 1
            return None
        if self._audit_keys:
            key = pending.syscall.get("key", "").strip().strip('"').casefold()
            if key not in self._audit_keys:
                self.stats["skipped_filtered"] += 1
                return None
        try:
            pid = int(pending.syscall.get("pid", ""))
        except (TypeError, ValueError):
            return None
        if pid <= 0:
            return None
        try:
            ppid = int(pending.syscall.get("ppid", ""))
        except (TypeError, ValueError):
            ppid = None
        uid = self._int_or_none(pending.syscall.get("uid"))
        gid = self._int_or_none(pending.syscall.get("gid"))
        exe = _decode_string(pending.syscall.get("exe")) or pending.path_name
        comm = _decode_string(pending.syscall.get("comm"))
        argv = extract_execve_args(pending.execve)
        if not argv:
            argv = _decode_proctitle(pending.proctitle)
        if not argv and comm:
            argv = (comm,)
        timestamp = self._timestamp(serial)
        self.stats["snapshots_emitted"] += 1
        return ProcessSnapshot(
            pid=pid,
            ppid=ppid,
            uid=uid,
            gid=gid,
            username=username_for_uid(uid) if uid is not None else None,
            exe=exe,
            comm=comm,
            argv=argv,
            cwd=pending.cwd,
            timestamp=timestamp,
            collector="auditd",
            ancestry=(),
            source_id=serial,
        )

    def _enforce_bound(self, now: float) -> None:
        while len(self._pending) > self._max_pending:
            oldest = next(iter(self._pending))
            self._pending.pop(oldest, None)
            self.stats["pending_dropped"] += 1

    @staticmethod
    def _int_or_none(value: Optional[str]) -> Optional[int]:
        try:
            return int(value) if value is not None else None
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _timestamp(serial: str) -> datetime:
        try:
            return datetime.fromtimestamp(float(serial.rsplit(":", 1)[0]), tz=timezone.utc)
        except (ValueError, OSError, OverflowError):
            return utc_now()
