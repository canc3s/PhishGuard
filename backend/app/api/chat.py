"""Streaming chatbot endpoint using OpenAI function-calling loop."""
import json
from typing import AsyncGenerator

import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.auth import get_current_user
from app.services.ai_template import _get_llm_config, LLMNotConfigured, LLMError
from app.services.chat_tools import TOOLS, execute_tool

router = APIRouter(prefix="/chat", tags=["chat"])

_SYSTEM_PROMPT = """\
你是 PhishGuard 平台的智能助手，帮助安全团队管理内部安全意识演习平台。

你可以：
- 查看和管理演习活动（查询状态、统计、启动、暂停、恢复、完成、立即发送）
- 查看邮件模板、落地页、目标群组、SMTP 配置
- 查看和发起邮箱采集任务
- 获取系统总览数据

规则：
- 执行写操作前，先确认用户意图（如"启动活动 X"需用户明确说"启动"）
- 对于危险操作（立即发送、完成活动），在工具调用前告知用户影响
- 用简洁的中文回答，数字加粗（**N**），列表用 markdown 格式
- 当用户问"哪些活动在运行"等问题，直接调用 list_campaigns，不要问用户
"""


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]


async def _stream_chat(
    messages: list[dict],
    db: AsyncSession,
) -> AsyncGenerator[str, None]:
    try:
        api_key, base_url, model = await _get_llm_config(db)
    except Exception as e:
        yield f"data: {json.dumps({'error': str(e)})}\n\n"
        return

    if not api_key:
        yield f"data: {json.dumps({'error': 'LLM 未配置，请在系统设置中填写 API Key'})}\n\n"
        return

    base = base_url.rstrip("/")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    current_messages = [{"role": "system", "content": _SYSTEM_PROMPT}] + messages

    # Tool-calling loop (max 5 rounds to avoid infinite loops)
    for round_idx in range(5):
        # On the last round or after tool results, detect if tool calls are present
        # by doing a non-streaming call first; only the final text response uses streaming.
        payload = {
            "model": model,
            "messages": current_messages,
            "tools": TOOLS,
            "tool_choice": "auto",
            "stream": False,
        }

        try:
            async with httpx.AsyncClient(timeout=60) as client:
                resp = await client.post(f"{base}/chat/completions", json=payload, headers=headers)
        except httpx.HTTPError as e:
            yield f"data: {json.dumps({'error': f'LLM 请求失败: {e}'})}\n\n"
            return

        if resp.status_code >= 400:
            yield f"data: {json.dumps({'error': f'LLM HTTP {resp.status_code}: {resp.text[:200]}'})}\n\n"
            return

        try:
            body = resp.json()
            choice = body["choices"][0]
            msg = choice["message"]
        except Exception as e:
            yield f"data: {json.dumps({'error': f'响应解析失败: {e}'})}\n\n"
            return

        # No tool calls — re-request with streaming to get real token-by-token output
        if not msg.get("tool_calls"):
            stream_payload = {
                "model": model,
                "messages": current_messages,
                "tools": TOOLS,
                "tool_choice": "none",
                "stream": True,
            }
            try:
                async with httpx.AsyncClient(timeout=60) as client:
                    async with client.stream(
                        "POST", f"{base}/chat/completions",
                        json=stream_payload, headers=headers,
                    ) as stream_resp:
                        if stream_resp.status_code >= 400:
                            # Fall back to the already-fetched content
                            content = msg.get("content") or ""
                            yield f"data: {json.dumps({'delta': content})}\n\n"
                        else:
                            async for line in stream_resp.aiter_lines():
                                if not line.startswith("data:"):
                                    continue
                                data = line[5:].strip()
                                if data == "[DONE]":
                                    break
                                try:
                                    chunk = json.loads(data)
                                    delta = chunk["choices"][0]["delta"].get("content") or ""
                                    if delta:
                                        yield f"data: {json.dumps({'delta': delta})}\n\n"
                                except Exception:
                                    pass
            except httpx.HTTPError:
                # Network error on streaming — fall back to buffered content
                content = msg.get("content") or ""
                yield f"data: {json.dumps({'delta': content})}\n\n"
            yield "data: [DONE]\n\n"
            return

        # Has tool calls — execute them and continue the loop
        current_messages.append(msg)

        for tc in msg["tool_calls"]:
            tool_id = tc["id"]
            tool_name = tc["function"]["name"]
            try:
                tool_args = json.loads(tc["function"]["arguments"])
            except Exception:
                tool_args = {}

            # Notify frontend a tool is being called
            yield f"data: {json.dumps({'tool_call': tool_name})}\n\n"

            result_str = await execute_tool(tool_name, tool_args, db)

            current_messages.append({
                "role": "tool",
                "tool_call_id": tool_id,
                "content": result_str,
            })

    yield f"data: {json.dumps({'error': '超过最大工具调用轮次'})}\n\n"


@router.post("/")
async def chat(
    body: ChatRequest,
    db: AsyncSession = Depends(get_db),
    _=Depends(get_current_user),
):
    messages = [m.model_dump() for m in body.messages]
    return StreamingResponse(
        _stream_chat(messages, db),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
