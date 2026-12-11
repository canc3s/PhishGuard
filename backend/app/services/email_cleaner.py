"""
Email input cleaning: split multi-value strings, strip junk chars, validate format.

Handles harvester artifacts like:
  zilong6,zilong6@corp.com  -> valid: [zilong6@corp.com],  invalid: [zilong6]
  'zhiyuan12@corp.com       -> valid: [zhiyuan12@corp.com], invalid: []
  <user@corp.com>           -> valid: [user@corp.com],     invalid: []
  user@corp.com>            -> valid: [user@corp.com],     invalid: []
"""
import re

# Characters that commonly attach to emails as harvesting artifacts.
# <> covers angle-bracket wrapping from email clients and HTML paste.
_STRIP_CHARS = (
    "'\""
    "‘’"  # curly single quotes
    "“”"  # curly double quotes
    ",;<>"
)

# Minimal but practical: local@domain.tld
_EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def _is_valid_email(s: str) -> bool:
    return bool(_EMAIL_RE.match(s)) and len(s) <= 256


def clean_email_tokens(raw: str) -> tuple[list[str], list[str]]:
    """
    Split a raw string on delimiters, strip junk from each token,
    return (valid_emails, invalid_tokens).
    """
    tokens = re.split(r'[,;\s]+', raw)
    valid: list[str] = []
    invalid: list[str] = []

    seen: set[str] = set()
    for token in tokens:
        cleaned = token.strip(_STRIP_CHARS).strip()
        if not cleaned:
            continue
        email = cleaned.lower()
        if _is_valid_email(email):
            if email not in seen:
                seen.add(email)
                valid.append(email)
        else:
            invalid.append(cleaned)

    return valid, invalid
