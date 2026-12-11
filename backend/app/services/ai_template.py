"""Generate phishing email templates via an OpenAI-compatible chat completions API.

Used by the security-awareness training platform to draft templates that admins
review and edit before saving. Output never persists directly.
"""
import json
import re

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.services.ai_context import build_runtime_context
from app.services.ai_creative import build_email_brief
from app.services.ai_grounding import find_ungrounded_facts


_TEMPLATE_VARS_HINT = (
    "可用模板变量（必须原样保留花括号，不要翻译或替换）：\n"
    "  {{FirstName}}  收件人名\n"
    "  {{LastName}}   收件人姓\n"
    "  {{Email}}      收件人邮箱\n"
    "  {{URL}}        钓鱼链接（务必放到主要 CTA 链接的 href 上）\n"
    "  {{Tracker}}    1x1 追踪像素（请放到 HTML 末尾）"
)

_SYSTEM_PROMPT = """\
你为企业内部已授权的安全意识演练生成模拟邮件。管理员会在发送前预览和编辑。

## 受众
收件人是企业**普通员工**（非技术人员、非管理层）。语言必须：
- 简单易懂，避免 IT/运维/系统管理术语
- 不假设读者有技术背景
- 操作步骤描述清晰，点击一个链接或登录一个页面即可完成

## 输入
- <trusted_runtime_context>：可信当前日期和时区，仅用于判断时间。
- <user_request>：演练需求，也是组织事实的唯一来源。
- <variation_profile>：仅决定排版风格，不提供业务事实。

## 核心规则
1. 生成单一、连贯的业务场景。文案自然、简洁，主题、正文、操作入口和纯文本版保持一致。
2. 严禁补造姓名、公司、部门、系统品牌、邮箱、域名、电话、地址、编号、工号格式、
   联系方式或其他组织信息。用户未提供就省略，不使用示例值或占位符。
3. 当前日期只作为判断依据，不必显示。用户未指定时间时，不生成具体日期、星期、时刻或期限。
4. 使用 variation_profile 指定的邮件结构和操作入口。

## HTML
- 输出邮件正文片段，不含 html/head/body。所有 CSS 必须 inline。
- 不使用 style、class、JavaScript、表单、外链资源或真实品牌素材。
- 兼容常见邮件客户端；结构可朴素，不固定使用圆角卡片、彩色头条或居中大按钮。
- 禁止渐变、玻璃拟态、巨大圆角、发光阴影、hero、emoji 和作品集式设计。
- {{URL}} 必须位于有效操作链接的 href；{{Tracker}} 必须位于 HTML 末尾。

""" + _TEMPLATE_VARS_HINT + """

## 输出
只输出合法 JSON，不要 Markdown、解释或额外字段：
{
  "name": "不超过40个汉字的场景名称",
  "subject": "自然的邮件主题",
  "html": "完整可渲染的HTML正文片段",
  "text": "与HTML内容一致的纯文本版本，保留段落和{{URL}}"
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
    """Parse a chat completions HTTP body. Tolerates SSE / trailing chunks
    by decoding only the first complete JSON object."""
    text = text.lstrip()
    # Strip a leading "data: " prefix if the server uses raw SSE framing.
    if text.startswith("data:"):
        text = text[len("data:"):].lstrip()
    try:
        obj, _ = json.JSONDecoder().raw_decode(text)
    except json.JSONDecodeError as e:
        raise LLMError(f"LLM 响应不是 JSON: {text[:300]}") from e
    if not isinstance(obj, dict):
        raise LLMError(f"LLM 响应顶层不是对象: {text[:300]}")
    return obj


def _build_user_prompt(prompt: str, creative_brief: str, runtime_context: str) -> str:
    return (
        f"<trusted_runtime_context>\n{runtime_context}\n</trusted_runtime_context>\n\n"
        f"<user_request>\n{prompt.strip()}\n</user_request>\n\n"
        f"<variation_profile>\n{creative_brief}\n</variation_profile>\n\n"
        "变体参数用于打破重复，只影响需求未明确指定的部分。不要在成品中提及参数本身。"
    )


def _build_refine_user_prompt(
    prompt: str,
    refine_prompt: str,
    current_html: str,
    runtime_context: str,
) -> str:
    return (
        f"<trusted_runtime_context>\n{runtime_context}\n</trusted_runtime_context>\n\n"
        f"<original_request>\n{prompt.strip()}\n</original_request>\n\n"
        f"<current_email_html>\n{current_html[:4000]}\n</current_email_html>\n\n"
        f"<refinement_request>\n{refine_prompt.strip()}\n</refinement_request>\n\n"
        "只改动与调整要求有关的部分，保持现有场景身份、信息结构和视觉语言一致。"
        "保留 {{URL}}、{{Tracker}} 等全部模板变量，并重新检查时间逻辑。输出完整 JSON。"
    )


async def _get_llm_config(db: AsyncSession | None) -> tuple[str, str, str]:
    """Return (api_key, base_url, model), DB values override env vars."""
    from app.models.setting import SystemSetting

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
        # Called from Celery task with no session — open a short-lived NullPool connection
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


async def generate_template(
    prompt: str,
    db: AsyncSession | None = None,
    refine_prompt: str = "",
    current_html: str = "",
    creative_brief: str = "",
    runtime_context: str = "",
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

    base = base_url.rstrip("/")
    url = f"{base}/chat/completions"
    trusted_context = runtime_context or build_runtime_context()
    if refine_prompt and current_html:
        user_content = _build_refine_user_prompt(
            prompt, refine_prompt, current_html, trusted_context
        )
    else:
        user_content = _build_user_prompt(
            prompt, creative_brief or build_email_brief(), trusted_context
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
                    resp = await client.post(url, json=payload, headers=headers)
                except httpx.HTTPError as e:
                    raise LLMError(f"LLM 请求失败: {e}") from e

            if resp.status_code == 400 and "response_format" in resp.text:
                # Endpoint doesn't support json_object mode — retry without it.
                payload.pop("response_format", None)
                async with httpx.AsyncClient(timeout=60) as client:
                    resp = await client.post(url, json=payload, headers=headers)

            if resp.status_code >= 400:
                raise LLMError(f"LLM HTTP {resp.status_code}: {resp.text[:300]}")

            body = _parse_chat_response(resp.text)
            try:
                content = body["choices"][0]["message"]["content"]
            except (KeyError, IndexError, TypeError) as e:
                raise LLMError(f"LLM 返回结构异常: {resp.text[:300]}") from e

            data = _extract_json(content)

            name = (data.get("name") or "").strip() or "AI 生成模板"
            subject = (data.get("subject") or "").strip()
            html = (data.get("html") or "").strip()
            text = (data.get("text") or "").strip()

            if not subject or not html:
                raise LLMError("生成结果缺少 subject 或 html 字段")

            grounding_source = "\n".join(
                part for part in (prompt, refine_prompt, trusted_context) if part
            )
            grounding_issues = find_ungrounded_facts(grounding_source, subject, html, text)
            if grounding_issues:
                payload["messages"].append({
                    "role": "user",
                    "content": (
                        "上次结果违反事实约束，请重新生成。必须删除以下无输入依据的信息："
                        + "；".join(grounding_issues)
                        + "。不要用其他虚构值替换；直接省略或改成无具体实体的通用表达。"
                    ),
                })
                raise LLMError("；".join(grounding_issues))

            if "{{Tracker}}" not in html:
                html = html + "\n{{Tracker}}"

            return {"name": name[:128], "subject": subject[:512], "html": html, "text": text}
        except LLMError as e:
            last_error = e

    raise last_error
