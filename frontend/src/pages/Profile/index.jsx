import React, { useEffect, useState } from 'react'
import { Card, Button, Input, Typography, Space, message, Popconfirm, Descriptions, Avatar, Tag } from 'antd'
import { CopyOutlined, ReloadOutlined, UserOutlined, KeyOutlined } from '@ant-design/icons'
import { getMe, regenerateApiToken } from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Paragraph, Text } = Typography

/**
 * 个人账户与 API Token 设置页
 */
export default function Profile() {
  const { tr } = useI18n()
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [tokenVisible, setTokenVisible] = useState(false)
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    getMe().then(r => setUser(r.data)).catch(() => {})
  }, [])

  const onRegenerate = async () => {
    setGenerating(true)
    try {
      const { data } = await regenerateApiToken()
      setToken(data.api_token)
      setTokenVisible(true)
      message.success('API Token 已生成，请立即复制保存，关闭后不再显示明文')
    } catch {
      message.error('生成失败')
    } finally {
      setGenerating(false)
    }
  }

  const onCopy = () => {
    if (token) {
      navigator.clipboard.writeText(token)
      message.success('已复制到剪贴板')
    }
  }

  return (
    <div className="sp-page-narrow" style={{ maxWidth: 760 }}>
      <PageHeader
        title={tr('个人设置', 'Account Profile')}
        subtitle={tr('查看当前登录账号资料并管理用于自动化调用的 API 访问令牌', 'View account details and manage API access tokens for automation')}
      />

      <Card className="sp-card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <Avatar size={52} style={{ backgroundColor: '#1677ff', fontSize: 22 }} icon={<UserOutlined />}>
            {user?.username ? user.username.slice(0, 1).toUpperCase() : null}
          </Avatar>
          <div>
            <Space align="center">
              <Text strong style={{ fontSize: 18 }}>{user?.username || '-'}</Text>
              {user?.role && <Tag color="blue">{user.role}</Tag>}
            </Space>
            <div style={{ fontSize: 13, color: '#8c8c8c', marginTop: 2 }}>
              注册于 {fmtDate(user?.created_at)}
            </div>
          </div>
        </div>

        <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
          <Descriptions.Item label="用户名">{user?.username || '-'}</Descriptions.Item>
          <Descriptions.Item label="角色权限">{user?.role || '-'}</Descriptions.Item>
          <Descriptions.Item label="创建时间" span={2}>{fmtDate(user?.created_at)}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card className="sp-card" title={<Space><KeyOutlined />API Token 密钥</Space>}>
        <Paragraph type="secondary" style={{ marginBottom: 16, fontSize: 13 }}>
          API Token 用于脚本或外部系统程序化调用接口，在 HTTP 请求头中传入{' '}
          <Text code>X-API-Token: &lt;token&gt;</Text> 即可认证。每次重新生成都会立即吊销旧 Token。
        </Paragraph>

        {token ? (
          <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
            <Input.Password
              value={token}
              visibilityToggle={{ visible: tokenVisible, onVisibleChange: setTokenVisible }}
              readOnly
              style={{ fontFamily: 'monospace' }}
            />
            <Button icon={<CopyOutlined />} onClick={onCopy}>复制</Button>
          </Space.Compact>
        ) : (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: 8,
              background: '#fafafa',
              border: '1px solid #f0f2f5',
              marginBottom: 16,
            }}
          >
            <Text type="secondary" style={{ fontSize: 13 }}>
              尚未生成 Token，或 Token 在其他会话中生成（出于安全策略不展示已有 Token 明文）。
            </Text>
          </div>
        )}

        <Popconfirm
          title="重新生成将使现有 Token 立即失效，确定继续？"
          onConfirm={onRegenerate}
          okText="确定"
          cancelText="取消"
        >
          <Button icon={<ReloadOutlined />} loading={generating} type={token ? 'default' : 'primary'}>
            {token ? '重新生成 Token' : '生成 API Token'}
          </Button>
        </Popconfirm>
      </Card>
    </div>
  )
}
