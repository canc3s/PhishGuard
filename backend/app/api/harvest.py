from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import yaml

from app.database import get_db

APIKEYS_PATH = Path("/harvester-config/api-keys.yaml")
from app.models import HarvestJob, HarvestJobStatus, HarvestSchedule, Target
from app.schemas.harvest import HarvestJobCreate, HarvestJobOut, HarvestJobUpdate, HarvestScheduleCreate, HarvestScheduleOut, HarvestScheduleUpdate
from app.services.auth import get_current_user
from app.services.dedup import dedup_and_insert_targets

router = APIRouter(prefix="/harvest", tags=["harvest"])


@router.post("/jobs", response_model=list[HarvestJobOut], status_code=201)
async def create_job(
    body: HarvestJobCreate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    from app.worker.tasks import run_harvest_job
    domains = [d.strip() for d in body.domain.split(",") if d.strip()]
    if not domains:
        raise HTTPException(400, "domain is required")
    jobs = []
    for domain in domains:
        job = HarvestJob(domain=domain, sources=body.sources)
        db.add(job)
        await db.flush()
        jobs.append(job)
    await db.commit()
    for job in jobs:
        await db.refresh(job)
        run_harvest_job.delay(job.id)
    return jobs


@router.get("/jobs", response_model=list[HarvestJobOut])
async def list_jobs(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    return (await db.execute(select(HarvestJob).order_by(HarvestJob.id.desc()))).scalars().all()


@router.get("/jobs/{jid}", response_model=HarvestJobOut)
async def get_job(jid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    j = await db.get(HarvestJob, jid)
    if not j:
        raise HTTPException(404)
    return j


@router.put("/jobs/{jid}", response_model=HarvestJobOut)
async def update_job(jid: int, body: HarvestJobUpdate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.worker.tasks import run_harvest_job
    j = await db.get(HarvestJob, jid)
    if not j:
        raise HTTPException(404)
    if body.domain is not None:
        j.domain = body.domain.strip()
    if body.sources is not None:
        j.sources = body.sources
    # Reset result fields and re-enqueue
    j.status = HarvestJobStatus.pending
    j.emails_found = 0
    j.result_json = None
    j.error = None
    j.finished_at = None
    await db.commit()
    await db.refresh(j)
    run_harvest_job.delay(j.id)
    return j


@router.delete("/jobs/{jid}", status_code=204)
async def delete_job(jid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    j = await db.get(HarvestJob, jid)
    if not j:
        raise HTTPException(404)
    await db.delete(j)
    await db.commit()


@router.post("/jobs/{jid}/import")
async def import_job_results(
    jid: int,
    group_id: int,
    dedup_cross_domain: bool = True,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    """Import harvested emails from a completed job into a target group."""
    import json
    j = await db.get(HarvestJob, jid)
    if not j:
        raise HTTPException(404)
    if j.status != HarvestJobStatus.done:
        raise HTTPException(400, "Job not completed")
    data = json.loads(j.result_json or "{}")
    emails = data.get("emails", [])
    email_sources = data.get("email_sources", {})
    targets_data = [
        {"email": e, "source": email_sources.get(e, "harvested")}
        for e in emails if e
    ]
    stats = await dedup_and_insert_targets(db, group_id, targets_data, dedup_cross_domain)
    return stats


@router.get("/schedules", response_model=list[HarvestScheduleOut])
async def list_schedules(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    return (await db.execute(select(HarvestSchedule).order_by(HarvestSchedule.id))).scalars().all()


@router.post("/schedules", response_model=list[HarvestScheduleOut], status_code=201)
async def create_schedule(
    body: HarvestScheduleCreate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    domains = [d.strip() for d in body.domain.split(",") if d.strip()]
    if not domains:
        raise HTTPException(400, "domain is required")
    data = body.model_dump()
    schedules = []
    for domain in domains:
        s = HarvestSchedule(**{**data, "domain": domain})
        db.add(s)
        await db.flush()
        schedules.append(s)
    await db.commit()
    for s in schedules:
        await db.refresh(s)
    return schedules


@router.put("/schedules/{sid}", response_model=HarvestScheduleOut)
async def update_schedule(sid: int, body: HarvestScheduleUpdate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(HarvestSchedule, sid)
    if not s:
        raise HTTPException(404)
    for field, val in body.model_dump(exclude_none=True).items():
        setattr(s, field, val)
    await db.commit()
    await db.refresh(s)
    return s


@router.put("/schedules/{sid}/toggle")
async def toggle_schedule(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(HarvestSchedule, sid)
    if not s:
        raise HTTPException(404)
    s.enabled = not s.enabled
    await db.commit()
    return {"enabled": s.enabled}


@router.delete("/schedules/{sid}", status_code=204)
async def delete_schedule(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(HarvestSchedule, sid)
    if not s:
        raise HTTPException(404)
    await db.delete(s)
    await db.commit()


@router.post("/schedules/{sid}/run-now", response_model=HarvestJobOut, status_code=201)
async def run_schedule_now(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """Immediately trigger a harvest job using the schedule's domain and sources."""
    from app.worker.tasks import run_harvest_job
    s = await db.get(HarvestSchedule, sid)
    if not s:
        raise HTTPException(404)
    job = HarvestJob(domain=s.domain, sources=s.sources)
    db.add(job)
    await db.commit()
    await db.refresh(job)
    run_harvest_job.delay(job.id)
    return job


# ── API Key Management ──────────────────────────────────────────────────────

def _load_apikeys() -> dict:
    if not APIKEYS_PATH.exists():
        return {}
    with open(APIKEYS_PATH) as f:
        data = yaml.safe_load(f) or {}
    return data.get("apikeys", {})


def _save_apikeys(apikeys: dict):
    APIKEYS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(APIKEYS_PATH, "w") as f:
        yaml.dump({"apikeys": apikeys}, f, default_flow_style=False, allow_unicode=True)

from app.services.harvester_client import get_supported_sources

# Sources confirmed to extract email addresses (not just hosts/IPs/subdomains)
EMAIL_CAPABLE_SOURCES = {
    "baidu", "bevigil", "bitbucket", "brave", "censys", "dehashed",
    "dnsdumpster", "duckduckgo", "github-code", "gitlab", "haveibeenpwned",
    "hudsonrock", "hunter", "hunterhow", "intelx", "leakix", "leaklookup",
    "mojeek", "rocketreach", "tomba", "venacus", "whoisxml", "windvane",
    "yahoo", "zoomeye",
}

# yaml key names that differ from the actual harvester source identifier
YAML_TO_HARVESTER: dict[str, str] = {
    "github": "github-code",
}


@router.get("/sources/available")
async def get_available_sources(_=Depends(get_current_user)):
    """Return email-harvesting sources usable right now:
    free sources + paid sources with at least one API key configured."""
    raw = _load_apikeys()
    try:
        all_supported = set(await get_supported_sources())
    except Exception:
        all_supported = EMAIL_CAPABLE_SOURCES.copy()

    # Yaml key names that map to a real harvester source (handle name mismatches)
    key_required: set[str] = set()
    for yaml_src in raw:
        key_required.add(YAML_TO_HARVESTER.get(yaml_src, yaml_src))

    # Configured: yaml sources with ≥1 field set, mapped to harvester names, valid + email-capable
    configured_valid: set[str] = set()
    for yaml_src, fields in raw.items():
        if not isinstance(fields, dict) or not any(v for v in fields.values()):
            continue
        harvester_src = YAML_TO_HARVESTER.get(yaml_src, yaml_src)
        if harvester_src in all_supported and harvester_src in EMAIL_CAPABLE_SOURCES:
            configured_valid.add(harvester_src)

    # Free = email-capable + supported by harvester + not requiring an API key
    free = sorted(
        s for s in all_supported
        if s in EMAIL_CAPABLE_SOURCES and s not in key_required
    )
    available = sorted(set(free) | configured_valid)
    return {"sources": available, "configured": sorted(configured_valid), "free": free}


class ApiKeyEntry(BaseModel):
    fields: dict[str, str | None]


@router.get("/api-keys")
async def get_api_keys(_=Depends(get_current_user)):
    """Return all API key entries (values masked to boolean)."""
    raw = _load_apikeys()
    result = {}
    for source, fields in raw.items():
        if not isinstance(fields, dict):
            continue
        result[source] = {
            k: bool(v) for k, v in fields.items()
        }
    return result


@router.get("/api-keys/raw")
async def get_api_keys_raw(_=Depends(get_current_user)):
    """Return actual key values for email-capable sources only (for editing in the UI)."""
    raw = _load_apikeys()
    return {
        yaml_src: fields
        for yaml_src, fields in raw.items()
        if YAML_TO_HARVESTER.get(yaml_src, yaml_src) in EMAIL_CAPABLE_SOURCES
    }


@router.put("/api-keys/{source}")
async def update_api_key(
    source: str,
    body: ApiKeyEntry,
    _=Depends(get_current_user),
):
    """Update one source's API key fields. Empty string clears the key."""
    raw = _load_apikeys()
    if source not in raw:
        raise HTTPException(404, f"Unknown source: {source}")
    existing = raw[source] or {}
    for k, v in body.fields.items():
        if k in existing or not existing:
            stripped = v.strip() if v else None
            existing[k] = stripped if stripped else None
    raw[source] = existing
    _save_apikeys(raw)
    return {"ok": True}
