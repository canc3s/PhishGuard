from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError
import csv
import io

from app.database import get_db
from app.models import Target, TargetGroup
from app.schemas.target import ImportTargetsRequest, TargetGroupCreate, TargetGroupOut, TargetOut
from app.services.auth import get_current_user
from app.services.dedup import dedup_and_insert_targets
from app.services.email_cleaner import _EMAIL_RE

router = APIRouter(prefix="/groups", tags=["targets"])


@router.get("/", response_model=list[TargetGroupOut])
async def list_groups(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(select(TargetGroup).order_by(TargetGroup.id))).scalars().all()
    result = []
    for g in rows:
        count = (await db.execute(
            select(func.count()).where(Target.group_id == g.id, Target.dedup_canonical_id.is_(None))
        )).scalar()
        result.append(TargetGroupOut(id=g.id, name=g.name, target_count=count, created_at=g.created_at))
    return result


@router.post("/", response_model=TargetGroupOut, status_code=201)
async def create_group(body: TargetGroupCreate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    g = TargetGroup(name=body.name)
    db.add(g)
    await db.commit()
    await db.refresh(g)
    return TargetGroupOut(id=g.id, name=g.name, target_count=0, created_at=g.created_at)


@router.get("/{gid}", response_model=TargetGroupOut)
async def get_group(gid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)
    count = (await db.execute(
        select(func.count()).where(Target.group_id == gid, Target.dedup_canonical_id.is_(None))
    )).scalar()
    return TargetGroupOut(id=g.id, name=g.name, target_count=count, created_at=g.created_at)


@router.delete("/{gid}", status_code=204)
async def delete_group(gid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)
    await db.delete(g)
    await db.commit()


@router.get("/{gid}/targets", response_model=list[TargetOut])
async def list_targets(
    gid: int,
    include_dupes: bool = False,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    q = select(Target).where(Target.group_id == gid)
    if not include_dupes:
        q = q.where(Target.dedup_canonical_id.is_(None))
    return (await db.execute(q.order_by(Target.id))).scalars().all()


@router.post("/{gid}/targets", status_code=201)
async def add_targets(
    gid: int,
    body: ImportTargetsRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)
    stats = await dedup_and_insert_targets(
        db, gid,
        [t.model_dump() for t in body.targets],
        body.dedup_cross_domain,
    )
    return stats


@router.post("/{gid}/import-csv", status_code=201)
async def import_csv(
    gid: int,
    file: UploadFile = File(...),
    dedup_cross_domain: bool = True,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    """CSV columns: email,first_name,last_name,department (header required)"""
    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)
    content = (await file.read()).decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(content))
    targets_data = []
    for row in reader:
        email = row.get("email", "").strip()
        if email:
            targets_data.append({
                "email": email,
                "first_name": row.get("first_name", ""),
                "last_name": row.get("last_name", ""),
                "department": row.get("department", ""),
                "source": "imported",
            })
    stats = await dedup_and_insert_targets(db, gid, targets_data, dedup_cross_domain)
    return stats


@router.post("/{gid}/sync-employees")
async def sync_employees(gid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """将群组内目标的部门同步任务投入后台队列。"""
    from app.worker.tasks import sync_group_dept_task
    from app.config import settings

    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)
    if not settings.dept_sync_api_url or not settings.dept_sync_api_token:
        raise HTTPException(400, "DEPT_SYNC_API_URL 或 DEPT_SYNC_API_TOKEN 未配置")

    count = (await db.execute(
        select(func.count()).where(
            Target.group_id == gid,
            Target.dedup_canonical_id.is_(None),
        )
    )).scalar()

    if not count:
        return {"queued": 0}

    sync_group_dept_task.delay(gid)
    return {"queued": count}


@router.post("/{gid}/whitelist-invalid")
async def whitelist_invalid_targets(gid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """Whitelist all targets in the group whose email fails basic format validation."""
    g = await db.get(TargetGroup, gid)
    if not g:
        raise HTTPException(404)

    targets = (await db.execute(
        select(Target).where(
            Target.group_id == gid,
            Target.dedup_canonical_id.is_(None),
            Target.whitelisted.is_(False),
        )
    )).scalars().all()

    count = 0
    for t in targets:
        if not _EMAIL_RE.match(t.email):
            t.whitelisted = True
            count += 1

    if count:
        await db.commit()
    return {"whitelisted": count}


@router.delete("/{gid}/targets/{tid}", status_code=204)
async def delete_target(gid: int, tid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    t = await db.get(Target, tid)
    if not t or t.group_id != gid:
        raise HTTPException(404)
    try:
        await db.delete(t)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "该目标已关联演习结果，无法删除。可改为加入白名单以跳过后续发送。")


@router.patch("/{gid}/targets/{tid}/whitelist", response_model=TargetOut)
async def set_target_whitelist(
    gid: int,
    tid: int,
    whitelisted: bool,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    t = await db.get(Target, tid)
    if not t or t.group_id != gid:
        raise HTTPException(404)
    t.whitelisted = whitelisted
    await db.commit()
    await db.refresh(t)
    return t


@router.post("/{gid}/enrich-departments")
async def enrich_departments(gid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """Re-enrich department field for all targets in the group using best available employee level."""
    from app.models.employee import Employee
    from app.services.dedup import best_dept, normalize_local

    targets = (await db.execute(
        select(Target).where(Target.group_id == gid)
    )).scalars().all()

    if not targets:
        return {"updated": 0}

    emails = [t.email for t in targets]
    users = [normalize_local(e) for e in emails]

    CHUNK = 32000
    emp_map: dict[str, Employee] = {}
    user_emp_map: dict[str, Employee] = {}
    for i in range(0, len(emails), CHUNK):
        emps = (await db.execute(
            select(Employee).where(Employee.email.in_(emails[i:i+CHUNK]))
        )).scalars().all()
        emp_map.update({e.email: e for e in emps})
    for i in range(0, len(users), CHUNK):
        emps = (await db.execute(
            select(Employee).where(Employee.user.in_(users[i:i+CHUNK]))
        )).scalars().all()
        user_emp_map.update({e.user: e for e in emps})

    updated = 0
    for t in targets:
        emp = emp_map.get(t.email) or user_emp_map.get(normalize_local(t.email))
        if not emp:
            continue
        dept = best_dept(emp)
        if dept and dept != t.department:
            t.department = dept
            updated += 1

    await db.commit()
    return {"updated": updated}
