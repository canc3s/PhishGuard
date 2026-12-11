from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class LandingPage(Base):
    __tablename__ = "landing_pages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    mode: Mapped[str] = mapped_column(String(10), default="static")  # "static" | "proxy"
    html: Mapped[str] = mapped_column(Text, default="")
    proxy_url: Mapped[str] = mapped_column(Text, default="")  # target base URL for proxy mode
    capture_credentials: Mapped[bool] = mapped_column(Boolean, default=False)
    redirect_url: Mapped[str] = mapped_column(String(512), default="")
    modified_at: Mapped[datetime] = mapped_column(DateTime, default=func.now(), onupdate=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    campaigns: Mapped[list["Campaign"]] = relationship(back_populates="landing_page")
