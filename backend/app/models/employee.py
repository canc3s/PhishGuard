from datetime import datetime
from sqlalchemy import DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base


class Employee(Base):
    __tablename__ = "employees"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user: Mapped[str] = mapped_column(String(64), default="")
    email: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    username: Mapped[str] = mapped_column(String(64), default="")   # 中文姓名
    emp: Mapped[str] = mapped_column(String(32), default="")        # 工号
    t1: Mapped[str] = mapped_column(String(64), default="")         # 一级组织（BU）
    t2: Mapped[str] = mapped_column(String(64), default="")         # 二级部门
    t3: Mapped[str] = mapped_column(String(64), default="")         # 三级小组
    t4: Mapped[str] = mapped_column(String(64), default="")         # 四级子组
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=func.now())
