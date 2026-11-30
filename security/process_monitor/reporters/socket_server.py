"""Local Unix-domain socket API for the process monitor.

Only newline-delimited JSON commands are accepted. No TCP listener is opened.
"""

import json
import os
import socket
import threading
from typing import Callable, Dict


class MonitorSocket:
    def __init__(self, path: str, dispatch: Callable[[Dict], Dict]):
        self.path = path
        self.dispatch = dispatch
        self.server = None

    def start(self) -> None:
        parent = os.path.dirname(self.path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        if os.path.exists(self.path):
            os.unlink(self.path)
        self.server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.server.bind(self.path)
        os.chmod(self.path, 0o600)
        self.server.listen(16)
        self.server.settimeout(0.5)
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self) -> None:
        while self.server is not None:
            try:
                conn, _ = self.server.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            threading.Thread(target=self._handle, args=(conn,), daemon=True).start()

    def _handle(self, conn: socket.socket) -> None:
        try:
            conn.settimeout(5)
            data = b""
            while b"\n" not in data and len(data) < 8192:
                chunk = conn.recv(1024)
                if not chunk:
                    break
                data += chunk
            line = data.split(b"\n", 1)[0].decode("utf-8", "replace")
            request = json.loads(line) if line.strip() else {}
            response = self.dispatch(request)
        except Exception as error:
            response = {"ok": False, "error": str(error)}
        try:
            conn.sendall((json.dumps(response, sort_keys=True, default=str) + "\n").encode("utf-8"))
        finally:
            conn.close()

    def stop(self) -> None:
        if self.server:
            self.server.close()
            self.server = None
        try:
            os.unlink(self.path)
        except OSError:
            pass
