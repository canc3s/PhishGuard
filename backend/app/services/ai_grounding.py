"""Grounding checks for organization-specific facts invented by an LLM."""
import re


_EMAIL_RE = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}(?![\w.-])")
_DOMAIN_RE = re.compile(
    r"(?<![\w.-])(?:[A-Za-z0-9-]+\.)+(?:com|cn|net|org|local|internal|corp)(?![\w.-])",
    re.IGNORECASE,
)
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+?86[-\s]?)?(?:"
    r"1[3-9]\d{9}"
    r"|0\d{2,3}(?:[-\s]?(?:\d|x|X){3,4}){2,3}"
    r")(?!\d)"
)
_EMPLOYEE_EXAMPLE_RE = re.compile(
    r"(?:工号|员工编号|employee\s*id).{0,100}?(?:例如|示例|如|placeholder)[^<>]{0,40}"
    r"(?:[A-Za-z]{1,4}[-_]?\d{4,}|\d{5,})",
    re.IGNORECASE | re.DOTALL,
)
_NAMED_CONTACT_RE = re.compile(
    r"(?:"
    r"[\u4e00-\u9fff]{2,3}[（(][^）)]{0,16}(?:专员|经理|主管|负责人|老师|顾问)[^）)]*[）)]"
    r"|(?:部|中心|团队|服务台)\s+[\u4e00-\u9fff]{2,3}(?=[\s，,。；;<])"
    r")"
)
_FULL_DATE_RE = re.compile(
    r"(?<!\d)(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?!\d)"
)
_MONTH_DAY_RE = re.compile(r"(?<![\d年])(\d{1,2})月(\d{1,2})日(?!\d)")
_WEEKDAY_RE = re.compile(r"(?:星期|周)[一二三四五六日天]")


def _new_matches(pattern: re.Pattern, content: str, source: str) -> list[str]:
    source_lower = source.lower()
    return sorted({m.group(0) for m in pattern.finditer(content) if m.group(0).lower() not in source_lower})


def find_ungrounded_facts(source_prompt: str, *contents: str) -> list[str]:
    """Return model-generated organization facts not present in the request."""
    content = "\n".join(contents)
    issues: list[str] = []

    emails = _new_matches(_EMAIL_RE, content, source_prompt)
    if emails:
        issues.append(f"出现用户未提供的邮箱：{', '.join(emails[:3])}")

    domains = _new_matches(_DOMAIN_RE, content, source_prompt)
    if domains:
        issues.append(f"出现用户未提供的域名：{', '.join(domains[:3])}")

    phones = _new_matches(_PHONE_RE, content, source_prompt)
    if phones:
        issues.append(f"出现用户未提供的电话：{', '.join(phones[:3])}")

    if _EMPLOYEE_EXAMPLE_RE.search(content) and not re.search(
        r"(?:工号|员工编号|employee\s*id).{0,80}(?:例如|示例|格式|如)",
        source_prompt,
        re.IGNORECASE | re.DOTALL,
    ):
        issues.append("出现用户未提供的工号格式或示例值")

    named_contacts = _new_matches(_NAMED_CONTACT_RE, content, source_prompt)
    if named_contacts:
        issues.append(f"出现用户未提供的具名联系人：{', '.join(named_contacts[:3])}")

    dates = _new_dates(content, source_prompt)
    if dates:
        issues.append(f"出现用户或运行上下文未提供的具体日期：{', '.join(dates[:3])}")

    weekdays = _new_weekdays(content, source_prompt)
    if weekdays:
        issues.append(f"出现用户或运行上下文未提供的星期：{', '.join(weekdays[:3])}")

    return issues


def _new_dates(content: str, source: str) -> list[str]:
    source_full = {
        (int(m.group(1)), int(m.group(2)), int(m.group(3)))
        for m in _FULL_DATE_RE.finditer(source)
    }
    source_month_days = {(month, day) for _, month, day in source_full}
    source_month_days.update(
        (int(m.group(1)), int(m.group(2))) for m in _MONTH_DAY_RE.finditer(source)
    )

    issues: set[str] = set()
    for match in _FULL_DATE_RE.finditer(content):
        value = (int(match.group(1)), int(match.group(2)), int(match.group(3)))
        if value not in source_full:
            issues.add(match.group(0))
    for match in _MONTH_DAY_RE.finditer(content):
        value = (int(match.group(1)), int(match.group(2)))
        if value not in source_month_days:
            issues.add(match.group(0))
    return sorted(issues)


def _new_weekdays(content: str, source: str) -> list[str]:
    def canonical(value: str) -> str:
        day = value[-1]
        return "日" if day == "天" else day

    allowed = {canonical(m.group(0)) for m in _WEEKDAY_RE.finditer(source)}
    return sorted({
        m.group(0)
        for m in _WEEKDAY_RE.finditer(content)
        if canonical(m.group(0)) not in allowed
    })


def find_landing_field_issues(
    html: str,
    expected_names: set[str] | None = None,
    password_allowed: bool = True,
) -> list[str]:
    """Verify the generated form contains exactly the expected fields.

    expected_names: set of HTML name= values derived from collect_fields.
    password_allowed: whether a password input is expected.
    When expected_names is None, no field constraint is applied.
    """
    if expected_names is None:
        return []

    input_tags = re.findall(r"<input\b[^>]*>", html, re.IGNORECASE)
    fields: list[tuple[str, str]] = []
    for tag in input_tags:
        t = _attr(tag, "type").lower() or "text"
        if t in {"hidden", "submit", "button", "reset", "checkbox", "radio"}:
            continue
        fields.append((_attr(tag, "name").lower(), t))

    issues: list[str] = []
    actual_names = {name for name, t in fields if t != "password"}
    actual_has_password = any(t == "password" for _, t in fields)
    expected_lower = {n.lower() for n in expected_names}

    for name in actual_names:
        if name not in expected_lower:
            issues.append(f"表单包含未授权字段 '{name}'，不在 collect_fields 中")

    for exp in expected_lower:
        if exp not in actual_names:
            issues.append(f"表单缺少必需字段 '{exp}'")

    if actual_has_password and not password_allowed:
        issues.append("表单包含未授权的密码字段")
    if not actual_has_password and password_allowed:
        issues.append("表单缺少密码字段")

    return issues


def _attr(tag: str, name: str) -> str:
    match = re.search(
        rf"\b{name}\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s>]+))",
        tag,
        re.IGNORECASE,
    )
    return next((value for value in match.groups() if value is not None), "") if match else ""
