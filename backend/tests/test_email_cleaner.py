import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from app.services.email_cleaner import clean_email_tokens


def test_plain_email():
    valid, invalid = clean_email_tokens("user@corp.com")
    assert valid == ["user@corp.com"]
    assert invalid == []


def test_trailing_angle_bracket():
    valid, invalid = clean_email_tokens("user@corp.com>")
    assert valid == ["user@corp.com"]
    assert invalid == []


def test_wrapped_angle_brackets():
    valid, invalid = clean_email_tokens("<user@corp.com>")
    assert valid == ["user@corp.com"]
    assert invalid == []


def test_leading_angle_bracket():
    valid, invalid = clean_email_tokens("<user@corp.com")
    assert valid == ["user@corp.com"]
    assert invalid == []


def test_quoted_email():
    valid, invalid = clean_email_tokens("'user@corp.com'")
    assert valid == ["user@corp.com"]
    assert invalid == []


def test_multi_email_comma():
    valid, invalid = clean_email_tokens("a@corp.com,b@corp.com")
    assert valid == ["a@corp.com", "b@corp.com"]
    assert invalid == []


def test_invalid_token_separated_out():
    valid, invalid = clean_email_tokens("zilong6,zilong6@corp.com")
    assert valid == ["zilong6@corp.com"]
    assert "zilong6" in invalid


def test_dedup_within_batch():
    valid, _ = clean_email_tokens("a@corp.com a@corp.com")
    assert valid == ["a@corp.com"]


if __name__ == "__main__":
    import unittest
    # run as plain script
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            try:
                fn()
                print(f"  ok  {name}")
            except AssertionError as e:
                print(f"FAIL  {name}: {e}")
