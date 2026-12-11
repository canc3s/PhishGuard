from datetime import datetime
import csv
import io
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Campaign, CampaignStatus, EmailTemplate, Event, LandingPage, MailLog, Result, ResultStatus, Target
from app.models.result import MailLogStatus
from app.schemas.campaign import (
    CampaignCreate, CampaignOut, CampaignStats, CampaignUpdate, CampaignReschedule, ResultOut,
    QuickPreviewRequest, QuickPreviewResponse, QuickLaunchRequest, QuickLaunchResponse,
    QuickLaunchLogOut,
)
from app.services.auth import get_current_user

router = APIRouter(prefix="/campaigns", tags=["campaigns"])


@router.post("/ai-preview", response_model=QuickPreviewResponse)
async def ai_preview(
    body: QuickPreviewRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    from app.services.ai_template import generate_template, LLMNotConfigured, LLMError
    from app.services.ai_landing import generate_landing_page, validate_pair
    from app.services.ai_context import build_runtime_context
    from app.services.ai_creative import build_creative_briefs

    if not body.prompt.strip():
        raise HTTPException(400, "需求描述不能为空")

    collect_fields = body.collect_fields or ['username', 'password']

    try:
        email_brief, landing_brief = build_creative_briefs()
        runtime_context = build_runtime_context()

        # Sequential: email first so landing page can anchor to its scenario.
        tmpl = await generate_template(
            body.prompt, db, body.refine_prompt, body.current_template_html,
            email_brief, runtime_context
        )
        email_scene = f"场景名：{tmpl['name']}；主题：{tmpl['subject']}"
        lp = await generate_landing_page(
            body.prompt, db, body.refine_prompt, body.current_landing_html,
            landing_brief, runtime_context,
            collect_fields=collect_fields,
            email_scene=email_scene,
        )

        # Self-validation: check consistency + fields + tone; auto-apply fix if found.
        validation = await validate_pair(
            body.prompt, tmpl["subject"], tmpl["html"],
            lp["html"], collect_fields, db,
        )
        validation_notes = validation.get("issues") or []
        if not validation.get("ok") and validation.get("fixed_landing_html"):
            lp["html"] = validation["fixed_landing_html"]

    except LLMNotConfigured as e:
        raise HTTPException(503, str(e))
    except LLMError as e:
        raise HTTPException(502, str(e))

    return QuickPreviewResponse(
        template_name=tmpl["name"],
        template_subject=tmpl["subject"],
        template_html=tmpl["html"],
        template_text=tmpl["text"],
        landing_page_name=lp["name"],
        landing_page_html=lp["html"],
        landing_page_redirect_url=lp["redirect_url"],
        validation_notes=validation_notes,
    )


@router.post("/quick-launch", response_model=QuickLaunchResponse, status_code=201)
async def quick_launch(
    body: QuickLaunchRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    from app.models import EmailTemplate, LandingPage, Campaign, CampaignStatus
    from app.models.quick_launch_log import QuickLaunchLog
    from app.worker.tasks import schedule_campaign

    def naive(dt):
        return dt.replace(tzinfo=None) if dt and dt.tzinfo else dt

    tmpl = EmailTemplate(
        name=body.template_name,
        subject=body.template_subject,
        html=body.template_html,
        text=body.template_text,
    )
    db.add(tmpl)
    await db.flush()

    lp = LandingPage(
        name=body.landing_page_name,
        html=body.landing_page_html,
        redirect_url=body.landing_page_redirect_url,
        mode="static",
        capture_credentials=True,
    )
    db.add(lp)
    await db.flush()

    campaign = Campaign(
        name=body.name,
        template_id=tmpl.id,
        landing_page_id=lp.id,
        sending_profile_id=body.sending_profile_id,
        target_group_id=body.target_group_id,
        launch_date=naive(body.launch_date),
        send_by=naive(body.send_by),
        send_window_start=body.send_window_start,
        send_window_end=body.send_window_end,
        send_weekdays=body.send_weekdays,
        status=CampaignStatus.scheduled,
    )
    db.add(campaign)
    await db.flush()

    log = QuickLaunchLog(
        campaign_id=campaign.id,
        prompt=body.prompt,
        campaign_name=body.name,
    )
    db.add(log)
    await db.commit()
    await db.refresh(campaign)

    schedule_campaign.delay(campaign.id)

    return QuickLaunchResponse(
        campaign_id=campaign.id,
        template_id=tmpl.id,
        landing_page_id=lp.id,
    )


@router.get("/quick-launch/history", response_model=list[QuickLaunchLogOut])
async def quick_launch_history(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.models.quick_launch_log import QuickLaunchLog
    rows = (await db.execute(
        select(QuickLaunchLog).order_by(QuickLaunchLog.id.desc()).limit(20)
    )).scalars().all()
    return rows


@router.get("/", response_model=list[CampaignOut])
async def list_campaigns(db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(Campaign, EmailTemplate.name, LandingPage.name)
        .outerjoin(EmailTemplate, Campaign.template_id == EmailTemplate.id)
        .outerjoin(LandingPage, Campaign.landing_page_id == LandingPage.id)
        .order_by(Campaign.id.desc())
    )).all()
    result = []
    for campaign, tmpl_name, lp_name in rows:
        out = CampaignOut.model_validate(campaign)
        out.template_name = tmpl_name
        out.landing_page_name = lp_name
        result.append(out)
    return result


@router.post("/", response_model=CampaignOut, status_code=201)
async def create_campaign(body: CampaignCreate, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = Campaign(**body.model_dump())
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return c


@router.get("/{cid}", response_model=CampaignOut)
async def get_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    row = (await db.execute(
        select(Campaign, EmailTemplate.name, LandingPage.name)
        .outerjoin(EmailTemplate, Campaign.template_id == EmailTemplate.id)
        .outerjoin(LandingPage, Campaign.landing_page_id == LandingPage.id)
        .where(Campaign.id == cid)
    )).first()
    if not row:
        raise HTTPException(404)
    campaign, tmpl_name, lp_name = row
    out = CampaignOut.model_validate(campaign)
    out.template_name = tmpl_name
    out.landing_page_name = lp_name
    return out


@router.put("/{cid}", response_model=CampaignOut)
async def update_campaign(
    cid: int, body: CampaignUpdate,
    db: AsyncSession = Depends(get_db), _=Depends(get_current_user),
):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    if c.status not in (CampaignStatus.draft, CampaignStatus.scheduled):
        raise HTTPException(400, "Cannot edit a running or completed campaign")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(c, k, v)
    await db.commit()
    await db.refresh(c)
    return c


@router.put("/{cid}/reschedule", response_model=CampaignOut)
async def reschedule_campaign(
    cid: int, body: CampaignReschedule,
    db: AsyncSession = Depends(get_db), _=Depends(get_current_user),
):
    """Adjust timing (start/deadline/window/weekdays) of a campaign that has
    already been launched, re-spreading only mail not yet sent.

    Already-sent/sending/failed MailLogs are untouched. Pending ones get a
    fresh scheduled_at and are re-enqueued; the stale in-flight ETA task for
    the old scheduled_at is left in Celery's queue (revoking a specific ETA
    task isn't reliable across worker restarts) but is fenced off by
    send_campaign_email's claim, which rejects any task whose
    expected_scheduled_at no longer matches the maillog's current value.
    """
    from app.worker.tasks import send_campaign_email, CST, _now_cst
    from app.services.scheduler import generate_send_schedule

    c = (await db.execute(
        select(Campaign).where(Campaign.id == cid).with_for_update()
    )).scalar_one_or_none()
    if not c:
        raise HTTPException(404)
    if c.status not in (CampaignStatus.scheduled, CampaignStatus.running, CampaignStatus.paused):
        raise HTTPException(400, f"Cannot reschedule a {c.status} campaign")

    for k, v in body.model_dump(exclude_none=True).items():
        setattr(c, k, v)

    pending_logs = (await db.execute(
        select(MailLog)
        .where(MailLog.campaign_id == cid, MailLog.status == MailLogStatus.pending)
        .with_for_update()
        .order_by(MailLog.id)
    )).scalars().all()

    if pending_logs:
        # Clamp to now: only remaining, undelivered mail is being re-spread,
        # so any portion of the original window that has already elapsed
        # must not count as available capacity — otherwise it gets mapped
        # to already-past scheduled_at values, which Celery fires immediately
        # as a burst, defeating a "slow down" reschedule.
        launch = max(c.launch_date or _now_cst(), _now_cst())
        send_by = max(c.send_by or launch, launch)
        new_times = generate_send_schedule(
            total=len(pending_logs),
            launch_date=launch,
            send_by=send_by,
            window_start=c.send_window_start,
            window_end=c.send_window_end,
            weekdays_str=c.send_weekdays,
        )
        for log, send_at in zip(pending_logs, new_times):
            log.scheduled_at = send_at

    await db.commit()

    for log in pending_logs:
        send_campaign_email.apply_async(
            args=[log.id, log.scheduled_at.isoformat()],
            eta=log.scheduled_at.replace(tzinfo=CST),
        )

    await db.refresh(c)
    return c


@router.post("/{cid}/send-now")
async def send_campaign_now(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.worker.tasks import schedule_campaign, send_scheduled_now
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    if c.status not in (CampaignStatus.draft, CampaignStatus.scheduled, CampaignStatus.running, CampaignStatus.paused):
        raise HTTPException(400, f"Campaign is already {c.status}")
    if c.status == CampaignStatus.draft:
        # No mail logs yet — clear timing and mark scheduled so a rapid second click
        # hits the else branch (send_scheduled_now) instead of dispatching a second
        # schedule_campaign, which would create duplicate Result/MailLog rows.
        c.launch_date = None
        c.send_by = None
        c.status = CampaignStatus.scheduled
        await db.commit()
        try:
            schedule_campaign.delay(cid)
        except Exception:
            c.status = CampaignStatus.draft
            await db.commit()
            raise HTTPException(503, "消息队列暂时不可用，请稍后重试")
    else:
        # Already scheduled — re-enqueue existing pending mail logs without ETA
        send_scheduled_now.delay(cid)
    return {"status": "sending"}


@router.post("/{cid}/launch")
async def launch_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    from app.worker.tasks import schedule_campaign
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    if c.status != CampaignStatus.draft:
        raise HTTPException(400, f"只有草稿状态的活动可以启动（当前状态: {c.status}）")
    c.status = CampaignStatus.scheduled
    await db.commit()
    schedule_campaign.delay(cid)
    return {"status": "scheduled"}


@router.post("/{cid}/complete")
async def complete_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    c.status = CampaignStatus.completed
    c.completed_at = datetime.utcnow()
    await db.commit()
    return {"status": "completed"}


@router.post("/{cid}/pause")
async def pause_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    if c.status != CampaignStatus.running:
        raise HTTPException(400, "Only running campaigns can be paused")
    c.status = CampaignStatus.paused
    await db.commit()
    return {"status": "paused"}


@router.post("/{cid}/resume")
async def resume_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    if c.status != CampaignStatus.paused:
        raise HTTPException(400, "Only paused campaigns can be resumed")
    c.status = CampaignStatus.running
    await db.commit()

    # Re-enqueue any pending MailLog entries that were skipped while paused,
    # keeping their original scheduled_at instead of sending immediately —
    # otherwise a pause/resume cycle would blow past a deliberately slowed
    # send rate and dump everything at once.
    from app.worker.tasks import send_campaign_email, CST
    logs = (await db.execute(
        select(MailLog).where(
            MailLog.campaign_id == cid,
            MailLog.status == MailLogStatus.pending,
        )
    )).scalars().all()
    for log in logs:
        send_campaign_email.apply_async(
            args=[log.id, log.scheduled_at.isoformat()],
            eta=log.scheduled_at.replace(tzinfo=CST),
        )

    return {"status": "running"}


@router.delete("/{cid}", status_code=204)
async def delete_campaign(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    await db.delete(c)
    await db.commit()


@router.get("/{cid}/stats", response_model=CampaignStats)
async def campaign_stats(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)

    async def count(status):
        return (await db.execute(
            select(func.count()).where(Result.campaign_id == cid, Result.status == status)
        )).scalar() or 0

    async def count_at_least(statuses):
        return (await db.execute(
            select(func.count()).where(Result.campaign_id == cid, Result.status.in_(statuses))
        )).scalar() or 0

    total = (await db.execute(select(func.count()).where(Result.campaign_id == cid))).scalar() or 0
    return CampaignStats(
        total=total,
        sent=await count_at_least(["sent", "opened", "clicked", "submitted", "reported"]),
        opened=await count_at_least(["opened", "clicked", "submitted", "reported"]),
        clicked=await count_at_least(["clicked", "submitted", "reported"]),
        submitted=await count_at_least(["submitted", "reported"]),
        reported=await count(ResultStatus.reported),
        errors=await count(ResultStatus.error),
    )


@router.get("/{cid}/results", response_model=list[ResultOut])
async def campaign_results(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    rows = (await db.execute(
        select(Result, Target.email, Target.whitelisted, MailLog.scheduled_at, MailLog.error, MailLog.retry_count)
        .join(Target, Result.target_id == Target.id)
        .outerjoin(MailLog, MailLog.result_id == Result.id)
        .where(Result.campaign_id == cid).order_by(Result.id)
    )).all()
    return [
        ResultOut(
            id=r.id, rid=r.rid, target_id=r.target_id,
            target_email=email, target_whitelisted=whitelisted, status=r.status,
            ip=r.ip, modified_at=r.modified_at,
            scheduled_at=scheduled_at,
            send_error=error or None,
            retry_count=retry_count or 0,
        )
        for r, email, whitelisted, scheduled_at, error, retry_count in rows
    ]


@router.get("/{cid}/timeline")
async def campaign_timeline(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    # "Email Opened" events dominate by volume (pixel reloads) and can crowd
    # higher-value events out of a flat time-ordered LIMIT. Order low-value
    # noise after high-value events so the 500-row cap always keeps the
    # latter first, regardless of how large either group grows.
    NOISE = ("Email Sent", "Email Opened")
    priority = case((Event.event_type.in_(NOISE), 1), else_=0)

    rows = (await db.execute(
        select(Event, Target.email)
        .join(Result, Event.result_id == Result.id)
        .join(Target, Result.target_id == Target.id)
        .where(Event.campaign_id == cid)
        .order_by(priority, Event.time.desc())
        .limit(500)
    )).all()
    return [
        {"id": e.id, "type": e.event_type, "ip": e.ip, "time": e.time, "details": e.details, "target_email": email}
        for e, email in rows
    ]


@router.get("/{cid}/results/export")
async def export_results_csv(cid: int, db: AsyncSession = Depends(get_db), _=Depends(get_current_user)):
    c = await db.get(Campaign, cid)
    if not c:
        raise HTTPException(404)
    rows = (await db.execute(
        select(Result, Target.email, Target.first_name, Target.last_name, Target.department)
        .join(Target, Result.target_id == Target.id)
        .where(Result.campaign_id == cid).order_by(Result.id)
    )).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["email", "first_name", "last_name", "department", "status", "ip", "modified_at", "rid"])
    for r, email, first_name, last_name, dept in rows:
        writer.writerow([email, first_name or "", last_name or "", dept or "", r.status, r.ip or "", r.modified_at, r.rid])

    output.seek(0)
    filename = f"campaign_{cid}_results.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
