from datetime import datetime
from pydantic import BaseModel


class TemplateCreate(BaseModel):
    name: str
    subject: str
    html: str = ""
    text: str = ""


class TemplateUpdate(BaseModel):
    name: str | None = None
    subject: str | None = None
    html: str | None = None
    text: str | None = None


class AttachmentOut(BaseModel):
    id: int
    filename: str
    content_type: str
    size: int

    model_config = {"from_attributes": True}


class TemplateOut(BaseModel):
    id: int
    name: str
    subject: str
    html: str
    text: str
    modified_at: datetime
    created_at: datetime
    attachments: list[AttachmentOut] = []

    model_config = {"from_attributes": True}


class TemplateGenerateRequest(BaseModel):
    prompt: str


class TemplateDraft(BaseModel):
    name: str
    subject: str
    html: str
    text: str


class LandingPageCreate(BaseModel):
    name: str
    mode: str = "static"
    html: str = ""
    proxy_url: str = ""
    capture_credentials: bool = False
    redirect_url: str = ""


class LandingPageUpdate(BaseModel):
    name: str | None = None
    mode: str | None = None
    html: str | None = None
    proxy_url: str | None = None
    capture_credentials: bool | None = None
    redirect_url: str | None = None


class LandingPageOut(BaseModel):
    id: int
    name: str
    mode: str
    html: str
    proxy_url: str
    capture_credentials: bool
    redirect_url: str
    modified_at: datetime
    created_at: datetime

    model_config = {"from_attributes": True}


class ImportSiteRequest(BaseModel):
    url: str


class LandingPageGenerateRequest(BaseModel):
    prompt: str


class LandingPageDraft(BaseModel):
    name: str
    html: str
    redirect_url: str
