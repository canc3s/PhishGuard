"""Celery tasks for campaign email sending and email harvesting."""
import asyncio
import json
import secrets
from datetime import datetime, timezone, timedelta

CST = timezone(timedelta(hours=8))

# A 'sending' maillog is only reclaimable once its claim is this old — the
# actual signal of a crashed worker, vs. a near-simultaneous duplicate
# delivery of the same task (send itself takes well under a second).
STALE_CLAIM = timedelta(minutes=5)

def _now_cst() -> datetime:
    return datetime.now(CST).replace(tzinfo=None)

from celery import shared_task
from sqlalchemy import select, text
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings
from app.models import Campaign, CampaignStatus, HarvestJob, HarvestJobStatus, MailLog, Result, ResultStatus, Target
from app.models.result import MailLogStatus
from app.services.email_sender import send_email
from app.services.harvester_client import run_harvest
from app.services.scheduler import generate_send_schedule
from app.services.template_renderer import build_email_context, render
from app.worker.celery_app import celery_app

# NullPool: each asyncio.run() call gets fresh connections — avoids "attached to different loop" errors
def _make_session():
    engine = create_async_engine(settings.database_url, poolclass=NullPool)
    return async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def _get_phish_base_url(session: AsyncSession) -> str:
    row = (await session.execute(
        text("SELECT value FROM system_settings WHERE key = 'phish_base_url'")
    )).fetchone()
    if row and row[0]:
        return row[0].rstrip("/")
    return settings.phish_base_url.rstrip("/")


def _run(coro):
    return asyncio.run(coro)


@celery_app.task(bind=True, max_retries=0)
def schedule_campaign(self, campaign_id: int):
    """Create MailLog entries with calculated send times, then launch sending."""
    _run(_schedule_campaign_async(campaign_id))


async def _schedule_campaign_async(campaign_id: int):
    async with _make_session()() as session:
        # Lock the campaign row so concurrent schedule_campaign tasks serialize here.
        # The first to acquire proceeds; the second will find already_scheduled=True.
        campaign = (await session.execute(
            select(Campaign).where(Campaign.id == campaign_id).with_for_update()
        )).scalar_one_or_none()
        if not campaign:
            return

        # Idempotency guard: if Results already exist for this campaign a previous
        # schedule_campaign call already ran (e.g. double-click or task re-delivery).
        # Skip creation so we never produce duplicate Result/MailLog rows.
        already_scheduled = (await session.execute(
            select(Result.id).where(Result.campaign_id == campaign_id).limit(1)
        )).first()

        if not already_scheduled:
            targets = (
                await session.execute(
                    select(Target).where(
                        Target.group_id == campaign.target_group_id,
                        Target.dedup_canonical_id.is_(None),
                        Target.whitelisted.is_(False),
                    )
                )
            ).scalars().all()

            launch = campaign.launch_date or _now_cst()
            send_by = campaign.send_by or launch

            schedule = generate_send_schedule(
                total=len(targets),
                launch_date=launch,
                send_by=send_by,
                window_start=campaign.send_window_start,
                window_end=campaign.send_window_end,
                weekdays_str=campaign.send_weekdays,
            )

            for target, send_at in zip(targets, schedule):
                rid = secrets.token_urlsafe(8)[:8]
                result = Result(
                    campaign_id=campaign_id,
                    target_id=target.id,
                    rid=rid,
                    status=ResultStatus.scheduled,
                )
                session.add(result)
                await session.flush()

                maillog = MailLog(
                    campaign_id=campaign_id,
                    result_id=result.id,
                    scheduled_at=send_at,
                )
                session.add(maillog)

        campaign.status = CampaignStatus.running
        await session.commit()

    # Enqueue individual send tasks with ETAs
    async with _make_session()() as session:
        logs = (
            await session.execute(
                select(MailLog).where(
                    MailLog.campaign_id == campaign_id,
                    MailLog.status == MailLogStatus.pending,
                )
            )
        ).scalars().all()
        for log in logs:
            send_campaign_email.apply_async(
                args=[log.id, log.scheduled_at.isoformat()],
                eta=log.scheduled_at.replace(tzinfo=CST),
            )


@celery_app.task(bind=True, max_retries=3, default_retry_delay=60)
def send_campaign_email(self, maillog_id: int, expected_scheduled_at: str = None):
    """Send a single campaign email. Retries up to 3 times on failure.

    `expected_scheduled_at` fences against stale ETA tasks left over from a
    reschedule: if a campaign's timing is adjusted while running, in-flight
    Celery ETA tasks for the old schedule can't be revoked reliably (worker
    restarts lose in-memory revoke state), so the claim itself must reject
    any task whose scheduled_at no longer matches the maillog's current one.
    """
    _run(_send_email_async(self, maillog_id, expected_scheduled_at))


async def _send_email_async(task, maillog_id: int, expected_scheduled_at: str = None):
    from app.models import SendingProfile, EmailTemplate
    from app.models.attachment import TemplateAttachment

    async with _make_session()() as session:
        # Single JOIN query replaces 6 serial session.get calls
        row = (await session.execute(
            select(MailLog, Result, Campaign, Target, SendingProfile, EmailTemplate)
            .join(Result, MailLog.result_id == Result.id)
            .join(Campaign, MailLog.campaign_id == Campaign.id)
            .join(Target, Result.target_id == Target.id)
            .join(SendingProfile, Campaign.sending_profile_id == SendingProfile.id)
            .join(EmailTemplate, Campaign.template_id == EmailTemplate.id)
            .where(MailLog.id == maillog_id)
        )).first()

        if not row:
            return
        log, result, campaign, target, profile, template = row

        if log.status == MailLogStatus.sent:
            return

        # Honour pause: if the campaign was paused after this task was enqueued,
        # roll back to pending so resume can re-enqueue it.
        if campaign.status == CampaignStatus.paused:
            log.status = MailLogStatus.pending
            result.status = ResultStatus.scheduled
            await session.commit()
            return

        # Atomic claim: only the task that wins this UPDATE proceeds to send.
        # Prevents double-sending when multiple tasks race for the same maillog
        # (e.g. after send_scheduled_now re-queues pending logs that already have
        # ETA tasks in flight, or on task re-delivery due to task_acks_late=True).
        # A maillog already 'sending' is only re-claimable once its claim is
        # stale (STALE_CLAIM old) — that's the actual signal of a crashed worker.
        # Without the staleness check, a near-simultaneous duplicate delivery
        # would see 'sending' (set moments ago by the winning copy) and send
        # a second real email with no protection at all.
        #
        # scheduled_at is also checked as a fencing token: if the campaign's
        # timing was adjusted after this task was enqueued, this maillog's
        # scheduled_at no longer matches what the task was dispatched with,
        # so the stale ETA task backs off instead of sending on the old clock.
        claim_sql = (
            "UPDATE maillogs SET status = 'sending', claimed_at = :now "
            "WHERE id = :id AND (status = 'pending' OR (status = 'sending' AND COALESCE(claimed_at, '-infinity') < :stale_before))"
        )
        params = {"id": maillog_id, "now": _now_cst(), "stale_before": _now_cst() - STALE_CLAIM}
        if expected_scheduled_at is not None:
            claim_sql += " AND scheduled_at = :expected_at"
            params["expected_at"] = datetime.fromisoformat(expected_scheduled_at)
        claimed = await session.execute(text(claim_sql), params)
        if claimed.rowcount == 0:
            return  # Another task already claimed this maillog and hasn't gone stale

        att_rows = (await session.execute(
            select(TemplateAttachment).where(TemplateAttachment.template_id == template.id)
        )).scalars().all()
        attachments = [
            {"filename": a.filename, "content_type": a.content_type, "data": a.data}
            for a in att_rows
        ]

        ctx = build_email_context(target, result.rid, await _get_phish_base_url(session), campaign.id)
        subject = render(template.subject, ctx)
        html_body = render(template.html, ctx)
        text_body = render(template.text, ctx)

        try:
            result.status = ResultStatus.sending
            log.status = MailLogStatus.sending
            await session.commit()

            send_email(profile, target.email, subject, html_body, text_body, attachments or None)

            result.status = ResultStatus.sent
            log.status = MailLogStatus.sent
            log.sent_at = _now_cst()
        except Exception as exc:
            log.retry_count += 1
            log.error = str(exc)[:500]
            result.status = ResultStatus.error
            if log.retry_count >= 3:
                log.status = MailLogStatus.failed
                await session.commit()
                return  # already marked failed; don't call retry() (would raise MaxRetriesExceededError)
            log.status = MailLogStatus.pending
            await session.commit()
            # First retry: 60s, second: 120s
            raise task.retry(exc=exc, countdown=60 * (2 ** (log.retry_count - 1)))

        await session.commit()


@celery_app.task(bind=True)
def run_harvest_job(self, job_id: int = None, schedule_id: int = None):
    """Call theHarvester REST API and store results.

    Can be triggered directly with job_id, or from a HarvestSchedule via schedule_id.
    """
    _run(_run_harvest_async(job_id=job_id, schedule_id=schedule_id))


async def _run_harvest_async(job_id: int = None, schedule_id: int = None):
    async with _make_session()() as session:
        if schedule_id and not job_id:
            from app.models.harvest import HarvestSchedule
            sched = await session.get(HarvestSchedule, schedule_id)
            if not sched:
                return
            job = HarvestJob(domain=sched.domain, sources=sched.sources)
            session.add(job)
            await session.flush()
            job_id = job.id
            sched.last_run = _now_cst()

        job = await session.get(HarvestJob, job_id)
        if not job:
            return

        job.status = HarvestJobStatus.running
        await session.commit()

        try:
            data = await run_harvest(job.domain, job.sources)
            emails = data.get("emails", [])
            job.emails_found = len(emails)
            job.result_json = json.dumps(data)
            job.status = HarvestJobStatus.done
        except Exception as exc:
            job.status = HarvestJobStatus.failed
            job.error = str(exc)[:500]

        job.finished_at = _now_cst()
        await session.commit()


@celery_app.task(bind=True, max_retries=0)
def send_scheduled_now(self, campaign_id: int):
    """Re-enqueue all pending MailLog entries immediately (ignore future ETAs)."""
    _run(_send_scheduled_now_async(campaign_id))


async def _send_scheduled_now_async(campaign_id: int):
    async with _make_session()() as session:
        logs = (await session.execute(
            select(MailLog).where(
                MailLog.campaign_id == campaign_id,
                MailLog.status == MailLogStatus.pending,
            )
        )).scalars().all()
        for log in logs:
            send_campaign_email.apply_async(args=[log.id, log.scheduled_at.isoformat()])

        campaign = await session.get(Campaign, campaign_id)
        if campaign:
            campaign.status = CampaignStatus.running
        await session.commit()


# ── Routine Phishing ────────────────────────────────────────────────────────

@celery_app.task(bind=True, max_retries=0)
def run_routine_phishing_job(self, schedule_id: int):
    _run(_run_routine_phishing_async(schedule_id))


async def _run_routine_phishing_async(schedule_id: int):
    from datetime import timedelta
    from app.models.routine_phishing import RoutinePhishingSchedule, RoutinePhishingRunLog, RoutinePhishingRunStatus
    from app.models import EmailTemplate, LandingPage, Campaign, CampaignStatus

    async with _make_session()() as session:
        schedule = await session.get(RoutinePhishingSchedule, schedule_id)
        if not schedule or not schedule.enabled:
            return

        # Create run log first so failures are always recorded
        run_log = RoutinePhishingRunLog(
            schedule_id=schedule_id,
            status=RoutinePhishingRunStatus.running,
        )
        session.add(run_log)
        schedule.last_run = _now_cst()
        await session.flush()
        await session.commit()

        prompt = (schedule.scenario_hint or "").strip() or (
            "自行构思一个贴近企业内部的钓鱼演练场景，"
            "模拟真实系统通知（如密码重置、报销审批、绩效评估等），"
            "语气正式，有紧迫感，目的是测试员工的安全意识"
        )

        try:
            from app.services.ai_template import generate_template
            from app.services.ai_landing import generate_landing_page
            from app.services.ai_context import build_runtime_context
            from app.services.ai_creative import build_creative_briefs

            # AI generate template and landing page (each uses its own httpx client, db=None avoids session sharing)
            email_brief, landing_brief = build_creative_briefs()
            runtime_context = build_runtime_context()
            tmpl_data, lp_data = await asyncio.gather(
                generate_template(
                    prompt, db=None, creative_brief=email_brief,
                    runtime_context=runtime_context,
                ),
                generate_landing_page(
                    prompt, db=None, creative_brief=landing_brief,
                    runtime_context=runtime_context,
                ),
            )

            now = _now_cst()
            campaign_name = f"{schedule.name} {now.strftime('%Y-%m-%d %H:%M')}"

            tmpl = EmailTemplate(
                name=tmpl_data["name"],
                subject=tmpl_data["subject"],
                html=tmpl_data["html"],
                text=tmpl_data["text"],
            )
            session.add(tmpl)
            await session.flush()

            lp = LandingPage(
                name=lp_data["name"],
                html=lp_data["html"],
                redirect_url=lp_data.get("redirect_url", "/"),
                mode="static",
                capture_credentials=True,
            )
            session.add(lp)
            await session.flush()

            send_by = now + timedelta(days=schedule.campaign_duration_days)
            campaign = Campaign(
                name=campaign_name,
                template_id=tmpl.id,
                landing_page_id=lp.id,
                sending_profile_id=schedule.sending_profile_id,
                target_group_id=schedule.target_group_id,
                launch_date=now,
                send_by=send_by,
                send_window_start=schedule.send_window_start,
                send_window_end=schedule.send_window_end,
                send_weekdays=schedule.send_weekdays,
                status=CampaignStatus.scheduled,
            )
            session.add(campaign)
            await session.flush()

            run_log.status = RoutinePhishingRunStatus.success
            run_log.campaign_id = campaign.id
            run_log.prompt_used = prompt
            run_log.finished_at = _now_cst()
            await session.commit()

            schedule_campaign.delay(campaign.id)

        except Exception as exc:
            run_log.status = RoutinePhishingRunStatus.failed
            run_log.error = str(exc)[:500]
            run_log.finished_at = _now_cst()
            await session.commit()
            raise


# ── phish-server Health Check ────────────────────────────────────────────────

@celery_app.task(bind=True, max_retries=0)
def check_phish_health(self):
    _run(_check_phish_health_async())


async def _check_phish_health_async():
    import httpx
    from sqlalchemy import text

    async with _make_session()() as session:
        rows = (await session.execute(
            text("""
                SELECT key, value FROM system_settings
                WHERE key IN (
                    'monitor_health_url', 'monitor_interval_minutes',
                    'monitor_alert_error_rate', 'monitor_alert_rate_limit_rate'
                )
            """)
        )).fetchall()
        cfg = {r[0]: r[1] for r in rows}

    health_url = cfg.get("monitor_health_url", "http://phish-server:8080/health").strip()
    interval_min = int(cfg.get("monitor_interval_minutes") or "5")
    alert_error_rate = float(cfg.get("monitor_alert_error_rate") or "0.1")
    alert_rl_rate = float(cfg.get("monitor_alert_rate_limit_rate") or "0.2")

    # Check whether enough time has elapsed since last run
    async with _make_session()() as session:
        from sqlalchemy import text as sqlt
        last_row = (await session.execute(
            sqlt("SELECT value FROM system_settings WHERE key = 'monitor_last_result'")
        )).fetchone()
        if last_row and last_row[0]:
            try:
                prev = json.loads(last_row[0])
                prev_ts = prev.get("checked_at_ts", 0)
                if _now_cst().timestamp() - prev_ts < interval_min * 60 - 5:
                    return  # not time yet
            except Exception:
                pass

    result: dict = {
        "checked_at": _now_cst().isoformat(),
        "checked_at_ts": _now_cst().timestamp(),
        "health_url": health_url,
        "status": "unknown",
        "anomalies": [],
    }

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(health_url)
        if resp.status_code != 200:
            result["status"] = "unreachable"
            result["anomalies"].append(f"HTTP {resp.status_code}")
        else:
            data = resp.json()
            result["status"] = data.get("status", "unknown")
            result["metrics"] = data

            total = data.get("requests_total", 0)
            errors = data.get("errors_total", 0)
            rl_hits = data.get("rate_limit_hits", 0)

            if total > 0:
                err_rate = errors / total
                rl_rate = rl_hits / total
                if err_rate > alert_error_rate:
                    result["anomalies"].append(f"error_rate={err_rate:.1%} > threshold {alert_error_rate:.1%}")
                if rl_rate > alert_rl_rate:
                    result["anomalies"].append(f"rate_limit_rate={rl_rate:.1%} > threshold {alert_rl_rate:.1%}")
    except Exception as exc:
        result["status"] = "unreachable"
        result["anomalies"].append(str(exc))

    # Save last result
    async with _make_session()() as session:
        from sqlalchemy import text as sqlt
        from app.models.setting import SystemSetting
        row = await session.get(SystemSetting, "monitor_last_result")
        payload = json.dumps(result, ensure_ascii=False)
        if row:
            row.value = payload
        else:
            session.add(SystemSetting(key="monitor_last_result", value=payload))
        await session.commit()

    # Fire webhook if anomalies detected
    if result["anomalies"]:
        async with _make_session()() as session:
            from sqlalchemy import text as sqlt
            rows = (await session.execute(
                sqlt("SELECT key, value FROM system_settings WHERE key IN ('webhook_url','webhook_secret')")
            )).fetchall()
            wh = {r[0]: r[1] for r in rows}
        webhook_url = wh.get("webhook_url", "").strip()
        webhook_secret = wh.get("webhook_secret", "").strip()
        if webhook_url:
            import hashlib, hmac as _hmac
            payload_dict = {
                "event": "PhishServerAnomaly",
                "health_url": health_url,
                "status": result["status"],
                "anomalies": result["anomalies"],
                "time": result["checked_at"],
            }
            body_bytes = json.dumps(payload_dict, ensure_ascii=False).encode()
            headers = {
                "Content-Type": "application/json",
                "X-PhishGuard-Event": "PhishServerAnomaly",
            }
            if webhook_secret:
                sig = _hmac.new(webhook_secret.encode(), body_bytes, hashlib.sha256).hexdigest()
                headers["X-PhishGuard-Signature"] = f"sha256={sig}"
            try:
                async with httpx.AsyncClient(timeout=8) as client:
                    await client.post(webhook_url, content=body_bytes, headers=headers)
            except Exception:
                pass


@celery_app.task(bind=True, max_retries=0)
def sync_dept_task(self, user_list: list[str]):
    """通过配置的组织架构同步接口拉取 t1-t4 部门层级（限速 1 req/s）。"""
    _run(_sync_dept_async(user_list))


async def _sync_dept_async(user_list: list[str]):
    import httpx
    from sqlalchemy import update
    from app.models.employee import Employee

    url = settings.dept_sync_api_url
    token = settings.dept_sync_api_token
    if not url or not token:
        return
    async with _make_session()() as session:
        async with httpx.AsyncClient() as client:
            for i, user_id in enumerate(user_list):
                if i > 0:
                    await asyncio.sleep(1)
                try:
                    r = await client.get(url, params={"user": user_id},
                                         headers={"XINFO": token}, timeout=8)
                    body = r.json()
                    if body.get("status") == 0 and body.get("data"):
                        parts = [s.strip() for s in body["data"].split(",")]
                        parts += [""] * (4 - len(parts))
                        t1, t2, t3, t4 = parts[:4]
                        await session.execute(
                            update(Employee).where(Employee.user == user_id)
                            .values(t1=t1, t2=t2, t3=t3, t4=t4)
                        )
                except Exception:
                    pass
        await session.commit()


@celery_app.task(bind=True, max_retries=0)
def sync_group_dept_task(self, gid: int):
    """通过配置的组织架构同步接口补全群组目标的部门信息（限速 1 req/s）。"""
    _run(_sync_group_dept_async(gid))


async def _sync_group_dept_async(gid: int):
    import httpx
    from sqlalchemy.dialects.postgresql import insert as pg_insert
    from app.models import Target
    from app.models.employee import Employee

    url = settings.dept_sync_api_url
    token = settings.dept_sync_api_token
    if not url or not token:
        return
    async with _make_session()() as session:
        targets = (await session.execute(
            select(Target).where(
                Target.group_id == gid,
                Target.dedup_canonical_id.is_(None),
            )
        )).scalars().all()

        if not targets:
            return

        async with httpx.AsyncClient() as client:
            # Pre-fetch usernames from existing employee rows keyed by user prefix.
            # The canonical row may have a different email domain than the target,
            # so we look up by user (local-part) not by email.
            user_ids = [t.email.split("@")[0] for t in targets]
            existing_usernames: dict[str, str] = {
                e.user: e.username
                for e in (await session.execute(
                    select(Employee).where(
                        Employee.user.in_(user_ids),
                        Employee.username != "",
                    )
                )).scalars().all()
            }

            for i, target in enumerate(targets):
                if i > 0:
                    await asyncio.sleep(1)
                user_id = target.email.split("@")[0]
                try:
                    r = await client.get(url, params={"user": user_id},
                                         headers={"XINFO": token}, timeout=8)
                    body = r.json()
                    if not (body.get("status") == 0 and body.get("data")):
                        continue
                    parts = [s.strip() for s in body["data"].split(",")]
                    parts += [""] * (4 - len(parts))
                    t1, t2, t3, t4 = parts[:4]
                except Exception:
                    continue

                username = existing_usernames.get(user_id, "")
                stmt = pg_insert(Employee).values(
                    email=target.email, user=user_id,
                    username=username, emp="", t1=t1, t2=t2, t3=t3, t4=t4,
                )
                stmt = stmt.on_conflict_do_update(
                    index_elements=["email"],
                    set_={"user": stmt.excluded.user,
                          "t1": stmt.excluded.t1, "t2": stmt.excluded.t2,
                          "t3": stmt.excluded.t3, "t4": stmt.excluded.t4,
                          "username": stmt.excluded.username},
                )
                await session.execute(stmt)
                from app.services.dedup import best_dept_values
                target.department = best_dept_values(t1, t2, t3, t4)

        # Flush API upserts so the subsequent select sees fresh employee rows
        await session.flush()

        # Back-fill first_name from employees.username.
        # Use user-prefix fallback for cross-domain targets whose email
        # doesn't match any employee row directly.
        emails = [t.email for t in targets]
        users = [t.email.split("@")[0] for t in targets]
        emp_by_email = {
            e.email: e
            for e in (await session.execute(
                select(Employee).where(Employee.email.in_(emails))
            )).scalars().all()
        }
        emp_by_user = {
            e.user: e
            for e in (await session.execute(
                select(Employee).where(Employee.user.in_(users))
            )).scalars().all()
        }
        for target in targets:
            emp = emp_by_email.get(target.email) or emp_by_user.get(target.email.split("@")[0])
            if emp and emp.username:
                target.first_name = emp.username

        await session.commit()

        # Clean up duplicate employee rows that may have been created by
        # separate target emails belonging to the same user account.
        from app.api.employees import dedup_employees_by_user
        await dedup_employees_by_user(session)
        await session.commit()
