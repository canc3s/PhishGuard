"""Employee management: bulk import (CSV) and listing."""
import csv
import io

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.employee import Employee
from app.services.auth import get_current_user

router = APIRouter(prefix="/employees", tags=["employees"])

_CSV_COLUMNS = ["email", "username", "emp", "t1", "t2", "t3", "t4", "user"]
_MERGE_FIELDS = ("username", "emp", "t1", "t2", "t3", "t4")


async def dedup_employees_by_user(session: AsyncSession) -> int:
    """Merge duplicate Employee rows that share the same user account.

    For each duplicate group, the most "complete" row (most non-empty merge
    fields) is kept; missing fields are back-filled from the others, then the
    extras are deleted.  Returns the number of rows deleted.
    """
    dup_users = (await session.execute(
        select(Employee.user)
        .where(Employee.user != "")
        .group_by(Employee.user)
        .having(func.count() > 1)
    )).scalars().all()

    deleted = 0
    for user in dup_users:
        rows = (await session.execute(
            select(Employee).where(Employee.user == user).order_by(Employee.id)
        )).scalars().all()
        base = max(rows, key=lambda e: sum(bool(getattr(e, f)) for f in _MERGE_FIELDS))
        for other in rows:
            if other.id == base.id:
                continue
            for f in _MERGE_FIELDS:
                if not getattr(base, f):
                    setattr(base, f, getattr(other, f))
            await session.delete(other)
            deleted += 1
    return deleted


@router.get("/count")
async def employee_count(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    n = (await db.execute(select(func.count()).select_from(Employee))).scalar_one()
    return {"count": n}


@router.get("/departments")
async def list_departments(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(Employee.t1, Employee.t2, Employee.t3, Employee.t4)
        .where(Employee.t1.isnot(None), Employee.t1 != "")
        .distinct()
        .order_by(Employee.t1, Employee.t2, Employee.t3, Employee.t4)
    )).all()

    t1_set: list[str] = []
    t2_by_t1: dict[str, list[str]] = {}
    t3_by_t2: dict[str, list[str]] = {}
    t4_by_t3: dict[str, list[str]] = {}

    for t1, t2, t3, t4 in rows:
        if t1 not in t2_by_t1:
            t1_set.append(t1)
            t2_by_t1[t1] = []
        if t2 and t2 not in t2_by_t1[t1]:
            t2_by_t1[t1].append(t2)
        if t2 and t3:
            t3_by_t2.setdefault(t2, [])
            if t3 not in t3_by_t2[t2]:
                t3_by_t2[t2].append(t3)
        if t3 and t4:
            t4_by_t3.setdefault(t3, [])
            if t4 not in t4_by_t3[t3]:
                t4_by_t3[t3].append(t4)

    return {"t1_list": t1_set, "t2_by_t1": t2_by_t1, "t3_by_t2": t3_by_t2, "t4_by_t3": t4_by_t3}


@router.get("/")
async def list_employees(
    q: str = Query(default="", description="按姓名/邮箱/工号模糊搜索"),
    t1: str = Query(default=""),
    t2: str = Query(default=""),
    t3: str = Query(default=""),
    t4: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    stmt = select(Employee)
    if q:
        stmt = stmt.where(
            or_(
                Employee.username.ilike(f"%{q}%"),
                Employee.email.ilike(f"%{q}%"),
                Employee.emp.ilike(f"%{q}%"),
            )
        )
    if t1:
        stmt = stmt.where(Employee.t1 == t1)
    if t2:
        stmt = stmt.where(Employee.t2 == t2)
    if t3:
        stmt = stmt.where(Employee.t3 == t3)
    if t4:
        stmt = stmt.where(Employee.t4 == t4)

    total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar_one()
    rows = (await db.execute(stmt.offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": e.id, "user": e.user, "email": e.email,
                "username": e.username, "emp": e.emp,
                "t1": e.t1, "t2": e.t2, "t3": e.t3, "t4": e.t4,
            }
            for e in rows
        ],
    }


@router.get("/template")
async def download_template(_=Depends(get_current_user)):
    """返回可直接填写的 CSV 模板文件。"""
    header = "email,username,emp,t1,t2,t3,t4,user\n"
    example = "alice@example.com,Alice,100001,Engineering,Platform,Backend,,alice\n"
    content = header + example
    return StreamingResponse(
        iter([content]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="employee_template.csv"'},
    )


@router.post("/import")
async def import_employees(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    """
    上传 CSV 文件批量导入员工数据，以 email 为唯一键执行 upsert。
    CSV 必须包含 header 行，必填列：email；其余列可选。
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "只支持 CSV 格式文件")

    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")  # strip BOM if present
    except UnicodeDecodeError:
        text = raw.decode("gbk", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(400, "CSV 文件为空或缺少 header 行")

    # Normalize header names (strip spaces, lower)
    norm = {k.strip().lower(): k for k in reader.fieldnames}
    if "email" not in norm:
        raise HTTPException(400, "CSV 缺少必填列 email")

    def _get(row: dict, col: str) -> str:
        key = norm.get(col)
        return (row.get(key) or "").strip() if key else ""

    records = []
    skipped = 0
    for row in reader:
        email = _get(row, "email").lower()
        if not email or "@" not in email:
            skipped += 1
            continue
        records.append({
            "email": email,
            "username": _get(row, "username"),
            "emp": _get(row, "emp"),
            "t1": _get(row, "t1"),
            "t2": _get(row, "t2"),
            "t3": _get(row, "t3"),
            "t4": _get(row, "t4"),
            "user": _get(row, "user") or email.split("@")[0],
        })

    if not records:
        raise HTTPException(400, f"未找到有效记录（跳过 {skipped} 行）")

    # In-memory dedup by user: merge rows with the same user before hitting the DB
    by_user: dict[str, dict] = {}
    for rec in records:
        u = rec["user"]
        if u not in by_user:
            by_user[u] = rec
        else:
            for f in _MERGE_FIELDS:
                if not by_user[u][f] and rec[f]:
                    by_user[u][f] = rec[f]
    records = list(by_user.values())

    # Batch upsert using PostgreSQL ON CONFLICT DO UPDATE
    BATCH = 500
    imported = updated = 0
    for i in range(0, len(records), BATCH):
        batch = records[i : i + BATCH]
        stmt = pg_insert(Employee).values(batch)
        stmt = stmt.on_conflict_do_update(
            index_elements=["email"],
            set_={
                "username": stmt.excluded.username,
                "emp": stmt.excluded.emp,
                "t1": stmt.excluded.t1,
                "t2": stmt.excluded.t2,
                "t3": stmt.excluded.t3,
                "t4": stmt.excluded.t4,
                "user": stmt.excluded.user,
            },
        )
        result = await db.execute(stmt)
        # rowcount for upsert = inserted + updated; no easy split without extra query
        imported += result.rowcount
    await db.commit()

    merged_deleted = await dedup_employees_by_user(db)
    await db.commit()

    return {"imported": imported, "skipped": skipped, "total_rows": len(records) + skipped, "dedup_deleted": merged_deleted}


@router.delete("/")
async def clear_employees(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """清空全部员工数据（配合重新导入使用）。"""
    result = await db.execute(delete(Employee))
    await db.commit()
    return {"deleted": result.rowcount}


@router.post("/dedup")
async def dedup_employees(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    """合并同一 user 账号下的重复员工记录，信息互补后删除副本。"""
    deleted = await dedup_employees_by_user(db)
    await db.commit()
    return {"merged_deleted": deleted}


@router.post("/sync-dept")
async def sync_dept_from_api(
    users: str = Query(default="", description="逗号分隔的用户名；为空时同步全部有 user 字段的员工"),
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    """将部门同步任务投入 Celery 后台，立即返回。"""
    from app.worker.tasks import sync_dept_task

    if not settings.dept_sync_api_url or not settings.dept_sync_api_token:
        raise HTTPException(400, "DEPT_SYNC_API_URL 或 DEPT_SYNC_API_TOKEN 未配置")

    if users.strip():
        user_list = [u.strip() for u in users.split(",") if u.strip()]
    else:
        rows = (await db.execute(
            select(Employee.user).where(Employee.user != "").distinct()
        )).scalars().all()
        user_list = list(rows)

    if not user_list:
        return {"queued": 0}

    sync_dept_task.delay(user_list)
    return {"queued": len(user_list)}
