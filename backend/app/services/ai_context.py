"""Trusted runtime context shared by AI content generators."""
from datetime import datetime
from zoneinfo import ZoneInfo


_SHANGHAI = ZoneInfo("Asia/Shanghai")
_WEEKDAYS = ("星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日")


def build_runtime_context(now: datetime | None = None) -> str:
    """Return an explicit, machine-generated time anchor for the model."""
    current = now or datetime.now(_SHANGHAI)
    if current.tzinfo is None:
        current = current.replace(tzinfo=_SHANGHAI)
    else:
        current = current.astimezone(_SHANGHAI)

    return (
        f"- 当前日期：{current:%Y年%m月%d日}\n"
        f"- ISO 日期：{current:%Y-%m-%d}\n"
        f"- 星期：{_WEEKDAYS[current.weekday()]}\n"
        "- 时区：Asia/Shanghai（UTC+08:00）"
    )
