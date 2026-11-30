"""Unit tests for the Lockbyte process monitor (stdlib unittest, no real malware)."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from collectors.auditd import AuditdCollector, parse_audit_line  # noqa: E402
from detectors.redaction import redact_argv  # noqa: E402
from detectors.rules import evaluate  # noqa: E402
from reporters.jsonl import JsonlReporter  # noqa: E402
import lockbyte_process_monitor as monitor  # noqa: E402

RULES = monitor.load_yaml(Path(__file__).resolve().parents[1] / "rules" / "process_rules.yaml")["rules"]


class AuditdParsingTests(unittest.TestCase):
    def test_execve_correlation(self):
        collector = AuditdCollector("/does/not/exist")
        syscall = 'type=SYSCALL msg=audit(1700000000.123:42): arch=c000003e syscall=59 pid=1234 ppid=9 uid=1000 comm="sh" exe="/bin/sh"'
        execve = 'type=EXECVE msg=audit(1700000000.123:42): argc=2 a0="sh" a1="-c"'
        self.assertIsNone(collector.feed(syscall))
        event = collector.feed(execve)
        self.assertIsNotNone(event)
        self.assertEqual(event["pid"], 1234)
        self.assertEqual(event["exe"], "/bin/sh")
        self.assertEqual(event["argv"], ["sh", "-c"])

    def test_ignores_unrelated_record_types(self):
        self.assertIsNone(parse_audit_line('type=USER_LOGIN msg=audit(1:2): uid=0'))


class RedactionTests(unittest.TestCase):
    def test_sensitive_arguments_are_redacted(self):
        result = redact_argv(["curl", "--password=hunter2", "API_TOKEN=abc123", "Bearer abc.def"])
        joined = " ".join(result)
        self.assertNotIn("hunter2", joined)
        self.assertNotIn("abc123", joined)
        self.assertNotIn("abc.def", joined)
        self.assertIn("[REDACTED]", joined)

    def test_normal_arguments_are_preserved(self):
        self.assertEqual(redact_argv(["ls", "-la", "/tmp"]), ["ls", "-la", "/tmp"])


class RuleTests(unittest.TestCase):
    def test_shell_from_worker_is_high(self):
        event = {"exe": "/bin/bash", "parent_exe": "/usr/bin/node"}
        result = evaluate(event, RULES, "INFO")
        self.assertEqual(result["rule_id"], "SHELL_FROM_LOCKBYTE_WORKER")
        self.assertEqual(result["severity"], "HIGH")

    def test_unrelated_process_gets_only_info(self):
        event = {"exe": "/usr/bin/ls", "parent_exe": "/usr/bin/systemd"}
        result = evaluate(event, RULES, "INFO")
        self.assertEqual(result["rule_id"], "SCOPED_EXECUTION")
        self.assertEqual(result["severity"], "INFO")

    def test_min_severity_filters_info(self):
        event = {"exe": "/usr/bin/ls", "parent_exe": "/usr/bin/systemd"}
        self.assertIsNone(evaluate(event, RULES, "MEDIUM"))


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        config = {
            "collector": "psutil",
            "socket_path": str(Path(self.temp.name) / "monitor.sock"),
            "log_path": str(Path(self.temp.name) / "events.jsonl"),
            "pid_file": str(Path(self.temp.name) / "monitor.pid"),
            "monitored_paths": [self.temp.name],
            "monitored_processes": ["node"],
            "service_accounts": ["lockbyte"],
            "alert_min_severity": "INFO",
            "dedup_window_seconds": 60,
        }
        self.monitor = monitor.ProcessMonitor(config, RULES)

    def tearDown(self):
        self.temp.cleanup()

    def test_scope_and_dedup(self):
        raw = {
            "pid": 4242, "ppid": 9, "uid": 1000, "username": "lockbyte",
            "exe": str(Path(self.temp.name) / "script.py"),
            "argv": ["python3", "script.py"], "cwd": self.temp.name, "collector": "test",
        }
        first = self.monitor.process(raw)
        second = self.monitor.process(raw)
        self.assertIsNotNone(first)
        self.assertIsNone(second, "duplicate event should be suppressed")
        self.assertEqual(first["severity"], "CRITICAL")

    def test_unrelated_process_is_ignored(self):
        raw = {
            "pid": 4243, "ppid": 9, "uid": 1000, "username": "someone",
            "exe": "/usr/bin/ls", "argv": ["ls"], "cwd": "/home/someone", "collector": "test",
        }
        self.assertIsNone(self.monitor.process(raw))

    def test_health_reports_fallback(self):
        health = self.monitor.health()
        self.assertEqual(health["collector"], "psutil")
        self.assertIn("may miss short-lived processes", health["fallback_reason"])

    def test_dispatch_commands(self):
        self.assertEqual(self.monitor.dispatch({"command": "status"})["status"], "running")
        self.assertTrue(self.monitor.dispatch({"command": "health"})["ok"])
        self.assertFalse(self.monitor.dispatch({"command": "nope"})["ok"])


class JsonlTests(unittest.TestCase):
    def test_rotation_and_read(self):
        with tempfile.TemporaryDirectory() as directory:
            path = str(Path(directory) / "events.jsonl")
            reporter = JsonlReporter(path, max_bytes=120, backups=2)
            for i in range(6):
                reporter.write({"n": i, "payload": "x" * 40})
            self.assertTrue(os.path.exists(path))
            self.assertTrue(os.path.exists(path + ".1"))
            self.assertGreaterEqual(len(reporter.read(10)), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
