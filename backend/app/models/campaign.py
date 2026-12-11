import enum
from datetime import datetime, time

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, String, Text, Time, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class CampaignStatus(str, enum.Enum):
    draft = "draft"
    scheduled = "scheduled"
    running = "running"
    paused = "paused"
    completed = "completed"


class Campaign(Base):
    __tablename__ = "campaigns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)

    template_id: Mapped[int] = mapped_column(Integer, ForeignKey("email_templates.id"))
    landing_page_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("landing_pages.id"), nullable=True)
    sending_profile_id: Mapped[int] = mapped_column(Integer, ForeignKey("sending_profiles.id"))
    target_group_id: Mapped[int] = mapped_column(Integer, ForeignKey("target_groups.id"))

    status: Mapped[CampaignStatus] = mapped_column(Enum(CampaignStatus), default=CampaignStatus.draft)

    launch_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    send_by: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    send_window_start: Mapped[time | None] = mapped_column(Time, nullable=True)
    send_window_end: Mapped[time | None] = mapped_column(Time, nullable=True)
    send_weekdays: Mapped[str] = mapped_column(String(16), default="1,2,3,4,5")  # ISO weekdays
    interval_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    template: Mapped["EmailTemplate"] = relationship(back_populates="campaigns")
    landing_page: Mapped["LandingPage | None"] = relationship(back_populates="campaigns")
    sending_profile: Mapped["SendingProfile"] = relationship(back_populates="campaigns")
    target_group: Mapped["TargetGroup"] = relationship(back_populates="campaigns")
    results: Mapped[list["Result"]] = relationship(back_populates="campaign", cascade="all, delete-orphan")
    maillogs: Mapped[list["MailLog"]] = relationship(back_populates="campaign", cascade="all, delete-orphan")
