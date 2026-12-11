from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.routine_phishing import RoutinePhishingSchedule, RoutinePhishingRunLog
from app.schemas.routine_phishing import (
    RoutinePhishingScheduleCreate, RoutinePhishingScheduleOut,
    RoutinePhishingScheduleUpdate, RoutinePhishingRunLogOut,
)
from app.services.auth import get_current_user

router = APIRouter(prefix="/routine-phishing", tags=["routine-phishing"])


@router.get("/", response_model=list[RoutinePhishingScheduleOut])
async def list_schedules(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    return (await db.execute(
        select(RoutinePhishingSchedule).order_by(RoutinePhishingSchedule.id)
    )).scalars().all()


@router.post("/", response_model=RoutinePhishingScheduleOut, status_code=201)
async def create_schedule(
    body: RoutinePhishingScheduleCreate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    s = RoutinePhishingSchedule(**body.model_dump())
    db.add(s)
    await db.commit()
    await db.refresh(s)
    return s


@router.put("/{sid}", response_model=RoutinePhishingScheduleOut)
async def update_schedule(
    sid: int,
    body: RoutinePhishingScheduleUpdate,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    s = await db.get(RoutinePhishingSchedule, sid)
    if not s:
        raise HTTPException(404)
    for field, val in body.model_dump(exclude_none=True).items():
        setattr(s, field, val)
    await db.commit()
    await db.refresh(s)
    return s


@router.put("/{sid}/toggle")
async def toggle_schedule(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(RoutinePhishingSchedule, sid)
    if not s:
        raise HTTPException(404)
    s.enabled = not s.enabled
    await db.commit()
    return {"enabled": s.enabled}


@router.delete("/{sid}", status_code=204)
async def delete_schedule(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(RoutinePhishingSchedule, sid)
    if not s:
        raise HTTPException(404)
    await db.delete(s)
    await db.commit()


@router.get("/{sid}/run-logs", response_model=list[RoutinePhishingRunLogOut])
async def get_run_logs(
    sid: int,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    s = await db.get(RoutinePhishingSchedule, sid)
    if not s:
        raise HTTPException(404)
    logs = (await db.execute(
        select(RoutinePhishingRunLog)
        .where(RoutinePhishingRunLog.schedule_id == sid)
        .order_by(RoutinePhishingRunLog.id.desc())
        .limit(100)
    )).scalars().all()
    return logs


@router.get("/run-logs/all", response_model=list[RoutinePhishingRunLogOut])
async def get_all_run_logs(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    logs = (await db.execute(
        select(RoutinePhishingRunLog)
        .order_by(RoutinePhishingRunLog.id.desc())
        .limit(200)
    )).scalars().all()
    return logs


@router.post("/{sid}/run-now")
async def run_now(sid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    s = await db.get(RoutinePhishingSchedule, sid)
    if not s:
        raise HTTPException(404)
    from app.worker.tasks import run_routine_phishing_job
    run_routine_phishing_job.delay(schedule_id=sid)
    return {"ok": True, "message": "已触发，请稍后刷新执行历史"}
