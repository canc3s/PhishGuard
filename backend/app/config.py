from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    redis_url: str = "redis://redis:6379/0"
    secret_key: str
    fernet_key: str
    phish_base_url: str = "http://localhost:8080"
    harvester_url: str = "http://harvester:5000"

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    cas_server_url: str = ""

    dept_sync_api_url: str = ""  # 可选：企业内部组织架构同步接口 URL
    dept_sync_api_token: str = ""  # 可选：组织架构同步接口认证 Token（XINFO 请求头）

    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 8

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
