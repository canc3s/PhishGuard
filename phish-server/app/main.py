"""
Phish server: serves tracking pixel, landing pages, and captures form submissions.
Runs on its own port (default 8080), exposed directly — not proxied through nginx.
"""
import json
import re
import time
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import FastAPI, Depends, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db, AsyncSessionLocal
from app.handlers import PIXEL_BYTES, record_event

_CLOSE_PAGE_HTML = """\
<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>完成</title>
<style>
body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
     background:#f7f7f7;font-family:system-ui,sans-serif;color:#555}
p{text-align:center;line-height:2}
small{color:#bbb;font-size:13px}
</style></head>
<body>
<div><p>操作已完成，感谢您的配合。<br><small>您可以关闭此页面</small></p></div>
<script>window.close();</script>
</body></html>
"""
from app.ratelimit import limiter, tracking_limit, landing_limit, submit_limit, refresh_limits

app = FastAPI(title="PhishGuard Tracking Server")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

_HOP_BY_HOP = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade",
    "content-encoding",
    "content-length",
})

_PREVIEW_BANNER = (
    '<div style="position:fixed;top:0;left:0;right:0;z-index:99999;'
    'background:#ff4d4f;color:#fff;text-align:center;padding:8px 16px;'
    'font-family:sans-serif;font-size:14px;font-weight:bold;box-shadow:0 2px 8px rgba(0,0,0,.3);">'
    '⚠ 预览模式 — 表单提交不会被记录，仅供查看效果</div>'
    '<div style="height:44px"></div>'
)

# ── phish_base_url DB cache (60s TTL) ────────────────────────────────────────
_phish_url_cache: dict = {"url": "", "_ts": 0.0}
_PHISH_URL_CACHE_TTL = 60

# ── process-level metrics ─────────────────────────────────────────────────────
_START_TIME = time.monotonic()
_metrics: dict = {"requests_total": 0, "errors_total": 0, "rate_limit_hits": 0}


@app.on_event("startup")
async def _startup():
    try:
        async with AsyncSessionLocal() as db:
            await refresh_limits(db)
    except Exception:
        pass  # table may not exist yet on first boot; defaults are fine


async def _get_phish_base_url(db: AsyncSession) -> str:
    now = time.monotonic()
    if now - _phish_url_cache["_ts"] < _PHISH_URL_CACHE_TTL and _phish_url_cache["url"]:
        return _phish_url_cache["url"]
    row = (await db.execute(
        text("SELECT value FROM system_settings WHERE key = 'phish_base_url'")
    )).fetchone()
    url = (row[0].rstrip("/") if row and row[0] else settings.phish_base_url.rstrip("/"))
    _phish_url_cache["url"] = url
    _phish_url_cache["_ts"] = now
    return url


def _get_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""


def _get_ua(request: Request) -> str:
    return request.headers.get("User-Agent", "")[:512]


def _rewrite_html(html: str, proxy_base: str, phish_prefix: str) -> str:
    """Rewrite URLs in HTML so links/assets route through the phish proxy."""
    from bs4 import BeautifulSoup

    proxy_base = proxy_base.rstrip("/")
    proxy_host = urlparse(proxy_base).netloc

    soup = BeautifulSoup(html, "html.parser")

    for ns in soup.find_all("noscript"):
        ns.decompose()

    def remap(url: str) -> str:
        if not url or url.startswith(("javascript:", "data:", "#", "mailto:")):
            return url
        abs_url = urljoin(proxy_base + "/", url)
        parsed = urlparse(abs_url)
        if parsed.netloc == proxy_host:
            path = parsed.path
            if parsed.query:
                path += "?" + parsed.query
            return phish_prefix + "/" + path.lstrip("/")
        return abs_url

    for tag, attr in [
        ("a", "href"), ("link", "href"), ("script", "src"),
        ("img", "src"), ("iframe", "src"), ("source", "src"),
        ("input", "src"), ("video", "src"), ("audio", "src"),
    ]:
        for el in soup.find_all(tag, **{attr: True}):
            el[attr] = remap(el[attr].strip())

    for form in soup.find_all("form"):
        action = form.get("action", "").strip()
        form["action"] = remap(action) if action else phish_prefix
        if form.get("method", "get").lower() != "post":
            form["method"] = "post"

    html_str = str(soup)
    html_str = re.sub(
        rf'(=|url\(|["\'`])//{re.escape(proxy_host)}/',
        rf'\g<1>{phish_prefix}/',
        html_str,
    )
    return html_str


def _strip_cookie_domain(set_cookie: str) -> str:
    return re.sub(r';\s*[Dd]omain=[^;]*', '', set_cookie)


def _fix_cookie_path(set_cookie: str, proxy_host_path: str, phish_prefix: str) -> str:
    def replace_path(m):
        path = m.group(1)
        return f'; Path={phish_prefix}/{path.lstrip("/")}'
    return re.sub(r';\s*[Pp]ath=([^;]*)', replace_path, set_cookie)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "uptime_seconds": int(time.monotonic() - _START_TIME),
        "requests_total": _metrics["requests_total"],
        "errors_total": _metrics["errors_total"],
        "rate_limit_hits": _metrics["rate_limit_hits"],
    }


@app.get("/t")
@limiter.limit(tracking_limit)
async def track_open(
    request: Request,
    rid: str,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    await record_event(db, rid, "Email Opened", _get_ip(request), _get_ua(request))
    return Response(content=PIXEL_BYTES, media_type="image/png")


@app.get("/report")
async def report_phish(rid: str, request: Request, db: AsyncSession = Depends(get_db)):
    _metrics["requests_total"] += 1
    await record_event(db, rid, "Reported", _get_ip(request), _get_ua(request))
    return HTMLResponse("<h2>Thank you for reporting this email.</h2>")


# ---------------------------------------------------------------------------
# Preview routes — no events recorded, visible banner injected.
# ---------------------------------------------------------------------------

async def _get_lp_by_id(db: AsyncSession, lp_id: int):
    return (await db.execute(
        text("SELECT html, capture_credentials, redirect_url, mode, proxy_url FROM landing_pages WHERE id = :id"),
        {"id": lp_id},
    )).fetchone()


@app.get("/preview/{lp_id}", response_class=HTMLResponse)
async def preview_landing_page(
    lp_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    row = await _get_lp_by_id(db, lp_id)
    if not row:
        return HTMLResponse("<h2>Landing page not found</h2>", status_code=404)

    html, _, _, mode, proxy_url = row
    phish_base = await _get_phish_base_url(db)
    phish_prefix = f"{phish_base}/preview/{lp_id}"

    if mode == "proxy" and proxy_url:
        return await _proxy_request(
            request=request, db=db,
            proxy_url=proxy_url, path="", body=None,
            phish_prefix=phish_prefix,
            rid="preview", record_events=False,
            inject_html=_PREVIEW_BANNER,
        )

    full_html = _PREVIEW_BANNER + (html or "")
    return HTMLResponse(full_html)


@app.api_route("/preview/{lp_id}/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def preview_sub_resource(
    lp_id: int,
    path: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    row = await _get_lp_by_id(db, lp_id)
    if not row or row[3] != "proxy" or not row[4]:
        return Response(status_code=404)

    proxy_url = row[4]
    phish_base = await _get_phish_base_url(db)
    phish_prefix = f"{phish_base}/preview/{lp_id}"
    body = await request.body() if request.method != "GET" else None
    inject = _PREVIEW_BANNER if "text/html" in request.headers.get("accept", "") else ""
    return await _proxy_request(
        request=request, db=db,
        proxy_url=proxy_url, path=path, body=body,
        phish_prefix=phish_prefix,
        rid="preview", record_events=False,
        inject_html=inject,
    )


# ---------------------------------------------------------------------------
# Campaign routes
# ---------------------------------------------------------------------------

async def _get_landing_page_row(db: AsyncSession, campaign_id: int):
    row = (await db.execute(
        text("""
            SELECT lp.html, lp.capture_credentials, lp.redirect_url,
                   lp.mode, lp.proxy_url
            FROM campaigns c
            LEFT JOIN landing_pages lp ON lp.id = c.landing_page_id
            WHERE c.id = :cid
        """),
        {"cid": campaign_id},
    )).fetchone()
    return row


@app.get("/{campaign_id}/{rid}", response_class=HTMLResponse)
@limiter.limit(landing_limit)
async def serve_landing_page(
    campaign_id: int,
    rid: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    await record_event(db, rid, "Clicked Link", _get_ip(request), _get_ua(request))
    row = await _get_landing_page_row(db, campaign_id)

    if not row or not (row[0] or row[4]):
        return HTMLResponse("<h2>Page not found</h2>", status_code=404)

    html, capture_creds, redirect_url, mode, proxy_url = row
    phish_base = await _get_phish_base_url(db)
    phish_prefix = f"{phish_base}/{campaign_id}/{rid}"

    if mode == "proxy" and proxy_url:
        return await _proxy_request(
            request=request, db=db,
            proxy_url=proxy_url, path="", body=None,
            phish_prefix=phish_prefix,
            rid=rid, record_events=True,
            capture_credentials=bool(capture_creds),
        )

    form_inject = f'<input type="hidden" name="_rid" value="{rid}" />'
    html = html.replace("</form>", f"{form_inject}</form>")
    return HTMLResponse(html)


@app.post("/{campaign_id}/{rid}")
@limiter.limit(submit_limit)
async def submit_landing_page(
    campaign_id: int,
    rid: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    row = await _get_landing_page_row(db, campaign_id)
    mode = row[3] if row else "static"
    proxy_url = row[4] if row else ""
    capture_creds = bool(row[1]) if row else False
    phish_base = await _get_phish_base_url(db)
    phish_prefix = f"{phish_base}/{campaign_id}/{rid}"

    if mode == "proxy" and proxy_url:
        body = await request.body()
        return await _proxy_request(
            request=request, db=db,
            proxy_url=proxy_url, path="", body=body,
            phish_prefix=phish_prefix,
            rid=rid, record_events=True,
            capture_credentials=capture_creds,
        )

    redirect_url = (row[2] if row else "") or ""
    if capture_creds:
        form = await request.form()
        submitted = {k: v for k, v in form.items() if k not in ("_rid",)}
        await record_event(
            db, rid, "Submitted Data",
            _get_ip(request), _get_ua(request),
            {"submitted": submitted},
        )
    if redirect_url:
        return RedirectResponse(redirect_url, status_code=303)
    return HTMLResponse(_CLOSE_PAGE_HTML)


@app.api_route("/{campaign_id}/{rid}/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
@limiter.limit(landing_limit)
async def proxy_sub_resource(
    campaign_id: int,
    rid: str,
    path: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    _metrics["requests_total"] += 1
    row = await _get_landing_page_row(db, campaign_id)
    if not row or row[3] != "proxy" or not row[4]:
        return Response(status_code=404)

    proxy_url = row[4]
    capture_creds = bool(row[1]) if row else False
    phish_base = await _get_phish_base_url(db)
    phish_prefix = f"{phish_base}/{campaign_id}/{rid}"
    body = await request.body() if request.method != "GET" else None
    return await _proxy_request(
        request=request, db=db,
        proxy_url=proxy_url, path=path, body=body,
        phish_prefix=phish_prefix,
        rid=rid, record_events=True,
        capture_credentials=capture_creds,
    )


async def _proxy_request(
    request: Request,
    db: AsyncSession,
    proxy_url: str,
    path: str,
    body: bytes | None,
    phish_prefix: str,
    rid: str = "",
    record_events: bool = True,
    inject_html: str = "",
    capture_credentials: bool = True,
):
    proxy_base = proxy_url.rstrip("/")

    target = f"{proxy_base}/{path.lstrip('/')}" if path else proxy_base
    if request.url.query:
        target += "?" + request.url.query

    proxy_host = urlparse(proxy_base).netloc
    fwd_headers = {
        k: v for k, v in request.headers.items()
        if k.lower() not in _HOP_BY_HOP | {"host"}
    }
    fwd_headers["host"] = proxy_host

    if record_events and capture_credentials and request.method == "POST" and body:
        content_type = request.headers.get("content-type", "")
        if "form" in content_type:
            try:
                form_data = await request.form()
                submitted = {k: v for k, v in form_data.items() if k not in ("_rid",)}
            except Exception:
                submitted = {}
            await record_event(
                db, rid, "Submitted Data",
                _get_ip(request), _get_ua(request),
                {"submitted": submitted},
            )

    try:
        async with httpx.AsyncClient(
            timeout=30,
            follow_redirects=False,
            verify=False,
        ) as client:
            resp = await client.request(
                method=request.method,
                url=target,
                headers=fwd_headers,
                content=body,
                cookies=dict(request.cookies),
            )
    except Exception as e:
        _metrics["errors_total"] += 1
        return HTMLResponse(f"<h2>Proxy error: {e}</h2>", status_code=502)

    content_type = resp.headers.get("content-type", "")

    if "text/html" in content_type:
        html = resp.text
        rewritten = _rewrite_html(html, proxy_base, phish_prefix)
        if inject_html:
            rewritten = inject_html + rewritten
        response_body = rewritten.encode("utf-8", errors="replace")
    else:
        response_body = resp.content

    response_headers: dict[str, str] = {}
    for k, v in resp.headers.items():
        kl = k.lower()
        if kl in _HOP_BY_HOP:
            continue
        if kl == "location":
            abs_loc = urljoin(target, v)
            if abs_loc.startswith(proxy_base):
                sub = abs_loc[len(proxy_base):]
                v = f"{phish_prefix}/{sub.lstrip('/')}"
        if kl == "set-cookie":
            v = _strip_cookie_domain(v)
        response_headers[k] = v

    return Response(
        content=response_body,
        status_code=resp.status_code,
        headers=response_headers,
        media_type=content_type.split(";")[0] if content_type else None,
    )
