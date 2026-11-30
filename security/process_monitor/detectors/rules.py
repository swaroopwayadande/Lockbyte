"""Configurable process-execution detection rules."""

from typing import Any, Dict, List

SEVERITY_ORDER = {"INFO": 0, "LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}


def _name(path: str) -> str:
    return (path or "").rsplit("/", 1)[-1].lower()


def matches(condition: Dict[str, Any], event: Dict[str, Any]) -> bool:
    if not condition:
        return True
    exe = event.get("exe") or ""
    argv = event.get("argv") or []
    interpreter = _name(str(argv[0])) if argv else ""
    exe_name = str(event.get("exe_name") or "").lower() or _name(exe) or interpreter
    parent_name = _name(event.get("parent_exe") or "") or str(event.get("parent_name") or "").lower()

    if "exe_names" in condition and exe_name not in [str(x).lower() for x in condition["exe_names"]]:
        return False
    if "exclude_exe_names" in condition and exe_name in [str(x).lower() for x in condition["exclude_exe_names"]]:
        return False
    if "parent_names" in condition and parent_name not in [str(x).lower() for x in condition["parent_names"]]:
        return False
    if "from_monitored_path" in condition and bool(event.get("from_monitored_path")) != bool(condition["from_monitored_path"]):
        return False
    if "executable_file" in condition and bool(event.get("executable_file")) != bool(condition["executable_file"]):
        return False
    if "usernames" in condition and event.get("username") not in condition["usernames"]:
        return False
    if "uids" in condition and event.get("uid") not in condition["uids"]:
        return False
    if "argv_contains" in condition:
        argv = " ".join(str(x) for x in event.get("argv", []))
        if str(condition["argv_contains"]).lower() not in argv.lower():
            return False
    return True


def evaluate(event: Dict[str, Any], rules: List[Dict[str, Any]], min_severity: str = "INFO"):
    """Return the highest-severity matching rule for an event (or None)."""
    threshold = SEVERITY_ORDER.get(str(min_severity).upper(), 0)
    best = None
    for rule in rules:
        if not rule.get("enabled", True):
            continue
        if not matches(rule.get("match") or {}, event):
            continue
        severity = str(rule.get("severity") or "INFO").upper()
        if SEVERITY_ORDER.get(severity, 0) < threshold:
            continue
        if best is None or SEVERITY_ORDER.get(severity, 0) > SEVERITY_ORDER.get(best["severity"], 0):
            best = {
                "rule_id": rule.get("id"),
                "description": rule.get("description"),
                "severity": severity,
                "detection_reason": rule.get("description") or f"Matched rule {rule.get('id')}",
            }
    return best
