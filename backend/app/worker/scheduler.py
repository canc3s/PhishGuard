"""
Custom Celery Beat scheduler that reads HarvestSchedule records
from the database and fires harvest jobs at the configured cron times.
Uses synchronous SQLAlchemy to avoid asyncio conflicts in the beat process.
"""
from datetime import datetime, timezone

from celery.beat import Scheduler, ScheduleEntry
from celery.schedules import crontab
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.config import settings

_sync_url = settings.database_url.replace("postgresql+asyncpg://", "postgresql+psycopg2://")
_sync_engine = create_engine(_sync_url, pool_pre_ping=True)


class DatabaseScheduler(Scheduler):
    """Beat scheduler that merges DB-stored cron jobs into self.data each minute."""

    def setup_schedule(self):
        self.install_default_entries(self.data)
        self._load_from_db()

    def _load_from_db(self):
        try:
            with Session(_sync_engine) as session:
                rows = session.execute(
                    text("SELECT id, domain, sources, cron_expr FROM harvest_schedules WHERE enabled = TRUE")
                ).fetchall()
                rp_rows = session.execute(
                    text("SELECT id, cron_expr FROM routine_phishing_schedules WHERE enabled = TRUE")
                ).fetchall()

            # Remove stale harvest entries then re-add current ones
            for key in list(self.data.keys()):
                if key.startswith("harvest-schedule-"):
                    del self.data[key]

            for sid, domain, sources, cron_expr in rows:
                parts = cron_expr.strip().split()
                if len(parts) != 5:
                    continue
                minute, hour, dom, month, dow = parts
                self.data[f"harvest-schedule-{sid}"] = ScheduleEntry(
                    name=f"harvest-schedule-{sid}",
                    task="app.worker.tasks.run_harvest_job",
                    schedule=crontab(
                        minute=minute, hour=hour,
                        day_of_month=dom, month_of_year=month, day_of_week=dow,
                    ),
                    app=self.app,
                    kwargs={"schedule_id": sid},
                )

            # Remove stale routine phishing entries then re-add current ones
            for key in list(self.data.keys()):
                if key.startswith("routine-phishing-"):
                    del self.data[key]

            for sid, cron_expr in rp_rows:
                parts = cron_expr.strip().split()
                if len(parts) != 5:
                    continue
                minute, hour, dom, month, dow = parts
                self.data[f"routine-phishing-{sid}"] = ScheduleEntry(
                    name=f"routine-phishing-{sid}",
                    task="app.worker.tasks.run_routine_phishing_job",
                    schedule=crontab(
                        minute=minute, hour=hour,
                        day_of_month=dom, month_of_year=month, day_of_week=dow,
                    ),
                    app=self.app,
                    kwargs={"schedule_id": sid},
                )

            # Invalidate heap so Celery rebuilds it from self.data
            self._heap = None
        except Exception as exc:
            self.logger.warning("Could not load schedules from DB (will retry): %s", exc)
        self._last_db_sync = datetime.now(timezone.utc)

    def tick(self, *args, **kwargs):
        last = getattr(self, "_last_db_sync", None)
        if last is None or (datetime.now(timezone.utc) - last).total_seconds() > 60:
            self._load_from_db()
        return super().tick(*args, **kwargs)
