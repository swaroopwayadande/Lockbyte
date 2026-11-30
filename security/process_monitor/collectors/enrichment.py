"""Best-effort /proc ancestry enrichment shared by collectors."""

from __future__ import annotations

from dataclasses import replace
from typing import Optional, Set, Tuple

try:  # psutil is an explicit runtime dependency; keep imports resilient for tests.
    import psutil
except ImportError:  # pragma: no cover - exercised only on broken installs
    psutil = None  # type: ignore[assignment]

from core.models import AncestryEntry, ProcessSnapshot
from core.util import username_for_uid


def ancestry_for_pid(ppid: Optional[int], max_depth: int = 8) -> Tuple[AncestryEntry, ...]:
    """Walk parent PIDs using psutil and return ancestors, nearest first."""

    if psutil is None or not ppid or ppid <= 0 or max_depth <= 0:
        return ()
    entries = []
    seen: Set[int] = set()
    current = ppid
    for _ in range(max_depth):
        if current in seen or current <= 0:
            break
        seen.add(current)
        try:
            process = psutil.Process(current)
            with process.oneshot():
                uid = process.uids().real if hasattr(process, "uids") else None
                entries.append(
                    AncestryEntry(
                        pid=current,
                        ppid=process.ppid(),
                        comm=process.name() or None,
                        exe=_safe_exe(process),
                        uid=uid,
                        username=username_for_uid(uid) if uid is not None else None,
                    )
                )
                current = process.ppid()
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
            break
    return tuple(entries)


def _safe_exe(process: "psutil.Process") -> Optional[str]:
    try:
        return process.exe() or None
    except (psutil.AccessDenied, psutil.NoSuchProcess, psutil.ZombieProcess, OSError):
        return None


def enrich_snapshot(snapshot: ProcessSnapshot, max_depth: int = 8) -> ProcessSnapshot:
    """Attach ancestry when a collector (notably auditd) did not provide it."""

    if snapshot.ancestry:
        return snapshot
    ancestry = ancestry_for_pid(snapshot.ppid, max_depth=max_depth)
    if not ancestry:
        return snapshot
    return replace(snapshot, ancestry=ancestry)
