from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.setting import SystemSetting
from app.services.auth import get_current_user

router = APIRouter(prefix="/settings", tags=["settings"])

_LLM_KEYS = ("openai_api_key", "openai_base_url", "openai_model", "llm_retry_count")
_WEBHOOK_KEYS = ("webhook_url", "webhook_secret")
_PHISH_KEYS = ("phish_base_url",)


class LLMSettings(BaseModel):
    openai_api_key: str = ""
    openai_base_url: str = ""
    openai_model: str = ""
    llm_retry_count: int = 3


class WebhookSettings(BaseModel):
    webhook_url: str = ""
    webhook_secret: str = ""


class PhishSettings(BaseModel):
    phish_base_url: str = ""


async def _set_setting(db: AsyncSession, key: str, value: str):
    row = await db.get(SystemSetting, key)
    if row:
        row.value = value
    else:
        db.add(SystemSetting(key=key, value=value))


@router.get("/")
async def get_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    row = await db.get(SystemSetting, "phish_base_url")
    return {
        "phish_base_url": (row.value if row and row.value else settings.phish_base_url),
        "version": "1.0",
    }


@router.get("/llm", response_model=LLMSettings)
async def get_llm_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_LLM_KEYS))
    )).scalars().all()
    db_vals = {r.key: r.value for r in rows}
    return LLMSettings(
        openai_api_key=db_vals.get("openai_api_key") or settings.openai_api_key,
        openai_base_url=db_vals.get("openai_base_url") or settings.openai_base_url,
        openai_model=db_vals.get("openai_model") or settings.openai_model,
        llm_retry_count=int(db_vals.get("llm_retry_count") or 3),
    )


@router.put("/llm", response_model=LLMSettings)
async def update_llm_settings(
    body: LLMSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    for key in _LLM_KEYS:
        await _set_setting(db, key, str(getattr(body, key)))
    await db.commit()
    return body


@router.post("/llm/test")
async def test_llm_settings(
    body: LLMSettings,
    _=Depends(get_current_user),
):
    import httpx

    api_key = body.openai_api_key
    base_url = body.openai_base_url.rstrip("/")
    model = body.openai_model

    if not api_key or not base_url or not model:
        raise HTTPException(400, "api_key / base_url / model 均不能为空")

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "hi"}],
        "max_tokens": 100,
        "stream": False,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(f"{base_url}/chat/completions", json=payload, headers=headers)
    except httpx.HTTPError as e:
        raise HTTPException(502, f"请求失败: {e}")

    if resp.status_code >= 400:
        raise HTTPException(502, f"LLM 返回 {resp.status_code}: {resp.text[:300]}")

    text_body = resp.text.strip()
    # Some proxies prefix SSE lines; grab the first JSON object robustly.
    if text_body.startswith("data:"):
        import re as _re
        m = _re.search(r"\{.*", text_body, _re.DOTALL)
        text_body = m.group(0) if m else text_body
    try:
        import json as _json
        data, _ = _json.JSONDecoder().raw_decode(text_body)
    except _json.JSONDecodeError as e:
        raise HTTPException(502, f"响应解析失败: {e} — 原始内容: {resp.text[:200]}")

    return {"ok": True, "model": data.get("model", model)}


@router.get("/webhook", response_model=WebhookSettings)
async def get_webhook_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_WEBHOOK_KEYS))
    )).scalars().all()
    db_vals = {r.key: r.value for r in rows}
    return WebhookSettings(
        webhook_url=db_vals.get("webhook_url", ""),
        webhook_secret=db_vals.get("webhook_secret", ""),
    )


@router.put("/webhook", response_model=WebhookSettings)
async def update_webhook_settings(
    body: WebhookSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    for key in _WEBHOOK_KEYS:
        await _set_setting(db, key, getattr(body, key))
    await db.commit()
    return body


@router.post("/webhook/test")
async def test_webhook(
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    import json, hashlib, hmac, time
    import httpx

    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_WEBHOOK_KEYS))
    )).scalars().all()
    db_vals = {r.key: r.value for r in rows}
    url = db_vals.get("webhook_url", "").strip()
    secret = db_vals.get("webhook_secret", "").strip()

    if not url:
        raise HTTPException(400, "Webhook URL 未配置")

    payload = {
        "event": "Test",
        "campaign_id": 0,
        "result_id": 0,
        "rid": "test0000",
        "target_email": "test@example.com",
        "ip": "127.0.0.1",
        "time": "",
        "details": {},
    }
    body_bytes = json.dumps(payload, ensure_ascii=False).encode()
    headers = {"Content-Type": "application/json", "X-PhishGuard-Event": "Test"}
    if secret:
        sig = hmac.new(secret.encode(), body_bytes, hashlib.sha256).hexdigest()
        headers["X-PhishGuard-Signature"] = f"sha256={sig}"

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, content=body_bytes, headers=headers)
    except httpx.HTTPError as e:
        raise HTTPException(502, f"请求失败: {e}")

    return {"ok": True, "status_code": resp.status_code}


@router.get("/phish-url", response_model=PhishSettings)
async def get_phish_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    row = await db.get(SystemSetting, "phish_base_url")
    return PhishSettings(phish_base_url=row.value if row else settings.phish_base_url)


@router.put("/phish-url", response_model=PhishSettings)
async def update_phish_settings(
    body: PhishSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    await _set_setting(db, "phish_base_url", body.phish_base_url.rstrip("/"))
    await db.commit()
    return body


class AuthWhitelist(BaseModel):
    usernames: str = ""  # newline-separated list


@router.get("/auth-whitelist", response_model=AuthWhitelist)
async def get_auth_whitelist(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    row = await db.get(SystemSetting, "auth_whitelist")
    return AuthWhitelist(usernames=row.value if row else "")


@router.put("/auth-whitelist", response_model=AuthWhitelist)
async def update_auth_whitelist(
    body: AuthWhitelist,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    await _set_setting(db, "auth_whitelist", body.usernames)
    await db.commit()
    return body


# ── Rate limit config ────────────────────────────────────────────────────────

_RL_KEYS = ("rl_tracking", "rl_landing", "rl_submit")
_RL_DEFAULTS = {
    "rl_tracking": "100/minute",
    "rl_landing": "30/minute",
    "rl_submit": "10/minute",
}


class RateLimitSettings(BaseModel):
    rl_tracking: str = "100/minute"
    rl_landing: str = "30/minute"
    rl_submit: str = "10/minute"


@router.get("/rate-limits", response_model=RateLimitSettings)
async def get_rate_limits(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_RL_KEYS))
    )).scalars().all()
    vals = {r.key: r.value for r in rows}
    return RateLimitSettings(**{k: vals.get(k, v) for k, v in _RL_DEFAULTS.items()})


@router.put("/rate-limits", response_model=RateLimitSettings)
async def update_rate_limits(
    body: RateLimitSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    for key in _RL_KEYS:
        await _set_setting(db, key, getattr(body, key))
    await db.commit()
    return body


# ── phish-server Health Monitoring ──────────────────────────────────────────

_MON_KEYS = (
    "monitor_health_url", "monitor_interval_minutes",
    "monitor_alert_error_rate", "monitor_alert_rate_limit_rate",
)
_MON_DEFAULTS = {
    "monitor_health_url": "http://phish-server:8080/health",
    "monitor_interval_minutes": "5",
    "monitor_alert_error_rate": "0.1",
    "monitor_alert_rate_limit_rate": "0.2",
}


class MonitorSettings(BaseModel):
    monitor_health_url: str = "http://phish-server:8080/health"
    monitor_interval_minutes: str = "5"
    monitor_alert_error_rate: str = "0.1"
    monitor_alert_rate_limit_rate: str = "0.2"


@router.get("/phish-monitor", response_model=MonitorSettings)
async def get_monitor_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_MON_KEYS))
    )).scalars().all()
    vals = {r.key: r.value for r in rows}
    return MonitorSettings(**{k: vals.get(k, v) for k, v in _MON_DEFAULTS.items()})


@router.put("/phish-monitor", response_model=MonitorSettings)
async def update_monitor_settings(
    body: MonitorSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    for key in _MON_KEYS:
        await _set_setting(db, key, getattr(body, key))
    await db.commit()
    return body


@router.get("/phish-monitor/last-result")
async def get_monitor_last_result(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    import json as _json
    row = await db.get(SystemSetting, "monitor_last_result")
    if not row or not row.value:
        return {"status": "no_data"}
    try:
        return _json.loads(row.value)
    except Exception:
        return {"status": "parse_error"}


@router.post("/phish-monitor/check")
async def trigger_monitor_check(_=Depends(get_current_user)):
    from app.worker.tasks import check_phish_health
    check_phish_health.delay()
    return {"status": "triggered"}


# ── SSH Tunnel ───────────────────────────────────────────────────────────────

_TUNNEL_KEYS = (
    "ssh_host", "ssh_port", "ssh_user", "ssh_private_key",
    "ssh_remote_port", "tunnel_domain", "tunnel_enabled",
)


class TunnelSettings(BaseModel):
    ssh_host: str = ""
    ssh_port: int = 22
    ssh_user: str = ""
    ssh_private_key: str = ""   # masked on GET, plaintext on PUT
    ssh_remote_port: int = 9080
    tunnel_domain: str = ""
    tunnel_enabled: bool = False


def _fernet():
    from cryptography.fernet import Fernet
    return Fernet(settings.fernet_key.encode())


def _encrypt(s: str) -> str:
    return _fernet().encrypt(s.encode()).decode()


def _decrypt(s: str) -> str:
    try:
        return _fernet().decrypt(s.encode()).decode()
    except Exception:
        return ""


async def _load_tunnel_cfg(db: AsyncSession):
    """Return TunnelConfig with decrypted key, or None if not configured."""
    from app.services.tunnel import TunnelConfig
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_TUNNEL_KEYS))
    )).scalars().all()
    v = {r.key: r.value for r in rows}
    host = v.get("ssh_host", "")
    user = v.get("ssh_user", "")
    domain = v.get("tunnel_domain", "")
    key_enc = v.get("ssh_private_key", "")
    if not (host and user and domain and key_enc):
        return None
    return TunnelConfig(
        ssh_host=host,
        ssh_port=int(v.get("ssh_port") or 22),
        ssh_user=user,
        private_key_pem=_decrypt(key_enc),
        remote_port=int(v.get("ssh_remote_port") or 9080),
        domain=domain,
    )


@router.get("/tunnel", response_model=TunnelSettings)
async def get_tunnel_settings(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(SystemSetting).where(SystemSetting.key.in_(_TUNNEL_KEYS))
    )).scalars().all()
    v = {r.key: r.value for r in rows}
    return TunnelSettings(
        ssh_host=v.get("ssh_host", ""),
        ssh_port=int(v.get("ssh_port") or 22),
        ssh_user=v.get("ssh_user", ""),
        ssh_private_key="***" if v.get("ssh_private_key") else "",
        ssh_remote_port=int(v.get("ssh_remote_port") or 9080),
        tunnel_domain=v.get("tunnel_domain", ""),
        tunnel_enabled=v.get("tunnel_enabled") == "1",
    )


@router.put("/tunnel")
async def update_tunnel_settings(
    body: TunnelSettings,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    await _set_setting(db, "ssh_host", body.ssh_host)
    await _set_setting(db, "ssh_port", str(body.ssh_port))
    await _set_setting(db, "ssh_user", body.ssh_user)
    await _set_setting(db, "ssh_remote_port", str(body.ssh_remote_port))
    await _set_setting(db, "tunnel_domain", body.tunnel_domain)
    # Only update private key if a real value is provided (not the "***" mask)
    if body.ssh_private_key and body.ssh_private_key != "***":
        await _set_setting(db, "ssh_private_key", _encrypt(body.ssh_private_key))
    await _set_setting(db, "tunnel_enabled", "1" if body.tunnel_enabled else "0")
    await db.commit()
    return {"ok": True}


@router.post("/tunnel/start")
async def start_tunnel(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    import asyncio
    from app.services.tunnel import tunnel_manager

    cfg = await _load_tunnel_cfg(db)
    if not cfg:
        raise HTTPException(400, "SSH 隧道配置不完整，请先填写并保存主机、用户名、私钥和域名")

    await _set_setting(db, "tunnel_enabled", "1")
    await db.commit()

    loop = asyncio.get_event_loop()
    try:
        await loop.run_in_executor(None, tunnel_manager.start, cfg)
    except Exception as e:
        raise HTTPException(502, f"隧道启动失败：{e}")

    # Auto-update phish_base_url
    await _set_setting(db, "phish_base_url", f"https://{cfg.domain}")
    await db.commit()
    return {"ok": True, "url": f"https://{cfg.domain}"}


@router.post("/tunnel/stop")
async def stop_tunnel(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.services.tunnel import tunnel_manager
    tunnel_manager.stop()
    await _set_setting(db, "tunnel_enabled", "0")
    await db.commit()
    return {"ok": True}


@router.get("/tunnel/status")
async def tunnel_status(_=Depends(get_current_user)):
    from app.services.tunnel import tunnel_manager
    return tunnel_manager.status()


class TunnelInitRequest(BaseModel):
    ssh_host: str
    ssh_port: int = 22
    ssh_user: str
    ssh_password: str


@router.post("/tunnel/init-key")
async def init_tunnel_key(
    body: TunnelInitRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    """Generate Ed25519 key pair, upload public key to remote, store encrypted private key."""
    import asyncio, io
    import paramiko

    def _do():
        # Generate key pair
        key = paramiko.RSAKey.generate(bits=4096)
        buf = io.StringIO()
        key.write_private_key(buf)
        private_pem = buf.getvalue()
        public_line = f"ssh-rsa {key.get_base64()} phishguard"

        # Connect with password and install public key
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(
            body.ssh_host,
            port=body.ssh_port,
            username=body.ssh_user,
            password=body.ssh_password,
            timeout=15,
            banner_timeout=15,
        )
        try:
            _, out, err = client.exec_command(
                "mkdir -p ~/.ssh && chmod 700 ~/.ssh && "
                f"grep -qxF '{public_line}' ~/.ssh/authorized_keys 2>/dev/null "
                f"|| echo '{public_line}' >> ~/.ssh/authorized_keys && "
                "chmod 600 ~/.ssh/authorized_keys"
            )
            out.channel.recv_exit_status()
        finally:
            client.close()
        return private_pem

    loop = asyncio.get_event_loop()
    try:
        private_pem = await loop.run_in_executor(None, _do)
    except paramiko.AuthenticationException:
        raise HTTPException(401, "SSH 密码认证失败")
    except Exception as e:
        raise HTTPException(502, f"连接失败：{e}")

    await _set_setting(db, "ssh_host", body.ssh_host)
    await _set_setting(db, "ssh_port", str(body.ssh_port))
    await _set_setting(db, "ssh_user", body.ssh_user)
    await _set_setting(db, "ssh_private_key", _encrypt(private_pem))
    await db.commit()
    return {"ok": True}
