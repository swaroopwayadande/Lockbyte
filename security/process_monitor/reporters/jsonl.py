"""Structured JSONL event log with size-based rotation."""

import json
import os
from typing import Dict, List


class JsonlReporter:
    def __init__(self, path: str, max_bytes: int = 10 * 1024 * 1024, backups: int = 3):
        self.path = path
        self.max_bytes = max_bytes
        self.backups = backups

    def write(self, event: Dict) -> None:
        parent = os.path.dirname(self.path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        if os.path.exists(self.path) and os.path.getsize(self.path) >= self.max_bytes:
            self.rotate()
        with open(self.path, "a", encoding="utf-8") as handle:
            handle.write(json.dumps(event, sort_keys=True, default=str) + "\n")

    def rotate(self) -> None:
        for index in range(self.backups - 1, 0, -1):
            source = f"{self.path}.{index}"
            target = f"{self.path}.{index + 1}"
            if os.path.exists(source):
                os.replace(source, target)
        if os.path.exists(self.path):
            os.replace(self.path, f"{self.path}.1")

    def read(self, limit: int = 50) -> List[Dict]:
        if not os.path.exists(self.path):
            return []
        with open(self.path, "r", encoding="utf-8", errors="replace") as handle:
            lines = handle.readlines()[-limit:]
        result = []
        for line in lines:
            try:
                result.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        return result
