from celery import Celery
from app.config import settings

celery_app = Celery(
    "phishguard",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.worker.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="Asia/Shanghai",
    enable_utc=False,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    beat_schedule={
        "phish-health-check": {
            "task": "app.worker.tasks.check_phish_health",
            "schedule": 60.0,  # runs every minute; task skips internally if interval not yet elapsed
        },
    },
)
