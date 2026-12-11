import React from 'react'
import { Button, Input, Spin, Tag, Avatar } from 'antd'
import {
  SendOutlined, RobotOutlined, UserOutlined, LoadingOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import ReactMarkdown from 'react-markdown'
import { TOOL_LABELS, SUGGESTIONS } from './useChatState'

const mdComponents = {
  p: ({ children }) => <p style={{ margin: '0 0 8px 0', lineHeight: 1.7 }}>{children}</p>,
  ul: ({ children }) => <ul style={{ margin: '4px 0 8px 0', paddingLeft: 20 }}>{children}</ul>,
  ol: ({ children }) => <ol style={{ margin: '4px 0 8px 0', paddingLeft: 20 }}>{children}</ol>,
  li: ({ children }) => <li style={{ marginBottom: 4, lineHeight: 1.6 }}>{children}</li>,
  h1: ({ children }) => (
    <div style={{ fontWeight: 700, fontSize: 16, margin: '10px 0 6px 0', borderBottom: '1px solid #f0f0f0', paddingBottom: 4 }}>
      {children}
    </div>
  ),
  h2: ({ children }) => <div style={{ fontWeight: 600, fontSize: 15, margin: '10px 0 6px 0' }}>{children}</div>,
  h3: ({ children }) => <div style={{ fontWeight: 600, fontSize: 14, margin: '8px 0 4px 0' }}>{children}</div>,
  strong: ({ children }) => <strong style={{ fontWeight: 600 }}>{children}</strong>,
  em: ({ children }) => <em style={{ color: '#595959' }}>{children}</em>,
  hr: () => <hr style={{ border: 'none', borderTop: '1px solid #f0f0f0', margin: '8px 0' }} />,
  blockquote: ({ children }) => (
    <blockquote style={{ margin: '6px 0', paddingLeft: 12, borderLeft: '3px solid #d9d9d9', color: '#595959' }}>
      {children}
    </blockquote>
  ),
  code: ({ inline, children }) =>
    inline ? (
      <code style={{ background: '#f0f2f5', borderRadius: 4, padding: '1px 6px', fontSize: 12, fontFamily: 'monospace' }}>
        {children}
      </code>
    ) : (
      <pre
        style={{
          background: '#1f2937',
          color: '#f3f4f6',
          borderRadius: 8,
          padding: '10px 14px',
          fontSize: 12,
          overflowX: 'auto',
          margin: '6px 0',
          fontFamily: 'monospace',
          lineHeight: 1.6,
        }}
      >
        <code>{children}</code>
      </pre>
    ),
  table: ({ children }) => (
    <div style={{ overflowX: 'auto', margin: '8px 0' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}>{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead style={{ background: '#fafafa' }}>{children}</thead>,
  th: ({ children }) => <th style={{ border: '1px solid #f0f0f0', padding: '6px 10px', textAlign: 'left', fontWeight: 600 }}>{children}</th>,
  td: ({ children }) => <td style={{ border: '1px solid #f0f0f0', padding: '6px 10px' }}>{children}</td>,
}

/**
 * 单条消息气泡组件
 */
function Message({ msg, fontSize = 14 }) {
  const isUser = msg.role === 'user'
  const isAssistant = msg.role === 'assistant'

  if (msg.role === 'tool_call') {
    return (
      <div style={{ textAlign: 'center', margin: '8px 0' }}>
        <Tag
          icon={msg.done ? <CheckCircleOutlined /> : <LoadingOutlined />}
          color={msg.done ? 'success' : 'processing'}
          style={{ fontSize: 12, borderRadius: 999, padding: '2px 10px' }}
        >
          {TOOL_LABELS[msg.tool] || msg.tool}
        </Tag>
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: isUser ? 'row-reverse' : 'row',
        alignItems: 'flex-start',
        gap: 10,
        marginBottom: 16,
      }}
    >
      <Avatar
        size={32}
        icon={isUser ? <UserOutlined /> : <RobotOutlined />}
        style={{
          backgroundColor: isUser ? '#1677ff' : '#e6f4ff',
          color: isUser ? '#ffffff' : '#1677ff',
          flexShrink: 0,
        }}
      />
      <div
        style={{
          maxWidth: '82%',
          background: isUser ? '#1677ff' : '#f5f7fa',
          color: isUser ? '#ffffff' : '#262626',
          border: isUser ? 'none' : '1px solid #eef0f4',
          borderRadius: isUser ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
          padding: '10px 14px',
          fontSize,
          lineHeight: 1.65,
        }}
      >
        {isAssistant ? (
          <ReactMarkdown components={mdComponents}>{msg.content}</ReactMarkdown>
        ) : (
          <span style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</span>
        )}
        {msg.streaming && <span className="sp-cursor-blink" />}
      </div>
    </div>
  )
}

/**
 * 通用聊天面板（复用于全屏 AI 助手页与悬浮弹窗）
 */
export default function ChatPanel({
  messages,
  input,
  setInput,
  loading,
  sendMessage,
  handleKeyDown,
  bottomRef,
  inputRef,
  fontSize = 14,
}) {
  return (
    <>
      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', background: '#ffffff' }}>
        {messages.map((msg, i) => (
          <Message key={msg.id || i} msg={msg} fontSize={fontSize} />
        ))}
        {loading && !messages.some(m => m.streaming) && (
          <div style={{ textAlign: 'center', padding: 12 }}>
            <Spin size="small" />
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {messages.length <= 1 && (
        <div style={{ padding: '0 20px 12px', display: 'flex', flexWrap: 'wrap', gap: 8, background: '#ffffff' }}>
          {SUGGESTIONS.map(s => (
            <Button
              key={s}
              size="small"
              shape="round"
              style={{ fontSize: 12, color: '#595959' }}
              onClick={() => {
                setInput(s)
                setTimeout(() => inputRef.current?.focus(), 0)
              }}
            >
              {s}
            </Button>
          ))}
        </div>
      )}

      <div style={{ padding: '12px 16px 14px', borderTop: '1px solid #f0f2f5', background: '#fafafa' }}>
        <div className="sp-composer">
          <Input.TextArea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入问题或指令，Enter 发送，Shift + Enter 换行"
            autoSize={{ minRows: 1, maxRows: 5 }}
            disabled={loading}
            style={{ flex: 1, fontSize }}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            aria-label="发送消息"
            onClick={sendMessage}
            disabled={!input.trim() || loading}
            style={{ borderRadius: 8, height: 34, width: 38, flexShrink: 0 }}
          />
        </div>
      </div>
    </>
  )
}
