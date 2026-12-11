import React, { useEffect } from 'react'
import { Button, Tooltip, Space } from 'antd'
import { MessageOutlined, CloseOutlined, RobotOutlined, ExpandOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import ChatPanel from './ChatPanel'
import useChatState from './useChatState'
import { useI18n } from '../../i18n'

/**
 * 全局右下角悬浮 AI 助手组件
 */
export default function ChatBot() {
  const { tr } = useI18n()
  const [open, setOpen] = React.useState(false)
  const navigate = useNavigate()
  const chatState = useChatState()

  useEffect(() => {
    if (open) setTimeout(() => chatState.inputRef.current?.focus(), 100)
  }, [open])

  return (
    <>
      <Tooltip title="打开 AI 助手" placement="left">
        <Button
          type="primary"
          shape="circle"
          size="large"
          aria-label="打开 AI 助手"
          icon={open ? <CloseOutlined /> : <MessageOutlined />}
          onClick={() => setOpen(o => !o)}
          style={{
            position: 'fixed',
            bottom: 28,
            right: 28,
            width: 50,
            height: 50,
            zIndex: 1000,
            boxShadow: '0 6px 20px rgba(22, 119, 255, 0.32)',
            fontSize: 20,
          }}
        />
      </Tooltip>

      {open && (
        <div
          style={{
            position: 'fixed',
            bottom: 92,
            right: 28,
            width: 'min(480px, calc(100vw - 32px))',
            height: 'min(640px, calc(100vh - 130px))',
            background: '#ffffff',
            borderRadius: 14,
            border: '1px solid #eef0f4',
            boxShadow: '0 16px 48px rgba(15, 23, 42, 0.16)',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 999,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              background: '#ffffff',
              borderBottom: '1px solid #f0f2f5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <Space size={10}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: '#e6f4ff',
                  color: '#1677ff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                }}
              >
                <RobotOutlined />
              </div>
              <span style={{ fontWeight: 600, fontSize: 15, color: '#141414' }}>{tr('PhishGuard 助手', 'PhishGuard Assistant')}</span>
            </Space>

            <Space size={4}>
              <Tooltip title="全屏打开">
                <Button
                  type="text"
                  size="small"
                  aria-label="全屏打开 AI 助手"
                  icon={<ExpandOutlined />}
                  onClick={() => {
                    setOpen(false)
                    navigate('/chat')
                  }}
                />
              </Tooltip>
              <Button
                type="text"
                size="small"
                aria-label="关闭 AI 助手"
                icon={<CloseOutlined />}
                onClick={() => setOpen(false)}
              />
            </Space>
          </div>

          <ChatPanel {...chatState} />
        </div>
      )}
    </>
  )
}
