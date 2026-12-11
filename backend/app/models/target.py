from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class TargetGroup(Base):
    __tablename__ = "target_groups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    targets: Mapped[list["Target"]] = relationship(back_populates="group", cascade="all, delete-orphan")
    campaigns: Mapped[list["Campaign"]] = relationship(back_populates="target_group")


class Target(Base):
    __tablename__ = "targets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    group_id: Mapped[int] = mapped_column(Integer, ForeignKey("target_groups.id"), nullable=False)
    email: Mapped[str] = mapped_column(String(256), nullable=False)
    first_name: Mapped[str] = mapped_column(String(64), default="")
    last_name: Mapped[str] = mapped_column(String(64), default="")
    department: Mapped[str] = mapped_column(String(128), default="")
    # normalized local-part for cross-domain dedup
    normalized_local: Mapped[str] = mapped_column(String(256), default="")
    source: Mapped[str] = mapped_column(String(32), default="manual")  # manual|harvested|imported
    # points to canonical record if this is a duplicate
    dedup_canonical_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("targets.id"), nullable=True)
    whitelisted: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    group: Mapped["TargetGroup"] = relationship(back_populates="targets")
    duplicates: Mapped[list["Target"]] = relationship("Target", foreign_keys=[dedup_canonical_id])
