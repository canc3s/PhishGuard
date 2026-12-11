"""slowapi rate limiter with DB-backed config (5-minute in-memory cache)."""
import time

from slowapi import Limiter
from slowapi.util import get_remote_address

_DEFAULTS = {
    "rl_tracking": "100/minute",
    "rl_landing": "30/minute",
    "rl_submit": "10/minute",
}

# Populated from DB at startup and refreshed every _CACHE_TTL seconds
_live: dict[str, str] = dict(_DEFAULTS)
_last_refresh: float = 0.0
_CACHE_TTL = 300  # 5 minutes


async def refresh_limits(db) -> None:
    """Reload rate-limit config from DB; call on startup and periodically."""
    global _last_refresh
    now = time.monotonic()
    if now - _last_refresh < _CACHE_TTL:
        return
    try:
        from sqlalchemy import text
        rows = (await db.execute(
            text("SELECT key, value FROM system_settings WHERE key IN ('rl_tracking','rl_landing','rl_submit')")
        )).fetchall()
        for key, value in rows:
            if value:
                _live[key] = value
        _last_refresh = now
    except Exception:
        pass  # table may not exist yet or DB is unavailable; keep current values


def invalidate_limit_cache() -> None:
    """Force next request to reload limits from DB (call after settings update)."""
    global _last_refresh
    _last_refresh = 0.0


def _tracking_limit() -> str:
    return _live["rl_tracking"]


def _landing_limit() -> str:
    return _live["rl_landing"]


def _submit_limit() -> str:
    return _live["rl_submit"]


limiter = Limiter(key_func=get_remote_address, default_limits=[])
tracking_limit = _tracking_limit
landing_limit = _landing_limit
submit_limit = _submit_limit
