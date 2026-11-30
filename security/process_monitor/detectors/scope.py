"""Narrow scope evaluation for Lockbyte-relevant process execution."""

from __future__ import annotations

import pwd
import threading
import time
from pathlib import Path
from typing import Iterable, List, Optional, Sequence, Set, Tuple

from core.config import ScopeConfig
from core.models import AncestryEntry, ProcessSnapshot, ScopeResult
from core.util import (
    command_basename,
    normalize_path,
    path_within,
    read_pid_from_file,
    username_for_uid,
)
from detectors.paths import PathClassifier


class ScopeEvaluator:
    """Decide whether an execution is attributable to Lockbyte.

    Scope is intentionally not host-wide. A process must match a configured
    service name/user/UID, be a descendant of a monitored PID or service, or
    touch a configured Lockbyte path.
    """

    def __init__(
        self,
        config: ScopeConfig,
        classifier: PathClassifier,
        clock=time.monotonic,
    ) -> None:
        self._config = config
        self._classifier = classifier
        self._clock = clock
        self._service_names = {name.lower() for name in config.service_names}
        self._service_users = set(config.service_users)
        self._service_uids = set(config.service_uids)
        for username in list(self._service_users):
            try:
                self._service_uids.add(pwd.getpwnam(username).pw_uid)
            except KeyError:
                # Unknown users are still compared by name; validation is not
                # fatal because accounts may be created after configuration.
                pass
        self._monitored_pids: Set[int] = set()
        self._pid_lock = threading.Lock()
        self._last_pid_refresh = 0.0
        self.refresh_monitored_pids(force=True)

    def refresh_monitored_pids(self, force: bool = False) -> None:
        now = self._clock()
        with self._pid_lock:
            if not force and now - self._last_pid_refresh < self._config.monitored_pid_refresh_seconds:
                return
            pids: Set[int] = set()
            for path in self._config.monitored_pid_files:
                pid = read_pid_from_file(Path(path))
                if pid:
                    pids.add(pid)
            self._monitored_pids = pids
            self._last_pid_refresh = now

    @property
    def monitored_pids(self) -> Set[int]:
        with self._pid_lock:
            return set(self._monitored_pids)

    def _name_matches_service(self, *values: Optional[str]) -> Optional[str]:
        for value in values:
            name = command_basename(value)
            if name and name.lower() in self._service_names:
                return name
        return None

    def _user_matches_service(self, uid: Optional[int], username: Optional[str]) -> Optional[str]:
        if uid is not None and uid in self._service_uids:
            return f"uid:{uid}"
        if username and username in self._service_users:
            return f"user:{username}"
        return None

    def evaluate(self, snapshot: ProcessSnapshot) -> ScopeResult:
        self.refresh_monitored_pids()
        monitored = self.monitored_pids
        reasons: List[str] = []

        service_match = False
        monitored_pid_match = False
        descendant = False
        service_depth: Optional[int] = None
        nearest_ancestor_uid: Optional[int] = None

        service_name = self._name_matches_service(snapshot.comm, snapshot.exe)
        if service_name:
            service_match = True
            reasons.append(f"service-name:{service_name}")
        elif snapshot.argv:
            service_name = self._name_matches_service(snapshot.argv[0])
            if service_name:
                service_match = True
                reasons.append(f"service-name:{service_name}")

        user_match = self._user_matches_service(snapshot.uid, snapshot.username)
        if user_match:
            service_match = True
            reasons.append(f"service-{user_match}")

        if snapshot.pid in monitored:
            monitored_pid_match = True
            service_match = True
            reasons.append(f"monitored-pid:{snapshot.pid}")

        if snapshot.ppid in monitored and snapshot.ppid not in {entry.pid for entry in snapshot.ancestry}:
            descendant = True
            service_depth = 1
            reasons.append(f"child-of-monitored-pid:{snapshot.ppid}")

        for depth, entry in enumerate(snapshot.ancestry, start=1):
            ancestor_name = self._name_matches_service(entry.comm, entry.exe)
            ancestor_user = self._user_matches_service(entry.uid, entry.username)
            if entry.pid in monitored:
                if not descendant:
                    descendant = True
                    service_depth = depth
                    nearest_ancestor_uid = entry.uid
                    reasons.append(f"descendant-of-monitored-pid:{entry.pid}")
                continue
            if ancestor_name or ancestor_user:
                if not descendant:
                    descendant = True
                    service_depth = depth
                    nearest_ancestor_uid = entry.uid
                    label = ancestor_name or ancestor_user or f"pid:{entry.pid}"
                    reasons.append(f"descendant-of-service:{label}")

        effective_exe = self._classifier.resolve_executable(snapshot)
        exe_match = self._classifier.classify(effective_exe)
        cwd_match = self._classifier.classify(snapshot.cwd)
        argv_paths = self._classifier.argv_paths(snapshot)
        argv_matches = [match for match in (self._classifier.classify(p) for p in argv_paths) if match]

        path_match = bool(exe_match or cwd_match or argv_matches)
        if path_match:
            first_match = exe_match or cwd_match or argv_matches[0]
            reasons.append(f"lockbyte-path:{first_match.root}")
        if exe_match:
            reasons.append(f"executable-path:{exe_match.root}")
        if cwd_match:
            reasons.append(f"cwd-path:{cwd_match.root}")
        if argv_matches:
            reasons.append(f"argv-path:{argv_matches[0].root}")

        # Deduplicate reason labels while preserving order.
        unique_reasons = tuple(dict.fromkeys(reasons))
        in_scope = bool(service_match or monitored_pid_match or descendant or path_match)

        return ScopeResult(
            in_scope=in_scope,
            reasons=unique_reasons,
            service_match=service_match,
            monitored_pid_match=monitored_pid_match,
            descendant_of_service=descendant,
            service_ancestor_depth=service_depth,
            nearest_service_ancestor_uid=nearest_ancestor_uid,
            path_match=path_match,
            from_lockbyte_path=path_match,
            executable_under_writable=bool(exe_match and exe_match.writable),
            cwd_under_writable=bool(cwd_match and cwd_match.writable),
            writable_argv_path=any(match.writable for match in argv_matches),
            effective_exe=effective_exe,
            related_file_id=self._classifier.file_id(snapshot),
        )
