from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class SendingProfile(Base):
    __tablename__ = "sending_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    host: Mapped[str] = mapped_column(String(256), nullable=False)
    port: Mapped[int] = mapped_column(Integer, default=587)
    username: Mapped[str] = mapped_column(String(256), nullable=False)
    encrypted_password: Mapped[str] = mapped_column(Text, nullable=False)
    from_address: Mapped[str] = mapped_column(String(256), nullable=False)
    from_name: Mapped[str] = mapped_column(String(128), default="")
    use_tls: Mapped[bool] = mapped_column(default=True)
    use_ssl: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())

    campaigns: Mapped[list["Campaign"]] = relationship(back_populates="sending_profile")
