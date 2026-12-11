"""SSH reverse tunnel via native ssh subprocess + remote Caddy configuration."""
import io
import logging
import os
import subprocess
import tempfile
import threading
import time
from dataclasses import dataclass

import paramiko

log = logging.getLogger(__name__)

_PHISH_HOST = "phish-server"
_PHISH_PORT = 8080
_MONITOR_INTERVAL = 10


@dataclass
class TunnelConfig:
    ssh_host: str
    ssh_port: int
    ssh_user: str
    private_key_pem: str  # decrypted PEM string
    remote_port: int
    domain: str


def _load_pkey(pem: str) -> paramiko.PKey:
    for cls in (paramiko.RSAKey, paramiko.ECDSAKey, paramiko.Ed25519Key):
        try:
            return cls.from_private_key(io.StringIO(pem))
        except Exception:
            continue
    raise ValueError("无法解析 SSH 私钥")


class TunnelManager:
    def __init__(self):
        self._cfg: TunnelConfig | None = None
        self._proc: subprocess.Popen | None = None
        self._keyfile: str | None = None
        self._active = False
        self._caddy_ok = False
        self._error = ""
        self._reconnect_count = 0
        self._last_reconnect_at: float | None = None
        self._started_at: float | None = None
        self._lock = threading.Lock()

    @property
    def running(self) -> bool:
        return self._active and self._proc is not None and self._proc.poll() is None

    def start(self, cfg: TunnelConfig) -> None:
        with self._lock:
            self._stop_proc()
            self._cfg = cfg
            self._caddy_ok = False
            self._error = ""
            try:
                self._setup_remote(cfg)
                self._start_proc(cfg)
                self._active = True
                self._started_at = time.time()
                self._reconnect_count = 0
                threading.Thread(target=self._monitor_loop, daemon=True).start()
            except Exception as e:
                self._error = str(e)
                self._stop_proc()
                raise

    def stop(self) -> None:
        with self._lock:
            self._active = False
            self._caddy_ok = False
            self._started_at = None
            self._stop_proc()

    def status(self) -> dict:
        import datetime
        url = f"https://{self._cfg.domain}" if self._cfg else ""
        uptime = int(time.time() - self._started_at) if self._started_at and self.running else 0
        last_reconnect = (
            datetime.datetime.fromtimestamp(self._last_reconnect_at).strftime("%H:%M:%S")
            if self._last_reconnect_at else None
        )
        return {
            "running": self.running,
            "url": url,
            "error": self._error,
            "uptime_seconds": uptime,
            "reconnect_count": self._reconnect_count,
            "last_reconnect_at": last_reconnect,
        }

    # ── internal ──────────────────────────────────────────────────────────────

    def _write_keyfile(self, pem: str) -> str:
        """Write PEM to a temp file with mode 600, return path."""
        fd, path = tempfile.mkstemp(prefix="tunnel_key_")
        try:
            os.write(fd, pem.encode())
        finally:
            os.close(fd)
        os.chmod(path, 0o600)
        return path

    def _cleanup_keyfile(self):
        if self._keyfile and os.path.exists(self._keyfile):
            os.unlink(self._keyfile)
        self._keyfile = None

    def _stop_proc(self):
        if self._proc and self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self._proc.kill()
        self._proc = None
        self._cleanup_keyfile()

    def _setup_remote(self, cfg: TunnelConfig):
        """Release stale port, write Caddy config via paramiko (one-shot connection)."""
        import io as _io
        pkey = _load_pkey(cfg.private_key_pem)
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(
            cfg.ssh_host, port=cfg.ssh_port, username=cfg.ssh_user,
            pkey=pkey, timeout=15, banner_timeout=15,
        )
        try:
            def run(cmd):
                _, out, err = client.exec_command(cmd)
                out.channel.recv_exit_status()
                return (out.read() + err.read()).decode(errors="replace")

            # Release stale port
            run(f"fuser -k {cfg.remote_port}/tcp 2>/dev/null; sleep 1")

            if self._caddy_ok:
                log.info("tunnel: skipping Caddy setup (already configured)")
                return

            run("mkdir -p /etc/caddy/conf.d")
            snippet = f"{cfg.domain} {{\n    reverse_proxy 127.0.0.1:{cfg.remote_port}\n}}\n"
            sftp = client.open_sftp()
            try:
                with sftp.open("/etc/caddy/conf.d/phishguard.conf", "wb") as f:
                    f.write(snippet.encode())
            finally:
                sftp.close()

            existing = run("cat /etc/caddy/Caddyfile 2>/dev/null || echo ''")
            if "import conf.d" not in existing:
                run("printf '\\nimport conf.d/*\\n' >> /etc/caddy/Caddyfile")

            out = run(
                "caddy reload --config /etc/caddy/Caddyfile 2>&1"
                " || systemctl reload caddy 2>&1"
                " || systemctl start caddy 2>&1"
            )
            log.info("tunnel: caddy configured for %s → 127.0.0.1:%d", cfg.domain, cfg.remote_port)
            self._caddy_ok = True
        finally:
            client.close()

    def _start_proc(self, cfg: TunnelConfig):
        self._cleanup_keyfile()
        keyfile = self._write_keyfile(cfg.private_key_pem)
        self._keyfile = keyfile

        cmd = [
            "ssh", "-N",
            "-o", "StrictHostKeyChecking=no",
            "-o", "UserKnownHostsFile=/dev/null",
            "-o", "ServerAliveInterval=30",
            "-o", "ServerAliveCountMax=3",
            "-o", "ExitOnForwardFailure=yes",
            "-o", "BatchMode=yes",
            "-i", keyfile,
            "-p", str(cfg.ssh_port),
            "-R", f"127.0.0.1:{cfg.remote_port}:{_PHISH_HOST}:{_PHISH_PORT}",
            f"{cfg.ssh_user}@{cfg.ssh_host}",
        ]
        self._proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        # Give ssh a moment to connect and bind the port
        time.sleep(2)
        if self._proc.poll() is not None:
            err = self._proc.stderr.read().decode(errors="replace")
            raise RuntimeError(f"ssh 进程启动失败：{err.strip()}")

        log.info("tunnel: ssh pid=%d forwarding 127.0.0.1:%d → %s:%d",
                 self._proc.pid, cfg.remote_port, _PHISH_HOST, _PHISH_PORT)

    def _monitor_loop(self):
        backoff = 5
        while self._active:
            time.sleep(_MONITOR_INTERVAL)
            if not self._active:
                break
            if self.running:
                backoff = 5
                continue

            err_output = ""
            if self._proc:
                try:
                    err_output = self._proc.stderr.read().decode(errors="replace").strip()
                except Exception:
                    pass

            log.warning("tunnel: ssh process exited (%s), reconnecting in %ds", err_output, backoff)
            time.sleep(backoff)
            if not self._active:
                break

            try:
                with self._lock:
                    if not self._active:
                        break
                    self._stop_proc()
                    self._setup_remote(self._cfg)
                    self._start_proc(self._cfg)
                    self._reconnect_count += 1
                    self._last_reconnect_at = time.time()
                    if self._started_at is None:
                        self._started_at = time.time()
                self._error = ""
                backoff = 5
                log.info("tunnel: reconnected successfully")
            except Exception as e:
                self._error = str(e)
                log.error("tunnel: reconnect failed: %s", e)
                backoff = min(backoff * 2, 60)


tunnel_manager = TunnelManager()
