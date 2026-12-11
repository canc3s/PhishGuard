from datetime import datetime, time
from typing import Union
from pydantic import BaseModel, field_validator


class CampaignCreate(BaseModel):
    name: str
    template_id: int
    landing_page_id: int | None = None
    sending_profile_id: int
    target_group_id: int
    launch_date: datetime | None = None
    send_by: datetime | None = None
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: str = "1,2,3,4,5"
    interval_seconds: int | None = None


class CampaignUpdate(BaseModel):
    name: str | None = None
    launch_date: datetime | None = None
    send_by: datetime | None = None
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: str | None = None
    interval_seconds: int | None = None


class CampaignReschedule(BaseModel):
    launch_date: datetime | None = None
    send_by: datetime | None = None
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: str | None = None

    @field_validator("launch_date", "send_by")
    @classmethod
    def strip_tz(cls, v):
        return v.replace(tzinfo=None) if v and v.tzinfo else v


class CampaignOut(BaseModel):
    id: int
    name: str
    template_id: int
    template_name: str | None = None
    landing_page_id: int | None
    landing_page_name: str | None = None
    sending_profile_id: int
    target_group_id: int
    status: str
    launch_date: datetime | None
    send_by: datetime | None
    send_window_start: time | None
    send_window_end: time | None
    send_weekdays: str
    interval_seconds: int | None
    created_at: datetime
    completed_at: datetime | None

    model_config = {"from_attributes": True}


class CampaignStats(BaseModel):
    total: int = 0
    sent: int = 0
    opened: int = 0
    clicked: int = 0
    submitted: int = 0
    reported: int = 0
    errors: int = 0


class ResultOut(BaseModel):
    id: int
    rid: str
    target_id: int
    target_email: str
    target_whitelisted: bool = False
    status: str
    ip: str | None
    modified_at: datetime
    scheduled_at: datetime | None = None
    send_error: str | None = None
    retry_count: int = 0

    model_config = {"from_attributes": True}


class QuickPreviewRequest(BaseModel):
    prompt: str
    refine_prompt: str = ""
    current_template_html: str = ""
    current_landing_html: str = ""
    collect_fields: list[str] = []   # e.g. ["username", "password", "email", "phone", "emp_id"]


class QuickPreviewResponse(BaseModel):
    template_name: str
    template_subject: str
    template_html: str
    template_text: str
    landing_page_name: str
    landing_page_html: str
    landing_page_redirect_url: str
    validation_notes: list[str] = []


class QuickLaunchRequest(BaseModel):
    name: str
    prompt: str = ""
    sending_profile_id: int
    target_group_id: int
    launch_date: datetime | None = None
    send_by: datetime | None = None
    send_window_start: time | None = None
    send_window_end: time | None = None
    send_weekdays: Union[str, list[str]] = "1,2,3,4,5"
    template_name: str
    template_subject: str
    template_html: str
    template_text: str
    landing_page_name: str
    landing_page_html: str
    landing_page_redirect_url: str

    @field_validator("send_weekdays", mode="before")
    @classmethod
    def normalize_weekdays(cls, v):
        if isinstance(v, list):
            return ",".join(str(x) for x in v)
        return v


class QuickLaunchResponse(BaseModel):
    campaign_id: int
    template_id: int
    landing_page_id: int


class QuickLaunchLogOut(BaseModel):
    id: int
    campaign_id: int | None
    prompt: str
    campaign_name: str
    created_at: datetime

    model_config = {"from_attributes": True}
