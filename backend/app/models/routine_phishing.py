import enum
from datetime import datetime, time

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text, Time, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class RoutinePhishingRunStatus(str, enum.Enum):
    running = "running"
    success = "success"
    failed = "failed"


class RoutinePhishingSchedule(Base):
    __tablename__ = "routine_phishing_schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    scenario_hint: Mapped[str | None] = mapped_column(Text, nullable=True)

    sending_profile_id: Mapped[int] = mapped_column(Integer, ForeignKey("sending_profiles.id"), nullable=False)
    target_group_id: Mapped[int] = mapped_column(Integer, ForeignKey("target_groups.id"), nullable=False)

    cron_expr: Mapped[str] = mapped_column(String(64), nullable=False)
    send_window_start: Mapped[time | None] = mapped_column(Time, nullable=True)
    send_window_end: Mapped[time | None] = mapped_column(Time, nullable=True)
    send_weekdays: Mapped[str] = mapped_column(String(16), default="1,2,3,4,5")
    campaign_duration_days: Mapped[int] = mapped_column(Integer, default=3)

    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    run_logs: Mapped[list["RoutinePhishingRunLog"]] = relationship(
        back_populates="schedule", cascade="all, delete-orphan"
    )


class RoutinePhishingRunLog(Base):
    __tablename__ = "routine_phishing_run_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    schedule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("routine_phishing_schedules.id", ondelete="CASCADE"), nullable=False
    )
    campaign_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[RoutinePhishingRunStatus] = mapped_column(
        Enum(RoutinePhishingRunStatus), nullable=False
    )
    error: Mapped[str | None] = mapped_column(String(512), nullable=True)
    prompt_used: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    schedule: Mapped["RoutinePhishingSchedule"] = relationship(back_populates="run_logs")
