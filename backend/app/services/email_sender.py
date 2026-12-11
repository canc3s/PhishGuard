"""Send individual emails via configured SMTP profile."""
import smtplib
import ssl
from email import encoders
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.services.crypto import decrypt


def send_email(
    profile,
    to_address: str,
    subject: str,
    html_body: str,
    text_body: str = "",
    attachments: list[dict] | None = None,
) -> None:
    """
    attachments: list of {"filename": str, "content_type": str, "data": bytes}
    """
    password = decrypt(profile.encrypted_password) if profile.encrypted_password else ""

    if attachments:
        msg = MIMEMultipart("mixed")
        alt = MIMEMultipart("alternative")
        if text_body:
            alt.attach(MIMEText(text_body, "plain", "utf-8"))
        alt.attach(MIMEText(html_body, "html", "utf-8"))
        msg.attach(alt)

        for att in attachments:
            main_type, _, sub_type = att["content_type"].partition("/")
            part = MIMEBase(main_type or "application", sub_type or "octet-stream")
            part.set_payload(att["data"])
            encoders.encode_base64(part)
            part.add_header("Content-Disposition", "attachment", filename=att["filename"])
            msg.attach(part)
    else:
        msg = MIMEMultipart("alternative")
        if text_body:
            msg.attach(MIMEText(text_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))

    from_header = f"{profile.from_name} <{profile.from_address}>" if profile.from_name else profile.from_address
    msg["Subject"] = subject
    msg["From"] = from_header
    msg["To"] = to_address

    if profile.use_ssl:
        ctx = ssl.create_default_context()
        with smtplib.SMTP_SSL(profile.host, profile.port, context=ctx) as smtp:
            if profile.username:
                smtp.login(profile.username, password)
            smtp.sendmail(profile.from_address, [to_address], msg.as_string())
    else:
        with smtplib.SMTP(profile.host, profile.port) as smtp:
            if profile.use_tls:
                smtp.starttls()
            if profile.username:
                smtp.login(profile.username, password)
            smtp.sendmail(profile.from_address, [to_address], msg.as_string())
