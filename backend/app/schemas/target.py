from datetime import datetime
from pydantic import BaseModel, EmailStr


class TargetIn(BaseModel):
    email: str
    first_name: str = ""
    last_name: str = ""
    department: str = ""
    source: str = "manual"


class TargetOut(BaseModel):
    id: int
    email: str
    first_name: str
    last_name: str
    department: str
    source: str
    normalized_local: str
    dedup_canonical_id: int | None
    whitelisted: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TargetGroupCreate(BaseModel):
    name: str


class TargetGroupOut(BaseModel):
    id: int
    name: str
    target_count: int = 0
    created_at: datetime

    model_config = {"from_attributes": True}


class ImportTargetsRequest(BaseModel):
    targets: list[TargetIn]
    dedup_cross_domain: bool = True
