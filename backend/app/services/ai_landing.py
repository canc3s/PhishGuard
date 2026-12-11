"""Generate phishing landing-page HTML via an OpenAI-compatible chat completions API."""
import json
import re

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.services.ai_context import build_runtime_context
from app.services.ai_creative import build_landing_brief
from app.services.ai_grounding import find_landing_field_issues, find_ungrounded_facts


# Human-readable descriptions for each collect_fields key, injected into the prompt.
_FIELD_LABELS = {
    "username":  "账号（name='username'）",
    "password":  "密码（name='password', type='password'）",
    "email":     "邮箱（name='email', type='email'）",
    "name":      "真实姓名（name='real_name'）",
    "emp_id":    "工号（name='emp_id'）",
    "phone":     "手机号（name='phone', type='tel'）",
    "bank_card": "银行卡号（name='bank_card'）",
}

# Expected HTML name= attribute for each key; None means identified by type (password).
_FIELD_HTML_NAMES: dict[str, str | None] = {
    "username":  "username",
    "password":  None,
    "email":     "email",
    "name":      "real_name",
    "emp_id":    "emp_id",
    "phone":     "phone",
    "bank_card": "bank_card",
}


def _compute_expected_names(collect_fields: list[str]) -> tuple[set[str], bool]:
    """Return (expected html name attrs, password_allowed) from the selected field keys."""
    names: set[str] = set()
    has_password = False
    for k in collect_fields:
        if k == "password":
            has_password = True
        elif k in _FIELD_HTML_NAMES and _FIELD_HTML_NAMES[k]:
            names.add(_FIELD_HTML_NAMES[k])
    return names, has_password

_SYSTEM_PROMPT = """\
你为企业内部已授权的安全意识演练生成模拟落地页。管理员会在使用前预览和编辑。

## 输入
- <trusted_runtime_context>：可信当前日期和时区，仅用于判断时间。
- <user_request>：演练需求，也是组织事实的唯一来源。
- <email_scene>（若存在）：已生成的配套邮件摘要。落地页的系统名称、操作和语气必须与之完全一致。
- <collect_fields>（若存在）：管理员明确指定的表单字段，必须按列表逐一生成对应 input，不得增减。
- <variation_profile>：仅决定视觉与页面结构，不提供业务事实。

## 核心规则
1. 页面只表达一个明确任务，场景、时态和操作与配套邮件保持一致。
2. 严禁补造姓名、公司、部门、系统品牌、邮箱、域名、电话、地址、编号、工号格式、
   联系方式或其他组织信息。用户未提供就省略，不使用示例值或占位符。
3. 当前日期只作为判断依据，不必显示。用户未指定时间时，不生成具体日期、星期、时刻或期限。
4. 使用 variation_profile 中的页面结构。页面应像普通企业软件。
5. 只保留任务需要的标题、说明、表单和帮助信息，不添加虚构功能、统计、口号或装饰区。

## HTML 与表单
- 输出完整 HTML 文档，包含 viewport；CSS 仅放在一个 style 标签中。
- 不使用 JavaScript、iframe、外链资源、真实品牌或网络请求。
- 必须且只能有一个 <form method="post" action="">。
- 若存在 <collect_fields>，严格按其列出的字段生成 input，不得添加未列出的字段。
  若不存在 <collect_fields>，默认仅生成账号（name="username"）和密码两个字段。
- label 正确关联 input，焦点清晰，360px 和桌面端均可用。
- 避免固定的居中白卡模板；禁止渐变、玻璃拟态、巨大圆角、发光、hero 和 emoji。
- redirect_url 仅在用户明确提供已批准地址时填写，否则为空字符串。

## 输出
只输出合法 JSON，不要 Markdown、解释或额外字段：
{
  "name": "不超过40个汉字的场景名称",
  "html": "完整可渲染的HTML文档",
  "redirect_url": ""
}
"""

_VALIDATE_SYSTEM_PROMPT = """\
你是安全意识演练的内容审校员，检查已生成的邮件和落地页是否满足三项要求，
输出合法 JSON（不要 Markdown）：
{
  "ok": true/false,
  "issues": ["问题描述1", ...],
  "fixed_landing_html": "若落地页需修改则输出完整修正后的HTML文档，否则输出空字符串"
}
"""


class LLMNotConfigured(RuntimeError):
    pass


class LLMError(RuntimeError):
    pass


def _extract_json(raw: str) -> dict:
    raw = raw.strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(1))
        except json.JSONDecodeError:
            pass
    start = raw.find('{')
    if start != -1:
        try:
            obj, _ = json.JSONDecoder().raw_decode(raw, start)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    raise LLMError(f"模型返回无法解析为 JSON: {raw[:200]}")


def _parse_chat_response(text: str) -> dict:
    text = text.lstrip()
    if text.startswith("data:"):
        text = text[len("data:"):].lstrip()
    try:
        obj, _ = json.JSONDecoder().raw_decode(text)
    except json.JSONDecodeError as e:
        raise LLMError(f"LLM 响应不是 JSON: {text[:300]}") from e
    if not isinstance(obj, dict):
        raise LLMError(f"LLM 响应顶层不是对象: {text[:300]}")
    return obj


async def _get_llm_config(db: AsyncSession | None) -> tuple[str, str, str]:
    from app.models.setting import SystemSetting
    from sqlalchemy import select

    api_key = settings.openai_api_key
    base_url = settings.openai_base_url
    model = settings.openai_model

    async def _query_db(session: AsyncSession):
        rows = (await session.execute(
            select(SystemSetting).where(SystemSetting.key.in_(
                ("openai_api_key", "openai_base_url", "openai_model")
            ))
        )).scalars().all()
        return {r.key: r.value for r in rows}

    if db is not None:
        db_vals = await _query_db(db)
    else:
        from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession as _AS
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import NullPool
        _engine = create_async_engine(settings.database_url, poolclass=NullPool)
        _factory = sessionmaker(_engine, class_=_AS, expire_on_commit=False)
        async with _factory() as _session:
            db_vals = await _query_db(_session)
        await _engine.dispose()

    api_key = db_vals.get("openai_api_key") or api_key
    base_url = db_vals.get("openai_base_url") or base_url
    model = db_vals.get("openai_model") or model

    return api_key, base_url, model


def _build_fields_block(collect_fields: list[str]) -> str:
    if not collect_fields:
        return ""
    lines = [_FIELD_LABELS.get(f, f) for f in collect_fields]
    return (
        "<collect_fields>\n"
        "表单必须且只能包含以下字段，禁止因场景描述增减任何字段：\n"
        + "\n".join(f"- {l}" for l in lines)
        + "\n每个字段对应一个 input，input 的 name 属性必须与括号中完全一致。"
        "\n</collect_fields>\n\n"
    )


async def generate_landing_page(
    prompt: str,
    db: AsyncSession | None = None,
    refine_prompt: str = "",
    current_html: str = "",
    creative_brief: str = "",
    runtime_context: str = "",
    collect_fields: list[str] | None = None,
    email_scene: str = "",   # "name: {name}; subject: {subject}" from paired email
) -> dict:
    api_key, base_url, model = await _get_llm_config(db)

    if not api_key:
        raise LLMNotConfigured("OPENAI_API_KEY 未配置，无法调用 LLM")

    retry_count = 3
    if db is not None:
        from app.models.setting import SystemSetting
        row = await db.get(SystemSetting, "llm_retry_count")
        if row and row.value:
            try:
                retry_count = max(1, int(row.value))
            except ValueError:
                pass

    _collect = collect_fields or []
    trusted_context = runtime_context or build_runtime_context()
    fields_block = _build_fields_block(_collect)
    scene_block = f"<email_scene>\n{email_scene}\n</email_scene>\n\n" if email_scene else ""

    if refine_prompt and current_html:
        user_content = (
            f"<trusted_runtime_context>\n{trusted_context}\n</trusted_runtime_context>\n\n"
            + fields_block
            + f"<original_request>\n{prompt.strip()}\n</original_request>\n\n"
            + scene_block
            + f"<current_landing_html>\n{current_html[:4000]}\n</current_landing_html>\n\n"
            f"<refinement_request>\n{refine_prompt.strip()}\n</refinement_request>\n\n"
            "只改动与调整要求有关的部分，保持现有系统身份、信息架构和视觉语言一致。"
            "重新检查时间逻辑，并输出调整后的完整 JSON。"
        )
    else:
        user_content = (
            f"<trusted_runtime_context>\n{trusted_context}\n</trusted_runtime_context>\n\n"
            + fields_block
            + f"<user_request>\n{prompt.strip()}\n</user_request>\n\n"
            + scene_block
            + f"<variation_profile>\n{creative_brief or build_landing_brief()}\n</variation_profile>\n\n"
            "变体参数用于打破重复，只影响需求未明确指定的部分。不要在页面中提及参数本身。"
        )

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.85,
        "stream": False,
        "response_format": {"type": "json_object"},
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    last_error: Exception = LLMError("未知错误")
    for attempt in range(retry_count):
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                try:
                    resp = await client.post(f"{base_url.rstrip('/')}/chat/completions", json=payload, headers=headers)
                except httpx.HTTPError as e:
                    raise LLMError(f"LLM 请求失败: {e}") from e

            if resp.status_code == 400 and "response_format" in resp.text:
                payload.pop("response_format", None)
                async with httpx.AsyncClient(timeout=60) as client:
                    resp = await client.post(f"{base_url.rstrip('/')}/chat/completions", json=payload, headers=headers)

            if resp.status_code >= 400:
                raise LLMError(f"LLM HTTP {resp.status_code}: {resp.text[:300]}")

            body = _parse_chat_response(resp.text)
            try:
                content = body["choices"][0]["message"]["content"]
            except (KeyError, IndexError, TypeError) as e:
                raise LLMError(f"LLM 返回结构异常: {resp.text[:300]}") from e

            data = _extract_json(content)

            name = (data.get("name") or "").strip() or "AI 生成落地页"
            html = (data.get("html") or "").strip()
            redirect_url = (data.get("redirect_url") or "").strip()

            if not html:
                raise LLMError("生成结果缺少 html 字段")

            grounding_source = "\n".join(
                part for part in (prompt, refine_prompt, trusted_context) if part
            )
            expected_names, password_allowed = _compute_expected_names(_collect)
            grounding_issues = find_ungrounded_facts(grounding_source, html, redirect_url)
            grounding_issues.extend(find_landing_field_issues(html, expected_names, password_allowed))
            if grounding_issues:
                payload["messages"].append({
                    "role": "user",
                    "content": (
                        "上次结果不符合约束，请严格重新生成："
                        + "；".join(dict.fromkeys(grounding_issues))
                        + "。表单字段必须与 collect_fields 完全一致，不得增减，不受场景描述影响。"
                    ),
                })
                raise LLMError("；".join(dict.fromkeys(grounding_issues)))

            return {"name": name[:128], "html": html, "redirect_url": redirect_url}
        except LLMError as e:
            last_error = e

    raise last_error


async def validate_pair(
    prompt: str,
    email_subject: str,
    email_html: str,
    landing_html: str,
    collect_fields: list[str],
    db: AsyncSession | None,
    model_override: str = "",
) -> dict:
    """Ask the LLM to verify consistency + field compliance + employee-friendly tone.

    Returns {"ok": bool, "issues": [...], "fixed_landing_html": ""}
    On any error returns {"ok": True, "issues": [], "fixed_landing_html": ""} so
    callers can treat validation failure as non-blocking.
    """
    try:
        api_key, base_url, model = await _get_llm_config(db)
        if not api_key:
            return {"ok": True, "issues": [], "fixed_landing_html": ""}

        fields_desc = (
            "、".join(_FIELD_LABELS.get(f, f) for f in collect_fields)
            if collect_fields else "账号+密码（默认）"
        )
        user_content = (
            f"<email_subject>{email_subject}</email_subject>\n\n"
            f"<email_html>\n{email_html[:3000]}\n</email_html>\n\n"
            f"<landing_html>\n{landing_html[:3000]}\n</landing_html>\n\n"
            f"<required_fields>{fields_desc}</required_fields>\n\n"
            "请检查以下三点：\n"
            "1. 邮件和落地页是否描述同一个业务场景（系统名/操作/用词一致）\n"
            "2. 落地页表单字段是否与 required_fields 完全一致（不多不少）\n"
            "3. 邮件语言是否适合普通员工阅读（无技术术语、步骤清晰）\n\n"
            "若落地页需要修正，在 fixed_landing_html 中输出完整修正后的HTML，否则输出空字符串。"
        )

        payload = {
            "model": model_override or model,
            "messages": [
                {"role": "system", "content": _VALIDATE_SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
            "temperature": 0.2,
            "stream": False,
            "response_format": {"type": "json_object"},
        }
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                f"{base_url.rstrip('/')}/chat/completions", json=payload, headers=headers
            )
        if resp.status_code >= 400:
            return {"ok": True, "issues": [], "fixed_landing_html": ""}

        body = _parse_chat_response(resp.text)
        content = body["choices"][0]["message"]["content"]
        result = _extract_json(content)
        return {
            "ok": bool(result.get("ok", True)),
            "issues": result.get("issues") or [],
            "fixed_landing_html": (result.get("fixed_landing_html") or "").strip(),
        }
    except Exception:
        return {"ok": True, "issues": [], "fixed_landing_html": ""}
