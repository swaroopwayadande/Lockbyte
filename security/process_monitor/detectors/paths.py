"""Path classification for Lockbyte storage and writable scratch directories."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional, Sequence, Tuple

from core.models import ProcessSnapshot
from core.util import (
    command_basename,
    normalize_path,
    path_like_argv_items,
    path_within,
    related_file_id,
)


@dataclass(frozen=True)
class PathMatch:
    path: str
    root: str
    writable: bool


class PathClassifier:
    """Map a filesystem path to its configured Lockbyte root."""

    def __init__(self, lockbyte_paths: Sequence[Path], writable_paths: Sequence[Path]) -> None:
        self._roots = tuple(self._normalise(root) for root in lockbyte_paths)
        self._writable_roots = tuple(self._normalise(root) for root in writable_paths)

    @staticmethod
    def _normalise(value: Path | str) -> str:
        text = os.path.realpath(str(value))
        return text.rstrip("/") or "/"

    @property
    def roots(self) -> Tuple[str, ...]:
        return self._roots

    @property
    def writable_roots(self) -> Tuple[str, ...]:
        return self._writable_roots

    def classify(self, path: Optional[str], cwd: Optional[str] = None) -> Optional[PathMatch]:
        normalized = self.clean_exe(path) if path else None
        if path and normalized is not None:
            normalized = normalize_path(normalized, cwd)
        if not normalized:
            return None
        for root in self._roots:
            if path_within(normalized, root):
                writable = any(
                    path_within(normalized, writable_root)
                    for writable_root in self._writable_roots
                )
                return PathMatch(path=normalized, root=root, writable=writable)
        return None

    @staticmethod
    def clean_exe(value: Optional[str]) -> Optional[str]:
        if not value:
            return None
        # psutil annotates deleted executables; strip the annotation for matching.
        if value.endswith(" (deleted)"):
            return value[: -len(" (deleted)")]
        return value

    def resolve_executable(self, snapshot: ProcessSnapshot) -> Optional[str]:
        """Resolve the best available executable path for a snapshot."""

        exe = normalize_path(self.clean_exe(snapshot.exe))
        if exe:
            return exe
        if not snapshot.argv:
            return None
        argv0 = snapshot.argv[0]
        if not argv0:
            return None
        if os.path.isabs(argv0):
            return normalize_path(argv0)
        if "/" in argv0:
            return normalize_path(argv0, snapshot.cwd)
        return None

    def argv_paths(self, snapshot: ProcessSnapshot) -> Tuple[str, ...]:
        paths = []
        for item in path_like_argv_items(snapshot.argv):
            normalized = normalize_path(item, snapshot.cwd)
            if normalized:
                paths.append(normalized)
        return tuple(paths)

    def associated_paths(self, snapshot: ProcessSnapshot) -> Tuple[str, ...]:
        """Return Lockbyte-associated paths from exe, cwd, and path-like args."""

        candidates = []
        for value in (snapshot.cwd, snapshot.exe):
            normalized = normalize_path(self.clean_exe(value))
            if normalized:
                candidates.append(normalized)
        candidates.extend(self.argv_paths(snapshot))
        seen = []
        for candidate in candidates:
            if candidate not in seen and self.classify(candidate) is not None:
                seen.append(candidate)
        return tuple(seen)

    def file_id(self, snapshot: ProcessSnapshot) -> Optional[str]:
        return related_file_id(self.associated_paths(snapshot))

    def any_match(self, paths: Iterable[Optional[str]], cwd: Optional[str] = None) -> Optional[PathMatch]:
        for value in paths:
            match = self.classify(value, cwd)
            if match:
                return match
        return None


def executable_command(snapshot: ProcessSnapshot, classifier: PathClassifier) -> Optional[str]:
    """Return the most reliable command basename for rule matching."""

    for candidate in (
        command_basename(snapshot.exe),
        command_basename(snapshot.argv[0] if snapshot.argv else None),
        command_basename(snapshot.comm),
    ):
        if candidate:
            return candidate
    resolved = classifier.resolve_executable(snapshot)
    return command_basename(resolved)
