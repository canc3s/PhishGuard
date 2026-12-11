import React from 'react'
import { Button, Space, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'

const { Title, Text } = Typography

/**
 * 统一页面标题栏组件（Ant Design Pro 风格）
 * 提供一致的标题层级、可选返回按钮、状态标签、副标题与右侧操作区。
 *
 * 参数:
 *   title: 页面主标题
 *   subtitle: 可选副标题或说明文案
 *   tag: 可选标题右侧标签节点
 *   onBack: 可选返回回调（传入时渲染返回按钮）
 *   extra: 可选右侧操作区节点
 */
export default function PageHeader({ title, subtitle, tag, onBack, extra }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: subtitle ? 'flex-start' : 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 20,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
        {onBack && (
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={onBack}
            aria-label="返回上一页"
            style={{ marginTop: 2, flexShrink: 0 }}
          />
        )}
        <div style={{ minWidth: 0 }}>
          <Space align="center" size={10} wrap>
            <Title
              level={4}
              style={{
                margin: 0,
                fontSize: 20,
                fontWeight: 600,
                lineHeight: 1.35,
                color: '#141414',
              }}
            >
              {title}
            </Title>
            {tag}
          </Space>
          {subtitle && (
            <Text
              type="secondary"
              style={{
                display: 'block',
                marginTop: 4,
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              {subtitle}
            </Text>
          )}
        </div>
      </div>

      {extra && (
        <Space wrap size={8} style={{ flexShrink: 0 }}>
          {extra}
        </Space>
      )}
    </div>
  )
}
