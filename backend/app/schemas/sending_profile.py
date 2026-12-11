from datetime import datetime
from pydantic import BaseModel


class SendingProfileCreate(BaseModel):
    name: str
    host: str
    port: int = 25
    username: str = ""
    password: str = ""
    from_address: str
    from_name: str = ""
    use_tls: bool = False
    use_ssl: bool = False


class SendingProfileUpdate(BaseModel):
    name: str | None = None
    host: str | None = None
    port: int | None = None
    username: str | None = None
    password: str | None = None
    from_address: str | None = None
    from_name: str | None = None
    use_tls: bool | None = None
    use_ssl: bool | None = None


class SendingProfileOut(BaseModel):
    id: int
    name: str
    host: str
    port: int
    username: str
    from_address: str
    from_name: str
    use_tls: bool
    use_ssl: bool
    created_at: datetime

    model_config = {"from_attributes": True}
