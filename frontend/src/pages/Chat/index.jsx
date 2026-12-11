import React, { useEffect } from 'react'
import { Card, Space, Typography, Tag } from 'antd'
import { RobotOutlined } from '@ant-design/icons'
import ChatPanel from '../../components/ChatBot/ChatPanel'
import useChatState from '../../components/ChatBot/useChatState'

import { useI18n } from '../../i18n'

const { Text } = Typography

/**
 * 全屏 AI 助手页面
 * 提供多轮对话、平台工具调用状态可视化与快捷指令入口。
 */
export default function Chat() {
  const { tr } = useI18n()
  const chatState = useChatState()

  useEffect(() => {
    setTimeout(() => chatState.inputRef.current?.focus(), 100)
  }, [])

  return (
    <div className="sp-page" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Card
        className="sp-card"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          height: 'calc(100vh - 104px)',
          overflow: 'hidden',
        }}
        styles={{
          header: { borderBottom: '1px solid #f0f2f5', padding: '12px 20px' },
          body: { flex: 1, display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' },
        }}
        title={
          <Space size={10}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: '#e6f4ff',
                color: '#1677ff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 17,
              }}
            >
              <RobotOutlined />
            </div>
            <div style={{ lineHeight: 1.25 }}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>{tr('PhishGuard AI 助手', 'PhishGuard AI Assistant')}</div>
              <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                {tr('支持自然语言查询演习数据、控制活动状态与发起采集任务', 'Query simulation metrics, manage campaigns, and launch tasks with natural language')}
              </Text>
            </div>
          </Space>
        }
        extra={<Tag color="blue">{tr('工具调用已就绪', 'Tools Ready')}</Tag>}
      >
        <ChatPanel {...chatState} fontSize={14} />
      </Card>
    </div>
  )
}
