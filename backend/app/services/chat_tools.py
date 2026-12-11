"""Tool definitions and implementations for the chatbot assistant."""
import json
from datetime import datetime
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Campaign, CampaignStatus, Result, ResultStatus, MailLog,
    EmailTemplate, LandingPage, TargetGroup, Target,
    SendingProfile, HarvestJob, HarvestJobStatus,
)
from app.models.result import MailLogStatus

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "list_campaigns",
            "description": "列出所有演习活动，包括状态、名称、目标数量",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_campaign_stats",
            "description": "获取指定活动的统计数据（发送/打开/点击/提交/举报）",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "launch_campaign",
            "description": "启动一个草稿状态的活动（draft → scheduled/running）",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "send_now_campaign",
            "description": "立即发送活动（忽略原定时间，立刻投递所有 pending 邮件）",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "pause_campaign",
            "description": "暂停正在运行的活动",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "resume_campaign",
            "description": "恢复已暂停的活动",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "complete_campaign",
            "description": "标记活动为已完成",
            "parameters": {
                "type": "object",
                "properties": {"campaign_id": {"type": "integer", "description": "活动 ID"}},
                "required": ["campaign_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_templates",
            "description": "列出所有邮件模板",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_landing_pages",
            "description": "列出所有落地页",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_groups",
            "description": "列出所有目标群组及人数",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_sending_profiles",
            "description": "列出所有 SMTP 发件配置",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_harvest_jobs",
            "description": "列出所有邮箱采集任务及状态",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "start_harvest",
            "description": "对指定域名发起邮箱采集",
            "parameters": {
                "type": "object",
                "properties": {
                    "domain": {"type": "string", "description": "目标域名，如 example.com"},
                    "sources": {"type": "string", "description": "数据源，逗号分隔，如 baidu,duckduckgo,yahoo，留空使用默认"},
                },
                "required": ["domain"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_dashboard_summary",
            "description": "获取系统总览数据：活动数、目标总数、最近采集、整体发送统计",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
]


async def execute_tool(name: str, args: dict, db: AsyncSession) -> str:
    try:
        if name == "list_campaigns":
            return await _list_campaigns(db)
        elif name == "get_campaign_stats":
            return await _get_campaign_stats(args["campaign_id"], db)
        elif name == "launch_campaign":
            return await _launch_campaign(args["campaign_id"], db)
        elif name == "send_now_campaign":
            return await _send_now_campaign(args["campaign_id"], db)
        elif name == "pause_campaign":
            return await _pause_campaign(args["campaign_id"], db)
        elif name == "resume_campaign":
            return await _resume_campaign(args["campaign_id"], db)
        elif name == "complete_campaign":
            return await _complete_campaign(args["campaign_id"], db)
        elif name == "list_templates":
            return await _list_templates(db)
        elif name == "list_landing_pages":
            return await _list_landing_pages(db)
        elif name == "list_groups":
            return await _list_groups(db)
        elif name == "list_sending_profiles":
            return await _list_sending_profiles(db)
        elif name == "list_harvest_jobs":
            return await _list_harvest_jobs(db)
        elif name == "start_harvest":
            return await _start_harvest(args["domain"], args.get("sources", ""), db)
        elif name == "get_dashboard_summary":
            return await _get_dashboard_summary(db)
        else:
            return json.dumps({"error": f"未知工具: {name}"})
    except Exception as e:
        return json.dumps({"error": str(e)})


async def _list_campaigns(db: AsyncSession) -> str:
    rows = (await db.execute(select(Campaign).order_by(Campaign.id.desc()))).scalars().all()
    result = []
    for c in rows:
        result.append({
            "id": c.id,
            "name": c.name,
            "status": c.status.value if hasattr(c.status, "value") else c.status,
            "created_at": c.created_at.strftime("%Y-%m-%d %H:%M") if c.created_at else None,
        })
    return json.dumps(result, ensure_ascii=False)


async def _get_campaign_stats(campaign_id: int, db: AsyncSession) -> str:
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})

    counts = {}
    status_map = {
        "sent": ResultStatus.sent,
        "opened": ResultStatus.opened,
        "clicked": ResultStatus.clicked,
        "submitted": ResultStatus.submitted,
        "reported": ResultStatus.reported,
        "error": ResultStatus.error,
    }
    for label, rs in status_map.items():
        q = select(func.count(Result.id)).where(
            Result.campaign_id == campaign_id,
            Result.status == rs,
        )
        counts[label] = (await db.execute(q)).scalar() or 0

    total_q = select(func.count(Result.id)).where(Result.campaign_id == campaign_id)
    total = (await db.execute(total_q)).scalar() or 0
    pending_q = select(func.count(MailLog.id)).where(
        MailLog.campaign_id == campaign_id,
        MailLog.status == "pending",
    )
    pending = (await db.execute(pending_q)).scalar() or 0

    return json.dumps({
        "campaign_id": campaign_id,
        "name": c.name,
        "status": c.status.value if hasattr(c.status, "value") else c.status,
        "total_targets": total,
        "pending": pending,
        **counts,
    }, ensure_ascii=False)


async def _launch_campaign(campaign_id: int, db: AsyncSession) -> str:
    from app.worker.tasks import schedule_campaign
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})
    if c.status != CampaignStatus.draft:
        return json.dumps({"error": f"活动当前状态为 {c.status}，只有 draft 状态可以启动"})
    schedule_campaign.delay(campaign_id)
    return json.dumps({"ok": True, "message": f"活动「{c.name}」已提交启动"})


async def _send_now_campaign(campaign_id: int, db: AsyncSession) -> str:
    from app.worker.tasks import schedule_campaign, send_scheduled_now
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})
    if c.status == CampaignStatus.completed:
        return json.dumps({"error": "活动已完成，无法立即发送"})
    if c.status == CampaignStatus.draft:
        c.launch_date = None
        c.send_by = None
        await db.commit()
        schedule_campaign.delay(campaign_id)
    else:
        send_scheduled_now.delay(campaign_id)
    return json.dumps({"ok": True, "message": f"活动「{c.name}」立即发送已触发"})


async def _pause_campaign(campaign_id: int, db: AsyncSession) -> str:
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})
    if c.status != CampaignStatus.running:
        return json.dumps({"error": f"只有 running 状态可以暂停，当前状态: {c.status}"})
    c.status = CampaignStatus.paused
    await db.commit()
    return json.dumps({"ok": True, "message": f"活动「{c.name}」已暂停"})


async def _resume_campaign(campaign_id: int, db: AsyncSession) -> str:
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})
    if c.status != CampaignStatus.paused:
        return json.dumps({"error": f"只有 paused 状态可以恢复，当前状态: {c.status}"})
    c.status = CampaignStatus.running
    await db.commit()

    from app.worker.tasks import send_campaign_email
    logs = (await db.execute(
        select(MailLog).where(
            MailLog.campaign_id == campaign_id,
            MailLog.status == MailLogStatus.pending,
        )
    )).scalars().all()
    for log in logs:
        send_campaign_email.apply_async(args=[log.id])

    return json.dumps({"ok": True, "message": f"活动「{c.name}」已恢复，重新入队 {len(logs)} 封待发邮件"})


async def _complete_campaign(campaign_id: int, db: AsyncSession) -> str:
    c = await db.get(Campaign, campaign_id)
    if not c:
        return json.dumps({"error": f"活动 {campaign_id} 不存在"})
    c.status = CampaignStatus.completed
    c.completed_at = datetime.now()
    await db.commit()
    return json.dumps({"ok": True, "message": f"活动「{c.name}」已标记完成"})


async def _list_templates(db: AsyncSession) -> str:
    rows = (await db.execute(select(EmailTemplate).order_by(EmailTemplate.id.desc()))).scalars().all()
    return json.dumps([{"id": t.id, "name": t.name, "subject": t.subject} for t in rows], ensure_ascii=False)


async def _list_landing_pages(db: AsyncSession) -> str:
    rows = (await db.execute(select(LandingPage).order_by(LandingPage.id.desc()))).scalars().all()
    return json.dumps([{"id": p.id, "name": p.name, "mode": p.mode} for p in rows], ensure_ascii=False)


async def _list_groups(db: AsyncSession) -> str:
    rows = (await db.execute(select(TargetGroup).order_by(TargetGroup.id))).scalars().all()
    result = []
    for g in rows:
        count_q = select(func.count(Target.id)).where(Target.group_id == g.id, Target.dedup_canonical_id == None)
        count = (await db.execute(count_q)).scalar() or 0
        result.append({"id": g.id, "name": g.name, "target_count": count})
    return json.dumps(result, ensure_ascii=False)


async def _list_sending_profiles(db: AsyncSession) -> str:
    rows = (await db.execute(select(SendingProfile).order_by(SendingProfile.id))).scalars().all()
    return json.dumps([{"id": p.id, "name": p.name, "host": p.host, "from_address": p.from_address} for p in rows], ensure_ascii=False)


async def _list_harvest_jobs(db: AsyncSession) -> str:
    rows = (await db.execute(select(HarvestJob).order_by(HarvestJob.id.desc()).limit(20))).scalars().all()
    return json.dumps([{
        "id": j.id,
        "domain": j.domain,
        "sources": j.sources,
        "status": j.status.value if hasattr(j.status, "value") else j.status,
        "emails_found": j.emails_found,
        "created_at": j.created_at.strftime("%Y-%m-%d %H:%M") if j.created_at else None,
    } for j in rows], ensure_ascii=False)


async def _start_harvest(domain: str, sources: str, db: AsyncSession) -> str:
    from app.worker.tasks import run_harvest_job
    job = HarvestJob(
        domain=domain.strip(),
        sources=sources.strip() if sources else "baidu,duckduckgo,yahoo",
    )
    db.add(job)
    await db.flush()
    await db.commit()
    await db.refresh(job)
    run_harvest_job.delay(job.id)
    return json.dumps({"ok": True, "job_id": job.id, "message": f"采集任务已提交，域名: {domain}"})


async def _get_dashboard_summary(db: AsyncSession) -> str:
    campaign_count = (await db.execute(select(func.count(Campaign.id)))).scalar() or 0
    running_count = (await db.execute(
        select(func.count(Campaign.id)).where(Campaign.status == CampaignStatus.running)
    )).scalar() or 0
    target_count = (await db.execute(
        select(func.count(Target.id)).where(Target.dedup_canonical_id == None)
    )).scalar() or 0
    harvest_count = (await db.execute(select(func.count(HarvestJob.id)))).scalar() or 0
    sent_count = (await db.execute(
        select(func.count(Result.id)).where(Result.status.notin_([ResultStatus.scheduled, ResultStatus.sending]))
    )).scalar() or 0
    clicked_count = (await db.execute(
        select(func.count(Result.id)).where(Result.status.in_([ResultStatus.clicked, ResultStatus.submitted]))
    )).scalar() or 0

    return json.dumps({
        "total_campaigns": campaign_count,
        "running_campaigns": running_count,
        "total_targets": target_count,
        "total_harvest_jobs": harvest_count,
        "emails_sent": sent_count,
        "emails_clicked": clicked_count,
    }, ensure_ascii=False)
