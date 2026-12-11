import { useState, useRef, useEffect } from 'react'
import { chatStream } from '../../api/api'

export const INITIAL_MESSAGE = {
  role: 'assistant',
  content: '你好！我是 PhishGuard 助手，可以帮你查询和操作平台的各项功能。\n\nHello! I am the PhishGuard Assistant. You can ask me to:\n- 查看活动状态和统计 / Check campaign status & stats\n- 启动/暂停/完成活动 / Launch, pause, or complete campaigns\n- 查询目标群组、模板、落地页 / Query target groups, templates, landing pages',
}

export const TOOL_LABELS = {
  list_campaigns: '查询活动列表',
  get_campaign_stats: '获取活动统计',
  launch_campaign: '启动活动',
  send_now_campaign: '立即发送',
  pause_campaign: '暂停活动',
  resume_campaign: '恢复活动',
  complete_campaign: '完成活动',
  list_templates: '查询模板',
  list_landing_pages: '查询落地页',
  list_groups: '查询目标群组',
  list_sending_profiles: '查询发件配置',
  list_harvest_jobs: '查询采集任务',
  start_harvest: '发起邮箱采集',
  get_dashboard_summary: '获取系统总览',
}

export const SUGGESTIONS = [
  '系统总览数据',
  '当前有哪些活动？',
  '正在运行的活动统计',
  '目标群组有哪些？',
]

export default function useChatState() {
  const [messages, setMessages] = useState([INITIAL_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = async () => {
    const text = input.trim()
    if (!text || loading) return
    setInput('')
    setLoading(true)

    const userMsg = { role: 'user', content: text }
    const history = messages.filter(m => m.role === 'user' || m.role === 'assistant')
    setMessages(prev => [...prev, userMsg])

    const streamId = `stream-${Date.now()}`

    try {
      const resp = await chatStream(
        [...history, userMsg].map(m => ({ role: m.role, content: m.content }))
      )
      const reader = resp.body.getReader()
      const decoder = new TextDecoder()
      let assistantContent = ''

      setMessages(prev => [...prev, { id: streamId, role: 'assistant', content: '', streaming: true }])

      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6).trim()
          if (data === '[DONE]') continue
          try {
            const parsed = JSON.parse(data)
            if (parsed.delta) {
              assistantContent += parsed.delta
              setMessages(prev => prev.map(m =>
                m.id === streamId ? { ...m, content: assistantContent } : m
              ))
            } else if (parsed.tool_call) {
              setMessages(prev => {
                const idx = prev.findIndex(m => m.id === streamId)
                const toolMsg = { role: 'tool_call', tool: parsed.tool_call, streamId, done: false }
                if (idx === -1) return [...prev, toolMsg]
                return [...prev.slice(0, idx), toolMsg, ...prev.slice(idx)]
              })
            } else if (parsed.error) {
              assistantContent = `错误：${parsed.error}`
              setMessages(prev => prev.map(m =>
                m.id === streamId
                  ? { role: 'assistant', content: assistantContent, streaming: false }
                  : m
              ))
            }
          } catch { }
        }
      }

      setMessages(prev => prev.map(m => {
        if (m.id === streamId) return { ...m, streaming: false }
        if (m.role === 'tool_call' && m.streamId === streamId) return { ...m, done: true }
        return m
      }))
    } catch (e) {
      setMessages(prev => {
        const cleaned = prev.filter(m => !(m.id === streamId && !m.content))
        return [...cleaned, { role: 'assistant', content: `请求失败：${e.message}` }]
      })
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return { messages, input, setInput, loading, sendMessage, handleKeyDown, bottomRef, inputRef }
}
