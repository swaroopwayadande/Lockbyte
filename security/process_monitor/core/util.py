"""Small, dependency-light helpers shared across the monitor."""

from __future__ import annotations

import functools
import hashlib
import os
import pwd
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Optional, Sequence, Tuple

_HEX_FILE_ID_RE = re.compile(r"(?<![0-9a-fA-F])([0-9a-fA-F]{24}|[0-9a-fA-F]{32})(?![0-9a-fA-F])")


def iso8601_utc(value: datetime) -> str:
    """Format a datetime as an ISO-8601 UTC string ending in ``Z``."""

    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    value = value.astimezone(timezone.utc)
    return value.isoformat(timespec="microseconds").replace("+00:00", "Z")


@functools.lru_cache(maxsize=4096)
def username_for_uid(uid: int) -> Optional[str]:
    """Resolve a UID to a name, returning None when the host has no entry."""

    try:
        return pwd.getpwuid(int(uid)).pw_name
    except (KeyError, OverflowError, ValueError):
        return None


def command_basename(value: Optional[str]) -> Optional[str]:
    """Return a comparable command name for an executable or argv[0]."""

    if not value:
        return None
    text = str(value).strip()
    if not text or text in {"(null)", "-", "?"}:
        return None
    # psutil may append this marker when /proc/<pid>/exe points to a deleted file.
    text = re.sub(r"\s+\(deleted\)$", "", text)
    if "/" in text:
        text = text.rstrip("/").rsplit("/", 1)[-1]
    return text or None


def normalize_path(value: Optional[str], base: Optional[str] = None) -> Optional[str]:
    """Return a normalized, symlink-resolved absolute path when possible.

    Relative values are resolved against *base* (typically the process cwd).
    Paths that cannot be interpreted are returned as None rather than guessed.
    """

    if not value:
        return None
    text = str(value).strip()
    if not text or text in {"(null)", "-", "?"}:
        return None
    # Auditd may emit "(null)" for inaccessible fields.
    if "\x00" in text:
        text = text.replace("\x00", "")
    if not os.path.isabs(text):
        if not base:
            return None
        text = os.path.join(base, text)
    try:
        resolved = os.path.realpath(os.path.abspath(text))
    except (OSError, ValueError):
        return None
    return resolved or None


def path_within(path: Optional[str], root: Optional[str]) -> bool:
    """True when *path* equals *root* or lies below it, respecting components."""

    if not path or not root:
        return False
    path = path.rstrip("/") or "/"
    root = root.rstrip("/") or "/"
    if root == "/":
        return path.startswith("/")
    return path == root or path.startswith(root + "/")


def path_like_argv_items(argv: Sequence[str]) -> Tuple[str, ...]:
    """Yield argv values that plausibly name filesystem paths.

    Only absolute paths and explicitly relative paths are considered. This
    intentionally avoids treating arbitrary options or URLs as file paths.
    """

    paths = []
    for item in argv:
        if not isinstance(item, str):
            continue
        candidate = item
        if candidate.startswith("--") and "=" in candidate:
            candidate = candidate.split("=", 1)[1]
        elif candidate.startswith("-") and "=" in candidate:
            candidate = candidate.split("=", 1)[1]
        if candidate.startswith("/") or candidate.startswith("./") or candidate.startswith("../"):
            paths.append(candidate)
    return tuple(paths)


def related_file_id(paths: Iterable[Optional[str]]) -> Optional[str]:
    """Best-effort extraction of a 24/32-hex Lockbyte file identifier."""

    for value in paths:
        if not value:
            continue
        for part in str(value).split(os.sep):
            match = _HEX_FILE_ID_RE.search(part)
            if match:
                return match.group(1).lower()
    return None


def stable_hash(parts: Iterable[str]) -> str:
    digest = hashlib.sha256()
    for part in parts:
        digest.update(part.encode("utf-8", errors="replace"))
        digest.update(b"\x00")
    return digest.hexdigest()


def read_pid_from_file(path: Path) -> Optional[int]:
    """Read the first integer from a PID file; return None on any problem."""

    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    match = re.search(r"-?\d+", text)
    if not match:
        return None
    try:
        pid = int(match.group(0))
    except ValueError:
        return None
    return pid if pid > 0 else None


def pid_is_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def read_proc_cmdline(pid: int) -> Optional[Tuple[str, ...]]:
    try:
        data = Path(f"/proc/{pid}/cmdline").read_bytes()
    except OSError:
        return None
    args = tuple(part.decode("utf-8", errors="replace") for part in data.split(b"\x00") if part)
    return args or None
