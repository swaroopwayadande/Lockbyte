"""Redact sensitive command-line arguments before logging process events."""

import re
from typing import List

SECRET_KEYS = (
    "password", "passwd", "pass", "pwd", "token", "secret", "key",
    "authorization", "cookie", "session", "credential", "p",
)

_FLAGS = "|".join(re.escape(k) for k in SECRET_KEYS)
_SENSITIVE_FLAG = re.compile(
    rf"(?P<flag>--?(?:{_FLAGS})[\w-]*)(?P<sep>[=: ]+)(?P<value>[^\s]+)",
    re.IGNORECASE,
)
_ENV_FLAGS = "|".join(k.upper() for k in SECRET_KEYS if k != "p")
_ENV_SECRET = re.compile(
    rf"(?P<key>\b[A-Z0-9_]*(?:{_ENV_FLAGS})[A-Z0-9_]*)=(?P<value>[^\s]+)",
    re.IGNORECASE,
)
_BEARER = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+")


def redact_argv(argv: List[str]) -> List[str]:
    """Return a copy of argv with common secret values replaced."""
    result = []
    for raw in argv or []:
        value = str(raw)
        value = _SENSITIVE_FLAG.sub(lambda m: f"{m.group('flag')}{m.group('sep')}[REDACTED]", value)
        value = _ENV_SECRET.sub(lambda m: f"{m.group('key')}=[REDACTED]", value)
        value = _BEARER.sub("Bearer [REDACTED]", value)
        result.append(value[:2000])
    return result
