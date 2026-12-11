import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ResultStatus(str, enum.Enum):
    scheduled = "Scheduled"
    sending = "Sending"
    sent = "Email Sent"
    opened = "Email Opened"
    clicked = "Clicked Link"
    submitted = "Submitted Data"
    reported = "Reported"
    error = "Error"


class MailLogStatus(str, enum.Enum):
    pending = "pending"
    sending = "sending"
    sent = "sent"
    failed = "failed"


class Result(Base):
    __tablename__ = "results"
    __table_args__ = (
        Index("ix_results_campaign_status", "campaign_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(Integer, ForeignKey("campaigns.id"), nullable=False)
    target_id: Mapped[int] = mapped_column(Integer, ForeignKey("targets.id"), nullable=False)
    rid: Mapped[str] = mapped_column(String(16), unique=True, nullable=False)
    status: Mapped[ResultStatus] = mapped_column(Enum(ResultStatus), default=ResultStatus.scheduled)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    modified_at: Mapped[datetime] = mapped_column(DateTime, default=func.now(), onupdate=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    campaign: Mapped["Campaign"] = relationship(back_populates="results")
    target: Mapped["Target"] = relationship()
    events: Mapped[list["Event"]] = relationship(back_populates="result", cascade="all, delete-orphan")


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        Index("ix_events_campaign_id", "campaign_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(Integer, ForeignKey("campaigns.id"), nullable=False)
    result_id: Mapped[int] = mapped_column(Integer, ForeignKey("results.id"), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(512), nullable=True)
    details: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    time: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    result: Mapped["Result"] = relationship(back_populates="events")


class MailLog(Base):
    __tablename__ = "maillogs"
    __table_args__ = (
        Index("ix_maillogs_campaign_status", "campaign_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(Integer, ForeignKey("campaigns.id"), nullable=False)
    result_id: Mapped[int] = mapped_column(Integer, ForeignKey("results.id"), nullable=False)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[MailLogStatus] = mapped_column(
        Enum(MailLogStatus, native_enum=False), default=MailLogStatus.pending
    )
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    error: Mapped[str | None] = mapped_column(String(512), nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0)

    campaign: Mapped["Campaign"] = relationship(back_populates="maillogs")
