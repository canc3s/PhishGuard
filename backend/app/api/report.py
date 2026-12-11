"""Campaign report: JSON data + Excel export."""
import io
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Campaign
from app.services.auth import get_current_user

router = APIRouter(prefix="/reports", tags=["reports"])

_CST = timezone(timedelta(hours=8))

# Status → risk level mapping (uses enum names stored in DB)
_STATUS_RISK = {
    "reported":  ("已举报", "blue",   6),
    "submitted": ("高危",   "red",    5),
    "clicked":   ("中危",   "orange", 4),
    "opened":    ("低危",   "yellow", 3),
    "sent":      ("安全",   "green",  2),
    "sending":   ("发送中", "gray",   1),
    "scheduled": ("未发送", "gray",   1),
    "error":     ("发送失败","gray",   0),
}


def _risk(status: str) -> dict:
    label, color, level = _STATUS_RISK.get(status, ("未知", "gray", 0))
    return {"label": label, "color": color, "level": level}


def _rate(numerator: int, denominator: int) -> float:
    if denominator == 0:
        return 0.0
    return round(numerator / denominator, 4)


async def _build_report(db: AsyncSession, cid: int) -> dict:
    campaign = await db.get(Campaign, cid)
    if not campaign:
        raise HTTPException(404, "活动不存在")

    rows = (await db.execute(
        text("""
            SELECT
                r.status, r.modified_at, r.ip,
                t.email, t.first_name, t.last_name, t.department,
                e.username, e.emp, e.t1, e.t2, e.t3, e.t4
            FROM results r
            JOIN targets t ON t.id = r.target_id
            LEFT JOIN employees e ON lower(split_part(t.email, '@', 1)) = lower(e.user)
            WHERE r.campaign_id = :cid
        """),
        {"cid": cid},
    )).fetchall()

    # ── per-employee list ─────────────────────────────────────────────────────
    employees = []
    stats_counter = defaultdict(int)
    dept_counter: dict[tuple, dict] = defaultdict(lambda: defaultdict(int))
    unmatched_count = 0

    for status, modified_at, ip, email, first_name, last_name, department, username, emp, t1, t2, t3, t4 in rows:
        r = _risk(status)
        if username is None:  # LEFT JOIN found no employee row for this target
            unmatched_count += 1
        display_name = username or (f"{last_name or ''}{first_name or ''}".strip()) or email
        org_t1 = t1 or ""
        org_t2 = t2 or ""
        org_t3 = t3 or ""
        org_t4 = t4 or ""

        employees.append({
            "username": display_name,
            "emp": emp or "",
            "email": email,
            "t1": org_t1,
            "t2": org_t2,
            "t3": org_t3,
            "t4": org_t4,
            "status": status,
            "risk": r,
            "modified_at": modified_at.isoformat() if modified_at else None,
            "ip": ip or "",
        })

        # overall stats
        stats_counter["total"] += 1
        if status in ("sent", "opened", "clicked", "submitted", "reported"):
            stats_counter["sent"] += 1
        if status in ("opened", "clicked", "submitted", "reported"):
            stats_counter["opened"] += 1
        if status in ("clicked", "submitted", "reported"):
            stats_counter["clicked"] += 1
        if status == "submitted":
            stats_counter["submitted"] += 1
        if status == "reported":
            stats_counter["reported"] += 1

        # department breakdown (keyed by t1/t2/t3)
        key = (org_t1, org_t2, org_t3)
        dept_counter[key]["total"] += 1
        if status in ("sent", "opened", "clicked", "submitted", "reported"):
            dept_counter[key]["sent"] += 1
        if status in ("opened", "clicked", "submitted", "reported"):
            dept_counter[key]["opened"] += 1
        if status in ("clicked", "submitted", "reported"):
            dept_counter[key]["clicked"] += 1
        if status == "submitted":
            dept_counter[key]["submitted"] += 1
        if status == "reported":
            dept_counter[key]["reported"] += 1

    total = stats_counter["total"]
    sent = stats_counter["sent"]
    stats = {
        "total": total,
        "sent": sent,
        "opened": stats_counter["opened"],
        "clicked": stats_counter["clicked"],
        "submitted": stats_counter["submitted"],
        "reported": stats_counter["reported"],
        "open_rate": _rate(stats_counter["opened"], sent),
        "click_rate": _rate(stats_counter["clicked"], sent),
        "submit_rate": _rate(stats_counter["submitted"], sent),
        "report_rate": _rate(stats_counter["reported"], sent),
    }

    # sort dept breakdown by submit_rate desc, then click_rate desc
    breakdown = []
    for (t1, t2, t3), c in dept_counter.items():
        _sent = c["sent"]
        breakdown.append({
            "t1": t1, "t2": t2, "t3": t3,
            "total": c["total"],
            "sent": _sent,
            "opened": c["opened"],
            "clicked": c["clicked"],
            "submitted": c["submitted"],
            "reported": c["reported"],
            "open_rate": _rate(c["opened"], _sent),
            "click_rate": _rate(c["clicked"], _sent),
            "submit_rate": _rate(c["submitted"], _sent),
        })
    breakdown.sort(key=lambda x: (-x["submit_rate"], -x["click_rate"]))

    return {
        "campaign": {
            "id": campaign.id,
            "name": campaign.name,
            "status": campaign.status,
            "launch_date": campaign.launch_date.isoformat() if campaign.launch_date else None,
            "send_by": campaign.send_by.isoformat() if campaign.send_by else None,
            "created_at": campaign.created_at.isoformat() if campaign.created_at else None,
        },
        "generated_at": datetime.now(_CST).isoformat(),
        "stats": stats,
        "department_breakdown": breakdown,
        "employees": employees,
        "unmatched_count": unmatched_count,
    }


@router.get("/campaign/{cid}")
async def get_campaign_report(
    cid: int,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    return await _build_report(db, cid)


@router.get("/campaign/{cid}/export")
async def export_campaign_report(
    cid: int,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    report = await _build_report(db, cid)
    wb = _build_excel(report)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    safe_name = report["campaign"]["name"].replace("/", "-").replace("\\", "-")
    filename = f"演习报告_{safe_name}.xlsx"
    encoded_name = quote(filename, encoding="utf-8")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}"},
    )


def _build_excel(report: dict):
    from collections import defaultdict
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()

    HEADER_FILL = PatternFill("solid", fgColor="0070C0")
    HEADER_FONT = Font(bold=True, color="FFFFFF")
    SUBTOTAL_FONT = Font(bold=True)
    CENTER = Alignment(horizontal="center", vertical="center")

    # Progress stage ordering (matches reference numbering scheme)
    STAGES = ["0_未发送", "1_已发送", "2_已打开", "3_已点击", "4_已提交", "5_已举报"]
    STATUS_TO_PROGRESS = {
        "scheduled": "0_未发送",
        "sending":   "0_未发送",
        "error":     "0_未发送",
        "sent":      "1_已发送",
        "opened":    "2_已打开",
        "clicked":   "3_已点击",
        "submitted": "4_已提交",
        "reported":  "5_已举报",
    }

    employees = report["employees"]

    # ── Sheet 1: 原始数据表 ────────────────────────────────────────────────
    ws1 = wb.active
    ws1.title = "原始数据表"
    ws1.freeze_panes = "A2"

    raw_headers = ["姓名", "公司邮件", "工号", "T1", "T2", "T3", "T4", "进度"]
    for col, h in enumerate(raw_headers, start=1):
        cell = ws1.cell(row=1, column=col, value=h)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = CENTER
    ws1.row_dimensions[1].height = 20

    for r, e in enumerate(employees, start=2):
        progress = STATUS_TO_PROGRESS.get(e["status"], "0_未发送")
        for col, v in enumerate([
            e.get("username") or "",
            e.get("email") or "",
            e.get("emp") or "",
            e.get("t1") or "",
            e.get("t2") or "",
            e.get("t3") or "",
            e.get("t4") or "",
            progress,
        ], start=1):
            ws1.cell(row=r, column=col, value=v)

    for col, w in enumerate([14, 30, 12, 16, 20, 20, 16, 12], start=1):
        ws1.column_dimensions[get_column_letter(col)].width = w

    # ── Sheet 2: 各T2人数分布 (merged T1 cells, reference style) ──────────
    ws2 = wb.create_sheet("各T2人数分布")
    ws2.freeze_panes = "C2"

    # Aggregate T1 → T2 → stage counts
    t1_t2: dict = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    for e in employees:
        t1 = e.get("t1") or "(未匹配)"
        t2 = e.get("t2") or "(直属)"
        stage = STATUS_TO_PROGRESS.get(e["status"], "0_未发送")
        t1_t2[t1][t2][stage] += 1

    dist_headers = ["T1", "T2", "总人数"] + STAGES
    for col, h in enumerate(dist_headers, start=1):
        cell = ws2.cell(row=1, column=col, value=h)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = CENTER
    ws2.row_dimensions[1].height = 20

    cur = 2
    for t1, t2_map in sorted(t1_t2.items()):
        t1_start = cur

        # "合计" subtotal row for this T1
        t1_totals: dict = defaultdict(int)
        for t2_counts in t2_map.values():
            for stage, cnt in t2_counts.items():
                t1_totals[stage] += cnt
        t1_total = sum(t1_totals.values())

        ws2.cell(row=cur, column=1, value=t1)  # merged cell value
        ws2.cell(row=cur, column=2, value="合计").font = SUBTOTAL_FONT
        ws2.cell(row=cur, column=3, value=t1_total).font = SUBTOTAL_FONT
        ws2.cell(row=cur, column=3).alignment = CENTER
        for col, stage in enumerate(STAGES, start=4):
            cell = ws2.cell(row=cur, column=col, value=t1_totals.get(stage, 0))
            cell.font = SUBTOTAL_FONT
            cell.alignment = CENTER
        cur += 1

        # Individual T2 rows
        for t2, t2_counts in sorted(t2_map.items()):
            t2_total = sum(t2_counts.values())
            ws2.cell(row=cur, column=2, value=t2)
            ws2.cell(row=cur, column=3, value=t2_total).alignment = CENTER
            for col, stage in enumerate(STAGES, start=4):
                ws2.cell(row=cur, column=col, value=t2_counts.get(stage, 0)).alignment = CENTER
            cur += 1

        # Merge T1 column across this entire group (合计 + T2 rows)
        if cur - 1 > t1_start:
            ws2.merge_cells(f"A{t1_start}:A{cur - 1}")
        merged = ws2.cell(row=t1_start, column=1)
        merged.font = SUBTOTAL_FONT
        merged.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Blue total row at bottom (matches reference)
    total_stage_counts: dict = defaultdict(int)
    for e in employees:
        total_stage_counts[STATUS_TO_PROGRESS.get(e["status"], "0_未发送")] += 1
    for col, v in enumerate(
        ["总计", "", len(employees)] + [total_stage_counts.get(s, 0) for s in STAGES],
        start=1,
    ):
        cell = ws2.cell(row=cur, column=col, value=v)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = CENTER

    for col, w in enumerate([18, 22, 8] + [8] * len(STAGES), start=1):
        ws2.column_dimensions[get_column_letter(col)].width = w

    # ── Sheet 3: 总览 ─────────────────────────────────────────────────────
    ws3 = wb.create_sheet("总览")
    c = report["campaign"]
    s = report["stats"]

    label_font = Font(bold=True)
    kpi_fill = PatternFill("solid", fgColor="D9E1F2")

    ws3["A1"] = "演习报告"
    ws3["A1"].font = Font(bold=True, size=14)

    for i, (k, v) in enumerate([
        ("活动名称", c["name"]),
        ("活动状态", c["status"]),
        ("开始时间", c.get("launch_date") or "-"),
        ("结束时间", c.get("send_by") or "-"),
        ("报告生成时间", report["generated_at"]),
    ], start=3):
        ws3[f"A{i}"] = k
        ws3[f"A{i}"].font = label_font
        ws3[f"B{i}"] = v

    ws3["A9"] = "汇总指标"
    ws3["A9"].font = label_font

    kpi_headers = ["总目标", "已发送", "开信数", "点击数", "提交数", "举报数",
                   "开信率", "点击率", "提交率", "举报率"]
    kpi_vals = [
        s["total"], s["sent"], s["opened"], s["clicked"], s["submitted"], s["reported"],
        f"{s['open_rate']:.1%}", f"{s['click_rate']:.1%}",
        f"{s['submit_rate']:.1%}", f"{s['report_rate']:.1%}",
    ]
    for col, (h, v) in enumerate(zip(kpi_headers, kpi_vals), start=1):
        hc = ws3.cell(row=10, column=col, value=h)
        hc.font = label_font
        hc.fill = kpi_fill
        hc.alignment = CENTER
        ws3.cell(row=11, column=col, value=v)

    ws3.column_dimensions["A"].width = 16
    ws3.column_dimensions["B"].width = 30

    return wb
