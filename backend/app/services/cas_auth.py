"""CAS v3 authentication helpers (manual implementation via httpx + lxml)."""
from urllib.parse import urlencode

import httpx
from fastapi import Request
from lxml import etree

from app.config import settings

def cas_enabled() -> bool:
    return bool(settings.cas_server_url)


def _build_service_url(request: Request) -> str:
    """Derive the CAS callback URL from the incoming request.

    Uses X-Forwarded-Proto / Host set by nginx so the URL always reflects the
    public hostname. Never reads CAS_SERVICE_URL from env — configure nginx
    X-Forwarded-Host if you're behind a second reverse proxy.
    """
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = (
        request.headers.get("x-forwarded-host")
        or request.headers.get("host")
        or request.url.netloc
    )
    return f"{proto}://{host}/api/auth/cas/callback"


def get_cas_login_url(request: Request) -> str:
    server = settings.cas_server_url.rstrip("/")
    params = urlencode({"service": _build_service_url(request)})
    return f"{server}/login?{params}"


async def validate_cas_ticket(ticket: str, request: Request) -> str | None:
    """Validate a CAS service ticket; return username on success, None on failure.

    The service URL passed to serviceValidate must exactly match the one used
    when the ticket was issued, so we derive it from the same request context.
    """
    server = settings.cas_server_url.rstrip("/")
    params = urlencode({"service": _build_service_url(request), "ticket": ticket})
    url = f"{server}/serviceValidate?{params}"

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(url)
        resp.raise_for_status()
    except Exception:
        return None

    try:
        root = etree.fromstring(resp.content)
    except Exception:
        return None

    ns = "http://www.yale.edu/tp/cas"
    success = root.find(f"{{{ns}}}authenticationSuccess")
    if success is None:
        return None

    user_el = success.find(f"{{{ns}}}user")
    if user_el is None or not user_el.text:
        return None

    return user_el.text.strip()
