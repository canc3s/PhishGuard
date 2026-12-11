from datetime import datetime
from pydantic import BaseModel


class HarvestJobCreate(BaseModel):
    domain: str
    sources: str = "crtsh,dnsdumpster,hackertarget"
    import_to_group_id: int | None = None


class HarvestJobOut(BaseModel):
    id: int
    domain: str
    sources: str
    status: str
    emails_found: int
    error: str | None
    created_at: datetime
    finished_at: datetime | None

    model_config = {"from_attributes": True}


class HarvestJobUpdate(BaseModel):
    domain: str | None = None
    sources: str | None = None


class HarvestScheduleCreate(BaseModel):
    domain: str
    sources: str = "crtsh,dnsdumpster,hackertarget"
    cron_expr: str
    target_group_id: int | None = None
    enabled: bool = True


class HarvestScheduleOut(BaseModel):
    id: int
    domain: str
    sources: str
    cron_expr: str
    target_group_id: int | None
    enabled: bool
    last_run: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class HarvestScheduleUpdate(BaseModel):
    domain: str | None = None
    sources: str | None = None
    cron_expr: str | None = None
    target_group_id: int | None = None
