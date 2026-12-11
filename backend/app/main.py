import asyncio
import datetime
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.encoders import ENCODERS_BY_TYPE
from sqlalchemy import text

from app.api.auth import router as auth_router
from app.api.campaigns import router as campaigns_router
from app.api.chat import router as chat_router
from app.api.content import router as content_router
from app.api.harvest import router as harvest_router
from app.api.routine_phishing import router as routine_phishing_router
from app.api.sending_profiles import router as profiles_router
from app.api.settings import router as settings_router
from app.api.target_groups import router as groups_router
from app.api.employees import router as employees_router
from app.api.report import router as report_router
from app.database import engine, Base

app = FastAPI(title="PhishGuard API", version="1.0")

# All datetimes in API responses are serialized as CST (UTC+8)
_CST = datetime.timezone(datetime.timedelta(hours=8))

def _dt_to_cst(dt: datetime.datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=_CST)
    else:
        dt = dt.astimezone(_CST)
    return dt.isoformat()

ENCODERS_BY_TYPE[datetime.datetime] = _dt_to_cst

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_INDEX_STMTS = [
    "CREATE INDEX IF NOT EXISTS ix_results_campaign_status ON results (campaign_id, status)",
    "CREATE INDEX IF NOT EXISTS ix_events_campaign_id ON events (campaign_id)",
    "CREATE INDEX IF NOT EXISTS ix_maillogs_campaign_status ON maillogs (campaign_id, status)",
]

_MIGRATE_STMTS = [
    "ALTER TABLE targets ADD COLUMN IF NOT EXISTS whitelisted BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE maillogs ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMP",
]


@app.on_event("startup")
async def startup():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        for stmt in _INDEX_STMTS:
            await conn.execute(text(stmt))
        for stmt in _MIGRATE_STMTS:
            await conn.execute(text(stmt))

    asyncio.create_task(_seed_builtin_smtp())
    asyncio.create_task(_maybe_start_tunnel())


async def _seed_builtin_smtp():
    import os
    from sqlalchemy import select
    from app.database import AsyncSessionLocal
    from app.models import SendingProfile
    from app.services.crypto import encrypt

    async with AsyncSessionLocal() as db:
        exists = (await db.execute(
            select(SendingProfile).where(SendingProfile.name == "内置邮件服务")
        )).scalar_one_or_none()
        if not exists:
            from_addr = os.environ.get("POSTFIX_FROM_ADDRESS", "phish@phishguard.local")
            db.add(SendingProfile(
                name="内置邮件服务",
                host="postfix", port=25,
                username="", encrypted_password=encrypt(""),
                from_address=from_addr, from_name="",
                use_tls=False, use_ssl=False,
            ))
            await db.commit()


async def _maybe_start_tunnel():
    await asyncio.sleep(3)  # let DB finish initializing
    try:
        from sqlalchemy.ext.asyncio import AsyncSession
        from app.database import AsyncSessionLocal
        from app.api.settings import _load_tunnel_cfg
        from app.services.tunnel import tunnel_manager

        async with AsyncSessionLocal() as db:
            from sqlalchemy import select
            from app.models.setting import SystemSetting
            row = await db.get(SystemSetting, "tunnel_enabled")
            if not (row and row.value == "1"):
                return
            cfg = await _load_tunnel_cfg(db)
            if not cfg:
                return

        loop = asyncio.get_event_loop()
        await loop.run_in_executor(None, tunnel_manager.start, cfg)
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("tunnel auto-start failed: %s", e)


app.include_router(auth_router)
app.include_router(campaigns_router)
app.include_router(content_router)
app.include_router(groups_router)
app.include_router(profiles_router)
app.include_router(harvest_router)
app.include_router(routine_phishing_router)
app.include_router(settings_router)
app.include_router(chat_router)
app.include_router(employees_router)
app.include_router(report_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
