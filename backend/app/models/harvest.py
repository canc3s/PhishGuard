import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class HarvestJobStatus(str, enum.Enum):
    pending = "pending"
    running = "running"
    done = "done"
    failed = "failed"


class HarvestJob(Base):
    __tablename__ = "harvest_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    domain: Mapped[str] = mapped_column(String(256), nullable=False)
    sources: Mapped[str] = mapped_column(String(512), default="crtsh,dnsdumpster,hackertarget")
    status: Mapped[HarvestJobStatus] = mapped_column(Enum(HarvestJobStatus), default=HarvestJobStatus.pending)
    emails_found: Mapped[int] = mapped_column(Integer, default=0)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class HarvestSchedule(Base):
    __tablename__ = "harvest_schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    domain: Mapped[str] = mapped_column(String(256), nullable=False)
    sources: Mapped[str] = mapped_column(String(512), default="crtsh,dnsdumpster,hackertarget")
    cron_expr: Mapped[str] = mapped_column(String(64), nullable=False)
    target_group_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    enabled: Mapped[bool] = mapped_column(default=True)
    last_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())
