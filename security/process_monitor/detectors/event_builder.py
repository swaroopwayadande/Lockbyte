"""Conversion of a detection and process snapshot into the output event schema."""

from __future__ import annotations

import uuid
from typing import Any, Dict

from core.models import Detection, ProcessSnapshot, ScopeResult
from core.util import iso8601_utc, username_for_uid
from detectors.redaction import redact_argv


class EventBuilder:
    """Build JSON-serialisable event dictionaries with redacted arguments."""

    def build(
        self,
        snapshot: ProcessSnapshot,
        detection: Detection,
        scope: ScopeResult,
    ) -> Dict[str, Any]:
        username = snapshot.username
        if username is None and snapshot.uid is not None:
            username = username_for_uid(snapshot.uid)
        return {
            "event_id": str(uuid.uuid4()),
            "timestamp": iso8601_utc(snapshot.timestamp),
            "pid": snapshot.pid,
            "ppid": snapshot.ppid,
            "uid": snapshot.uid,
            "username": username,
            "exe": snapshot.exe,
            "argv": list(redact_argv(snapshot.argv)),
            "parent_exe": snapshot.parent_exe,
            "cwd": snapshot.cwd,
            "ancestry": [entry.to_dict() for entry in snapshot.ancestry],
            "from_lockbyte_path": bool(scope.from_lockbyte_path),
            "related_file_id": scope.related_file_id,
            "risk_level": detection.severity.value,
            "detection_reason": detection.reason,
            "rule_id": detection.rule_id,
            "collector": snapshot.collector,
            "comm": snapshot.comm,
        }
