"""Jinja2-based email template variable substitution."""
from jinja2 import Environment, Undefined

_env = Environment(undefined=Undefined)


def render(template_str: str, context: dict) -> str:
    try:
        return _env.from_string(template_str).render(**context)
    except Exception:
        return template_str


def build_email_context(
    target,
    rid: str,
    phish_base_url: str,
    campaign_id: int,
) -> dict:
    click_url = f"{phish_base_url}/{campaign_id}/{rid}"
    track_url = f"{phish_base_url}/t?rid={rid}"
    report_url = f"{phish_base_url}/report?rid={rid}"
    tracker_img = f'<img src="{track_url}" width="1" height="1" alt="" style="display:none" />'
    return {
        "FirstName": target.first_name,
        "LastName": target.last_name,
        "Email": target.email,
        "Position": target.department,
        "URL": click_url,
        "TrackURL": track_url,
        "ReportURL": report_url,
        "Tracker": tracker_img,
        "RId": rid,
    }
