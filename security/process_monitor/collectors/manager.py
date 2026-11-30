"""Collector selection with explicit auto/auditd/psutil semantics."""

from __future__ import annotations

import logging
from typing import Callable, Tuple

from collectors.auditd import AuditdCollector, probe_audit_log
from collectors.base import BaseCollector
from collectors.psutil_collector import PsutilCollector
from core.config import Config
from core.models import ProcessSnapshot

LOGGER = logging.getLogger(__name__)


def build_collector(
    config: Config, on_snapshot: Callable[[ProcessSnapshot], None]
) -> BaseCollector:
    """Build the configured collector.

    ``auto`` prefers auditd only when the configured log is readable right now;
    otherwise it falls back to psutil. Explicit ``auditd`` mode keeps retrying a
    missing/unreadable log and reports degraded health rather than crashing.
    """

    mode = config.collector.mode
    if mode == "psutil":
        collector = PsutilCollector(
            on_snapshot,
            config.collector.psutil,
            ancestry_max_depth=config.monitor.ancestry_max_depth,
        )
        collector.selection_reason = "configured psutil polling collector"
        return collector

    readable, reason = probe_audit_log(config.collector.auditd.log_path)
    if mode == "auditd":
        collector = AuditdCollector(
            on_snapshot,
            config.collector.auditd,
            ancestry_max_depth=config.monitor.ancestry_max_depth,
        )
        collector.selection_reason = reason
        return collector

    if readable:
        collector = AuditdCollector(
            on_snapshot,
            config.collector.auditd,
            ancestry_max_depth=config.monitor.ancestry_max_depth,
        )
        collector.selection_reason = f"auto selected auditd: {reason}"
        return collector

    collector = PsutilCollector(
        on_snapshot,
        config.collector.psutil,
        ancestry_max_depth=config.monitor.ancestry_max_depth,
    )
    collector.selection_reason = f"auto fallback to psutil: {reason}"
    LOGGER.warning("auditd unavailable (%s); using psutil polling fallback", reason)
    return collector
