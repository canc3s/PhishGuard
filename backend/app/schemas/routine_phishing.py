from datetime import datetime, time
from pydantic import BaseModel, field_validator


def _validate_cron(v: str) -> str:
    parts = v.strip().split()
    if len(parts) != 5:
        raise ValueError("cron 表达式必须是 5 段（分 时 日 月 周），如 0 9 1 * *")
    return v.strip()


class RoutinePhishingScheduleCreate(BaseModel):
    name: str
    scenario_hint: str | None = None
    sending_profile_id: int
    target_group_id: int
    cron_expr: str
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: str = "1,2,3,4,5"
    campaign_duration_days: int = 3

    @field_validator("cron_expr")
    @classmethod
    def check_cron(cls, v):
        return _validate_cron(v)


class RoutinePhishingScheduleUpdate(BaseModel):
    name: str | None = None
    scenario_hint: str | None = None
    sending_profile_id: int | None = None
    target_group_id: int | None = None
    cron_expr: str | None = None
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: str | None = None
    campaign_duration_days: int | None = None

    @field_validator("cron_expr")
    @classmethod
    def check_cron(cls, v):
        if v is None:
            return v
        return _validate_cron(v)


class RoutinePhishingScheduleOut(BaseModel):
    id: int
    name: str
    scenario_hint: str | None
    sending_profile_id: int
    target_group_id: int
    cron_expr: str
    send_window_start: time | None
    send_window_end: time | None
    send_weekdays: str
    campaign_duration_days: int
    enabled: bool
    last_run: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class RoutinePhishingRunLogOut(BaseModel):
    id: int
    schedule_id: int
    campaign_id: int | None
    status: str
    error: str | None
    prompt_used: str | None
    started_at: datetime
    finished_at: datetime | None

    model_config = {"from_attributes": True}
