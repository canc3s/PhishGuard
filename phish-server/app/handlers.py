"""
Tracking and landing page handlers.
Events: email_opened, clicked_link, submitted_data
"""
import asyncio
import base64
import hashlib
import hmac
import json
from datetime import datetime, timezone, timedelta

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

# Minimal 1×1 transparent PNG
PIXEL_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
PIXEL_BYTES = base64.b64decode(PIXEL_B64)

STATUS_PRIORITY = {
    "error":     0,
    "scheduled": 1,
    "sending":   2,
    "sent":      3,
    "opened":    4,
    "clicked":   5,
    "submitted": 6,
    "reported":  7,
}

# Map event_type → resultstatus enum NAME stored in the DB
# SQLAlchemy stores enum names (lowercase) by default, not .value strings
EVENT_TO_STATUS = {
    "Email Sent":     "sent",
    "Email Opened":   "opened",
    "Clicked Link":   "clicked",
    "Submitted Data": "submitted",
    "Reported":       "reported",
    "Error":          "error",
}

_CST = timezone(timedelta(hours=8))

# Simple in-process cache so we don't hit DB on every event
_webhook_cache: dict = {"url": "", "secret": "", "_ts": 0.0}
_WEBHOOK_CACHE_TTL = 60  # seconds


async def _get_webhook_config(db: AsyncSession) -> tuple[str, str]:
    import time
    now = time.monotonic()
    if now - _webhook_cache["_ts"] < _WEBHOOK_CACHE_TTL:
        return _webhook_cache["url"], _webhook_cache["secret"]
    from sqlalchemy import text as sqlt
    rows = (await db.execute(
        sqlt("SELECT key, value FROM system_settings WHERE key IN ('webhook_url','webhook_secret')")
    )).fetchall()
    cfg = {r[0]: r[1] for r in rows}
    _webhook_cache["url"] = cfg.get("webhook_url", "")
    _webhook_cache["secret"] = cfg.get("webhook_secret", "")
    _webhook_cache["_ts"] = now
    return _webhook_cache["url"], _webhook_cache["secret"]


async def _fire_webhook(url: str, secret: str, payload: dict):
    import httpx
    body_bytes = json.dumps(payload, ensure_ascii=False, default=str).encode()
    headers = {
        "Content-Type": "application/json",
        "X-PhishGuard-Event": payload.get("event", ""),
    }
    if secret:
        sig = hmac.new(secret.encode(), body_bytes, hashlib.sha256).hexdigest()
        headers["X-PhishGuard-Signature"] = f"sha256={sig}"
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            await client.post(url, content=body_bytes, headers=headers)
    except Exception:
        pass  # webhook failures must never affect the phishing flow


async def record_event(
    db: AsyncSession,
    rid: str,
    event_type: str,
    ip: str | None = None,
    user_agent: str | None = None,
    details: dict | None = None,
):
    from sqlalchemy import text

    row = (await db.execute(
        text("SELECT r.id, r.campaign_id, r.status, t.email FROM results r JOIN targets t ON t.id = r.target_id WHERE r.rid = :rid"),
        {"rid": rid},
    )).fetchone()
    if not row:
        return

    result_id, campaign_id, current_status, target_email = row

    # Deduplicate: only insert event if same type hasn't been recorded for this result
    existing = (await db.execute(
        text("SELECT 1 FROM events WHERE result_id = :rid AND event_type = :etype LIMIT 1"),
        {"rid": result_id, "etype": event_type},
    )).fetchone()
    if not existing:
        await db.execute(
            text("""
                INSERT INTO events (campaign_id, result_id, event_type, ip, user_agent, details, time)
                VALUES (:cid, :rid, :etype, :ip, :ua, :det, NOW())
            """),
            {
                "cid": campaign_id,
                "rid": result_id,
                "etype": event_type,
                "ip": ip,
                "ua": user_agent,
                "det": json.dumps(details) if details else None,
            },
        )

    new_priority = STATUS_PRIORITY.get(EVENT_TO_STATUS.get(event_type, ""), 0)
    cur_priority = STATUS_PRIORITY.get(current_status, 0)
    if new_priority > cur_priority:
        new_status = EVENT_TO_STATUS.get(event_type)
        if new_status:
            await db.execute(
                text("UPDATE results SET status = :s, ip = :ip, modified_at = NOW() WHERE id = :id"),
                {"s": new_status, "ip": ip, "id": result_id},
            )

    await db.commit()

    # Fire webhook asynchronously — does not block response
    webhook_url, webhook_secret = await _get_webhook_config(db)
    if webhook_url:
        payload = {
            "event": event_type,
            "campaign_id": campaign_id,
            "result_id": result_id,
            "rid": rid,
            "target_email": target_email,
            "ip": ip,
            "time": datetime.now(_CST).isoformat(),
            "details": details or {},
        }
        asyncio.create_task(_fire_webhook(webhook_url, webhook_secret, payload))
