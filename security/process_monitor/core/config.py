"""YAML configuration loading and validation.

Configuration errors are deliberately explicit and fail closed: a monitor that
silently ignores a typo in a rule or scope entry is worse than one that refuses
to start.
"""

from __future__ import annotations

import os
import stat
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

import yaml

from core.severity import Severity, parse_severity


class ConfigError(Exception):
    """Raised when a configuration file is missing or invalid."""


@dataclass(frozen=True)
class AuditdConfig:
    log_path: Path
    start_at_end: bool
    audit_keys: Tuple[str, ...]
    emit_grace_seconds: float
    retry_seconds: float
    max_pending_events: int


@dataclass(frozen=True)
class PsutilConfig:
    poll_interval_seconds: float
    include_existing: bool


@dataclass(frozen=True)
class CollectorConfig:
    mode: str
    auditd: AuditdConfig
    psutil: PsutilConfig


@dataclass(frozen=True)
class ScopeConfig:
    service_names: Tuple[str, ...]
    service_users: Tuple[str, ...]
    service_uids: Tuple[int, ...]
    monitored_pid_files: Tuple[Path, ...]
    lockbyte_paths: Tuple[Path, ...]
    writable_paths: Tuple[Path, ...]
    monitored_pid_refresh_seconds: float


@dataclass(frozen=True)
class AllowlistConfig:
    commands: Tuple[str, ...]


@dataclass(frozen=True)
class SocketConfig:
    enabled: bool
    path: Path
    mode: int
    max_request_bytes: int
    max_limit: int


@dataclass(frozen=True)
class OutputConfig:
    event_log: Path
    max_bytes: int
    backups: int
    recent_events: int
    dedup_window_seconds: float
    dedup_max_entries: int


@dataclass(frozen=True)
class MonitorConfig:
    name: str
    log_level: str
    log_file: Optional[Path]
    pid_file: Path
    ancestry_max_depth: int


@dataclass(frozen=True)
class Config:
    path: Path
    base_dir: Path
    rules_file: Path
    monitor: MonitorConfig
    collector: CollectorConfig
    scope: ScopeConfig
    allowlist: AllowlistConfig
    socket: SocketConfig
    output: OutputConfig


def _mapping(value: Any, label: str) -> Dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ConfigError(f"{label} must be a mapping")
    return value


def _require_mapping(parent: Mapping[str, Any], key: str, label: str) -> Dict[str, Any]:
    return _mapping(parent.get(key), f"{label}.{key}")


def _as_str(mapping: Mapping[str, Any], key: str, default: str, label: str) -> str:
    value = mapping.get(key, default)
    if not isinstance(value, str):
        raise ConfigError(f"{label}.{key} must be a string")
    return value.strip()


def _as_bool(mapping: Mapping[str, Any], key: str, default: bool, label: str) -> bool:
    value = mapping.get(key, default)
    if not isinstance(value, bool):
        raise ConfigError(f"{label}.{key} must be true or false")
    return value


def _as_int(mapping: Mapping[str, Any], key: str, default: int, label: str, minimum: Optional[int] = None) -> int:
    value = mapping.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ConfigError(f"{label}.{key} must be an integer")
    if minimum is not None and value < minimum:
        raise ConfigError(f"{label}.{key} must be >= {minimum}")
    return value


def _as_float(
    mapping: Mapping[str, Any], key: str, default: float, label: str, minimum: Optional[float] = None
) -> float:
    value = mapping.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ConfigError(f"{label}.{key} must be a number")
    result = float(value)
    if minimum is not None and result < minimum:
        raise ConfigError(f"{label}.{key} must be >= {minimum}")
    return result


def _as_str_list(mapping: Mapping[str, Any], key: str, default: Sequence[str], label: str) -> Tuple[str, ...]:
    value = mapping.get(key, list(default))
    if value is None:
        return ()
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise ConfigError(f"{label}.{key} must be a list of strings")
    return tuple(item.strip() for item in value if item.strip())


def _as_int_list(mapping: Mapping[str, Any], key: str, default: Sequence[int], label: str) -> Tuple[int, ...]:
    value = mapping.get(key, list(default))
    if value is None:
        return ()
    if not isinstance(value, list) or any(isinstance(item, bool) or not isinstance(item, int) for item in value):
        raise ConfigError(f"{label}.{key} must be a list of integers")
    if any(item < 0 for item in value):
        raise ConfigError(f"{label}.{key} must not contain negative UIDs")
    return tuple(int(item) for item in value)


def _resolve_path(base: Path, value: str, label: str, expand_user: bool = True) -> Path:
    if not value:
        raise ConfigError(f"{label} must not be empty")
    text = os.path.expanduser(value) if expand_user else value
    candidate = Path(text)
    if not candidate.is_absolute():
        candidate = base / candidate
    try:
        return Path(os.path.realpath(str(candidate)))
    except (OSError, ValueError) as exc:
        raise ConfigError(f"{label} is not a valid path: {value}") from exc


def _parse_socket_mode(value: Any) -> int:
    if isinstance(value, int) and not isinstance(value, bool):
        mode = value
    elif isinstance(value, str):
        text = value.strip()
        try:
            mode = int(text, 8)
        except ValueError as exc:
            raise ConfigError("socket.mode must be an octal string such as '0660'") from exc
    else:
        raise ConfigError("socket.mode must be an octal string such as '0660'")
    if mode < 0 or mode > 0o777:
        raise ConfigError("socket.mode must be between 0000 and 0777")
    return mode


def _validate_log_level(value: str) -> str:
    level = value.upper()
    if level not in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
        raise ConfigError("monitor.log_level must be DEBUG, INFO, WARNING, ERROR, or CRITICAL")
    return level


def _validate_audit_keys(value: Any) -> Tuple[str, ...]:
    if value is None or value == "":
        return ()
    if isinstance(value, str):
        items = [value]
    elif isinstance(value, list) and all(isinstance(item, str) for item in value):
        items = value
    else:
        raise ConfigError("collector.auditd.audit_key must be a string or list of strings")
    return tuple(item.strip() for item in items if item.strip())


def load_config(path: os.PathLike[str] | str) -> Config:
    """Load and validate the YAML configuration at *path*."""

    config_path = Path(path).expanduser()
    try:
        config_path = config_path.resolve(strict=True)
    except OSError as exc:
        raise ConfigError(f"configuration file not found: {path}") from exc
    try:
        raw_text = config_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ConfigError(f"cannot read configuration file {config_path}: {exc}") from exc
    try:
        raw = yaml.safe_load(raw_text)
    except yaml.YAMLError as exc:
        raise ConfigError(f"invalid YAML in {config_path}: {exc}") from exc
    if not isinstance(raw, dict):
        raise ConfigError("configuration root must be a mapping")
    base_dir = config_path.parent

    monitor_raw = _require_mapping(raw, "monitor", "config")
    collector_raw = _require_mapping(raw, "collector", "config")
    scope_raw = _require_mapping(raw, "scope", "config")
    allowlist_raw = _require_mapping(raw, "allowlist", "config")
    socket_raw = _require_mapping(raw, "socket", "config")
    output_raw = _require_mapping(raw, "output", "config")

    mode = _as_str(collector_raw, "mode", "auto", "collector").lower()
    if mode not in {"auto", "auditd", "psutil"}:
        raise ConfigError("collector.mode must be one of: auto, auditd, psutil")

    auditd_raw = _require_mapping(collector_raw, "auditd", "collector")
    auditd = AuditdConfig(
        log_path=_resolve_path(
            base_dir, _as_str(auditd_raw, "log_path", "/var/log/audit/audit.log", "collector.auditd"),
            "collector.auditd.log_path",
        ),
        start_at_end=_as_bool(auditd_raw, "start_at_end", True, "collector.auditd"),
        audit_keys=_validate_audit_keys(auditd_raw.get("audit_key", "")),
        emit_grace_seconds=_as_float(
            auditd_raw, "emit_grace_seconds", 0.25, "collector.auditd", minimum=0.0
        ),
        retry_seconds=_as_float(auditd_raw, "retry_seconds", 5.0, "collector.auditd", minimum=0.1),
        max_pending_events=_as_int(
            auditd_raw, "max_pending_events", 512, "collector.auditd", minimum=1
        ),
    )
    psutil_raw = _require_mapping(collector_raw, "psutil", "collector")
    psutil = PsutilConfig(
        poll_interval_seconds=_as_float(
            psutil_raw, "poll_interval_seconds", 0.5, "collector.psutil", minimum=0.05
        ),
        include_existing=_as_bool(psutil_raw, "include_existing", False, "collector.psutil"),
    )

    rules_value = raw.get("rules_file", "rules/process_rules.yaml")
    if not isinstance(rules_value, str) or not rules_value.strip():
        raise ConfigError("rules_file must be a non-empty string")
    rules_file = _resolve_path(base_dir, rules_value, "rules_file")
    if not rules_file.is_file():
        raise ConfigError(f"rules file does not exist: {rules_file}")

    lockbyte_paths = tuple(
        _resolve_path(base_dir, item, "scope.lockbyte_paths")
        for item in _as_str_list(scope_raw, "lockbyte_paths", (), "scope")
    )
    writable_paths = tuple(
        _resolve_path(base_dir, item, "scope.writable_paths")
        for item in _as_str_list(scope_raw, "writable_paths", (), "scope")
    )
    if not lockbyte_paths and not writable_paths:
        raise ConfigError("scope.lockbyte_paths or scope.writable_paths must contain at least one path")
    # Writable paths are automatically part of the monitored Lockbyte path set.
    combined_paths: List[Path] = []
    for item in lockbyte_paths + writable_paths:
        if item not in combined_paths:
            combined_paths.append(item)

    monitored_pid_files = tuple(
        _resolve_path(base_dir, item, "scope.monitored_pid_files")
        for item in _as_str_list(scope_raw, "monitored_pid_files", (), "scope")
    )
    scope = ScopeConfig(
        service_names=_as_str_list(scope_raw, "service_names", (), "scope"),
        service_users=_as_str_list(scope_raw, "service_users", (), "scope"),
        service_uids=_as_int_list(scope_raw, "service_uids", (), "scope"),
        monitored_pid_files=monitored_pid_files,
        lockbyte_paths=tuple(combined_paths),
        writable_paths=writable_paths,
        monitored_pid_refresh_seconds=_as_float(
            scope_raw, "monitored_pid_refresh_seconds", 10.0, "scope", minimum=1.0
        ),
    )

    allowlist = AllowlistConfig(
        commands=_as_str_list(allowlist_raw, "commands", (), "allowlist")
    )

    socket_path_value = _as_str(socket_raw, "path", "/tmp/lockbyte-process-monitor.sock", "socket")
    socket_cfg = SocketConfig(
        enabled=_as_bool(socket_raw, "enabled", True, "socket"),
        path=_resolve_path(base_dir, socket_path_value, "socket.path", expand_user=False),
        mode=_parse_socket_mode(socket_raw.get("mode", "0660")),
        max_request_bytes=_as_int(
            socket_raw, "max_request_bytes", 65536, "socket", minimum=1024
        ),
        max_limit=_as_int(socket_raw, "max_limit", 1000, "socket", minimum=1),
    )
    socket_text = str(socket_cfg.path)
    if len(socket_text.encode("utf-8")) > 100:
        raise ConfigError("socket.path is too long for a Unix domain socket (maximum about 100 bytes)")

    event_log = _resolve_path(
        base_dir, _as_str(output_raw, "event_log", "logs/process-events.jsonl", "output"),
        "output.event_log",
    )
    output = OutputConfig(
        event_log=event_log,
        max_bytes=_as_int(output_raw, "max_bytes", 10 * 1024 * 1024, "output", minimum=0),
        backups=_as_int(output_raw, "backups", 5, "output", minimum=0),
        recent_events=_as_int(output_raw, "recent_events", 500, "output", minimum=1),
        dedup_window_seconds=_as_float(
            output_raw, "dedup_window_seconds", 30.0, "output", minimum=0.0
        ),
        dedup_max_entries=_as_int(
            output_raw, "dedup_max_entries", 4096, "output", minimum=1
        ),
    )
    if output.max_bytes > 0 and output.max_bytes < 256:
        raise ConfigError("output.max_bytes must be 0 (disabled) or at least 256")

    pid_file = _resolve_path(
        base_dir, _as_str(monitor_raw, "pid_file", "/tmp/lockbyte-process-monitor.pid", "monitor"),
        "monitor.pid_file",
    )
    log_file_value = monitor_raw.get("log_file")
    if log_file_value is None:
        log_file_value = "logs/monitor.log"
    if not isinstance(log_file_value, str):
        raise ConfigError("monitor.log_file must be a string or null")
    log_file = _resolve_path(base_dir, log_file_value, "monitor.log_file") if log_file_value.strip() else None

    monitor = MonitorConfig(
        name=_as_str(monitor_raw, "name", "lockbyte-process-monitor", "monitor"),
        log_level=_validate_log_level(
            _as_str(monitor_raw, "log_level", "INFO", "monitor")
        ),
        log_file=log_file,
        pid_file=pid_file,
        ancestry_max_depth=_as_int(monitor_raw, "ancestry_max_depth", 8, "monitor", minimum=1),
    )
    if monitor.pid_file == output.event_log:
        raise ConfigError("monitor.pid_file and output.event_log must be different files")

    return Config(
        path=config_path,
        base_dir=base_dir,
        rules_file=rules_file,
        monitor=monitor,
        collector=CollectorConfig(mode=mode, auditd=auditd, psutil=psutil),
        scope=scope,
        allowlist=allowlist,
        socket=socket_cfg,
        output=output,
    )


def load_rule_severity(value: Any) -> Severity:
    """Small wrapper so callers get a ConfigError instead of ValueError."""

    try:
        return parse_severity(value)
    except ValueError as exc:
        raise ConfigError(str(exc)) from exc
