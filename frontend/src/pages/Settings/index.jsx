import React, { useEffect, useState } from 'react'
import {
  Badge, Card, Form, Input, InputNumber, Button, Typography, message, Space,
  Tag, Descriptions, Spin, Tabs, Grid, Divider, Row, Col, Alert,
} from 'antd'
import {
  ApiOutlined, CheckCircleOutlined, CloudServerOutlined, GlobalOutlined,
  KeyOutlined, LinkOutlined, MonitorOutlined, ReloadOutlined, SaveOutlined,
  TeamOutlined, ThunderboltOutlined, SafetyOutlined,
} from '@ant-design/icons'
import {
  getLLMSettings, updateLLMSettings, testLLMSettings,
  getWebhookSettings, updateWebhookSettings, testWebhookSettings,
  getPhishSettings, updatePhishSettings,
  getAuthWhitelist, updateAuthWhitelist,
  getRateLimits, updateRateLimits,
  getMonitorSettings, updateMonitorSettings,
  getMonitorLastResult, triggerMonitorCheck,
  getTunnelSettings, updateTunnelSettings, startTunnel, stopTunnel, getTunnelStatus, initTunnelKey,
} from '../../api/api'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Title, Paragraph, Text } = Typography
const { useBreakpoint } = Grid

/**
 * 系统设置中心（Ant Design Pro 左侧分栏布局）
 * 将基础链接、访问白名单、LLM/Webhook、限速监控及 SSH 公网隧道分类组织，告别超长滚动。
 */
export default function Settings() {
  const { tr } = useI18n()
  const screens = useBreakpoint()
  const isMobile = screens.md === false

  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const [webhookForm] = Form.useForm()
  const [webhookSaving, setWebhookSaving] = useState(false)
  const [webhookTesting, setWebhookTesting] = useState(false)

  const [phishForm] = Form.useForm()
  const [phishSaving, setPhishSaving] = useState(false)

  const [whitelistForm] = Form.useForm()
  const [whitelistSaving, setWhitelistSaving] = useState(false)

  const [rlForm] = Form.useForm()
  const [rlSaving, setRlSaving] = useState(false)

  const [monForm] = Form.useForm()
  const [monSaving, setMonSaving] = useState(false)
  const [monChecking, setMonChecking] = useState(false)
  const [monResult, setMonResult] = useState(null)
  const [monResultLoading, setMonResultLoading] = useState(false)

  const [sshForm] = Form.useForm()
  const [sshSaving, setSshSaving] = useState(false)
  const [sshStarting, setSshStarting] = useState(false)
  const [sshStopping, setSshStopping] = useState(false)
  const [tunnelStatus, setTunnelStatus] = useState({ running: false, url: '', error: '' })
  const [tunnelEnabled, setTunnelEnabled] = useState(false)
  const [initPassword, setInitPassword] = useState('')
  const [initIniting, setInitIniting] = useState(false)

  const loadMonResult = () => {
    setMonResultLoading(true)
    getMonitorLastResult()
      .then(r => setMonResult(r.data))
      .catch(() => {})
      .finally(() => setMonResultLoading(false))
  }

  useEffect(() => {
    getLLMSettings().then(r => form.setFieldsValue(r.data)).catch(() => message.error('加载 LLM 配置失败'))
    getWebhookSettings().then(r => webhookForm.setFieldsValue(r.data)).catch(() => message.error('加载 Webhook 配置失败'))
    getPhishSettings().then(r => phishForm.setFieldsValue(r.data)).catch(() => message.error('加载钓鱼链接配置失败'))
    getAuthWhitelist().then(r => whitelistForm.setFieldsValue(r.data)).catch(() => {})
    getRateLimits().then(r => rlForm.setFieldsValue(r.data)).catch(() => {})
    getMonitorSettings().then(r => monForm.setFieldsValue(r.data)).catch(() => {})
    loadMonResult()
    getTunnelSettings()
      .then(r => {
        sshForm.setFieldsValue(r.data)
        setTunnelEnabled(r.data.tunnel_enabled)
      })
      .catch(() => {})
    getTunnelStatus().then(r => setTunnelStatus(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!tunnelEnabled) return
    const t = setInterval(() => {
      getTunnelStatus().then(r => setTunnelStatus(r.data)).catch(() => {})
    }, 5000)
    return () => clearInterval(t)
  }, [tunnelEnabled])

  const onSave = async values => {
    setSaving(true)
    try {
      await updateLLMSettings(values)
      message.success('配置已保存，立即生效')
    } catch {
      message.error('保存失败')
    } finally {
      setSaving(false)
    }
  }

  const onTest = async () => {
    const values = form.getFieldsValue()
    if (!values.openai_api_key || !values.openai_base_url) {
      message.warning('请先填写 API Key 和 Base URL')
      return
    }
    setTesting(true)
    try {
      const r = await testLLMSettings(values)
      message.success(`连通性测试通过：${r.data.model || 'OK'}`)
    } catch (e) {
      message.error(`测试失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setTesting(false)
    }
  }

  const onWebhookSave = async values => {
    setWebhookSaving(true)
    try {
      await updateWebhookSettings(values)
      message.success('Webhook 配置已保存')
    } catch {
      message.error('保存失败')
    } finally {
      setWebhookSaving(false)
    }
  }

  const onWebhookTest = async () => {
    const values = webhookForm.getFieldsValue()
    if (!values.webhook_url) {
      message.warning('请先填写 Webhook URL')
      return
    }
    setWebhookSaving(true)
    try {
      await updateWebhookSettings(values)
    } catch {
      message.error('保存失败')
      setWebhookSaving(false)
      return
    }
    setWebhookSaving(false)
    setWebhookTesting(true)
    try {
      const r = await testWebhookSettings()
      message.success(`Webhook 测试成功，状态码：${r.data.status_code}`)
    } catch (e) {
      message.error(`测试失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setWebhookTesting(false)
    }
  }

  const onPhishSave = async values => {
    setPhishSaving(true)
    try {
      await updatePhishSettings(values)
      message.success('链接基础地址已保存，下次发送活动时生效')
    } catch {
      message.error('保存失败')
    } finally {
      setPhishSaving(false)
    }
  }

  const onWhitelistSave = async values => {
    setWhitelistSaving(true)
    try {
      await updateAuthWhitelist(values)
      message.success('白名单已保存，下次登录时生效')
    } catch {
      message.error('保存失败')
    } finally {
      setWhitelistSaving(false)
    }
  }

  const onRlSave = async values => {
    setRlSaving(true)
    try {
      await updateRateLimits(values)
      message.success('限速配置已保存，5 分钟内生效')
    } catch {
      message.error('保存失败')
    } finally {
      setRlSaving(false)
    }
  }

  const onMonSave = async values => {
    setMonSaving(true)
    try {
      await updateMonitorSettings(values)
      message.success('监控配置已保存')
    } catch {
      message.error('保存失败')
    } finally {
      setMonSaving(false)
    }
  }

  const onMonCheck = async () => {
    setMonChecking(true)
    try {
      await triggerMonitorCheck()
      message.info('健康检查已触发，约 10s 后可刷新查看结果')
      setTimeout(loadMonResult, 12000)
    } catch (e) {
      message.error(`触发失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setMonChecking(false)
    }
  }

  const onSshSave = async values => {
    setSshSaving(true)
    try {
      await updateTunnelSettings(values)
      setTunnelEnabled(values.tunnel_enabled)
      message.success('SSH 隧道配置已保存')
    } catch {
      message.error('保存失败')
    } finally {
      setSshSaving(false)
    }
  }

  const onStartTunnel = async () => {
    setSshStarting(true)
    try {
      const r = await startTunnel()
      setTunnelEnabled(true)
      setTunnelStatus({ running: true, url: r.data.url, error: '' })
      message.success(`隧道已启动，phish_base_url 已更新为 ${r.data.url}`)
      getPhishSettings().then(res => phishForm.setFieldsValue(res.data)).catch(() => {})
    } catch (e) {
      message.error(`启动失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setSshStarting(false)
    }
  }

  const onStopTunnel = async () => {
    setSshStopping(true)
    try {
      await stopTunnel()
      setTunnelEnabled(false)
      setTunnelStatus({ running: false, url: '', error: '' })
      message.success('隧道已停止')
    } catch {
      message.error('停止失败')
    } finally {
      setSshStopping(false)
    }
  }

  const onInitKey = async () => {
    const { ssh_host, ssh_port, ssh_user } = sshForm.getFieldsValue()
    if (!ssh_host || !ssh_user) { message.warning('请先填写 SSH 主机和用户名'); return }
    if (!initPassword) { message.warning('请输入 SSH 密码'); return }
    setInitIniting(true)
    try {
      await initTunnelKey({ ssh_host, ssh_port: ssh_port || 22, ssh_user, ssh_password: initPassword })
      setInitPassword('')
      sshForm.setFieldValue('ssh_private_key', '***')
      message.success('密钥已生成并上传，私钥已加密保存')
    } catch (e) {
      message.error(`初始化失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setInitIniting(false)
    }
  }

  const panelStyle = { maxWidth: 680, padding: isMobile ? '8px 0' : '4px 16px' }

  const tabItems = [
    {
      key: 'basic',
      label: <Space size={8}><GlobalOutlined />{tr('基础与访问', 'General & Access')}</Space>,
      children: (
        <div style={panelStyle}>
          <Title level={5} style={{ marginTop: 0 }}>演习链接基础地址</Title>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            邮件中 <Text code>{'{{URL}}'}</Text> 和追踪像素所使用的前缀地址，需填写收件人可访问的真实 IP 或域名（末尾不加斜杠）。
          </Paragraph>
          <Form form={phishForm} layout="vertical" onFinish={onPhishSave}>
            <Form.Item label="基础地址" name="phish_base_url" rules={[{ required: true, message: '必填' }]}>
              <Input placeholder="http://your-server-ip:8080" spellCheck={false} />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={phishSaving}>
              保存地址
            </Button>
          </Form>

          <Divider />

          <Title level={5}><Space><TeamOutlined />用户访问白名单（CAS 模式）</Space></Title>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            启用 CAS 单点登录后，仅允许列表内的用户名登录管理后台。每行一个用户名，留空则拒绝所有人。
          </Paragraph>
          <Form form={whitelistForm} layout="vertical" onFinish={onWhitelistSave}>
            <Form.Item name="usernames" label="允许的用户名（每行一个）">
              <Input.TextArea rows={6} placeholder={'alice\nbob\ncharlie'} style={{ fontFamily: 'monospace' }} spellCheck={false} />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={whitelistSaving}>
              保存白名单
            </Button>
          </Form>
        </div>
      ),
    },
    {
      key: 'integrations',
      label: <Space size={8}><ApiOutlined />{tr('AI 与 Webhook', 'AI & Webhooks')}</Space>,
      children: (
        <div style={panelStyle}>
          <Title level={5} style={{ marginTop: 0 }}>LLM 模型配置</Title>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            支持 OpenAI 及兼容 <Text code>/v1/chat/completions</Text> 协议的服务（DeepSeek / Qwen / vLLM 等），保存后立即生效。
          </Paragraph>
          <Form form={form} layout="vertical" onFinish={onSave}>
            <Form.Item label="Base URL" name="openai_base_url" rules={[{ required: true, message: '必填' }]}>
              <Input placeholder="http://your-llm-host/v1" spellCheck={false} />
            </Form.Item>
            <Form.Item label="API Key" name="openai_api_key" rules={[{ required: true, message: '必填' }]}>
              <Input.Password placeholder="sk-..." visibilityToggle />
            </Form.Item>
            <Row gutter={16}>
              <Col xs={24} sm={16}>
                <Form.Item label="Model" name="openai_model" rules={[{ required: true, message: '必填' }]}>
                  <Input placeholder="gpt-4o-mini / deepseek-chat" spellCheck={false} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item label="生成重试次数" name="llm_retry_count">
                  <InputNumber min={1} max={10} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
            <Space>
              <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>保存配置</Button>
              <Button icon={<CheckCircleOutlined />} loading={testing} onClick={onTest}>测试连通性</Button>
            </Space>
          </Form>

          <Divider />

          <Title level={5}><Space><LinkOutlined />Webhook 事件推送</Space></Title>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            将演习事件（开信、点击、提交）实时推送到指定 URL。填写密钥后将在请求头附带 <Text code>X-PhishGuard-Signature</Text>。
          </Paragraph>
          <Form form={webhookForm} layout="vertical" onFinish={onWebhookSave}>
            <Form.Item label="Webhook URL" name="webhook_url">
              <Input placeholder="https://your-server.com/hook" spellCheck={false} />
            </Form.Item>
            <Form.Item label="签名密钥（可选）" name="webhook_secret">
              <Input.Password placeholder="留空则不签名" visibilityToggle />
            </Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={webhookSaving}>保存配置</Button>
              <Button icon={<CheckCircleOutlined />} loading={webhookTesting} onClick={onWebhookTest}>发送测试事件</Button>
            </Space>
          </Form>
        </div>
      ),
    },
    {
      key: 'security',
      label: <Space size={8}><SafetyOutlined />{tr('限速与监控', 'Rate Limit & Monitor')}</Space>,
      children: (
        <div style={panelStyle}>
          <Title level={5} style={{ marginTop: 0 }}>phish-server 频率限制</Title>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            限制单个 IP 对各端点的访问频次，格式为 <Text code>N/minute</Text> 或 <Text code>N/hour</Text>，保存后约 5 分钟内生效。
          </Paragraph>
          <Form form={rlForm} layout="vertical" onFinish={onRlSave}>
            <Row gutter={16}>
              <Col xs={24} sm={8}>
                <Form.Item label="追踪像素 (/t)" name="rl_tracking">
                  <Input placeholder="100/minute" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item label="落地页访问" name="rl_landing">
                  <Input placeholder="30/minute" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item label="表单提交 (POST)" name="rl_submit">
                  <Input placeholder="10/minute" />
                </Form.Item>
              </Col>
            </Row>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={rlSaving}>保存限速</Button>
          </Form>

          <Divider />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Title level={5} style={{ margin: 0 }}><Space><MonitorOutlined />phish-server 健康监控</Space></Title>
            <Space>
              <Button icon={<ReloadOutlined />} size="small" onClick={loadMonResult} loading={monResultLoading}>刷新状态</Button>
              <Button type="primary" size="small" icon={<CheckCircleOutlined />} onClick={onMonCheck} loading={monChecking}>立即检查</Button>
            </Space>
          </div>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            后台定期探活 phish-server 服务健康度，异常时通过 Webhook 发送告警。
          </Paragraph>

          <Form form={monForm} layout="vertical" onFinish={onMonSave} style={{ marginBottom: 20 }}>
            <Form.Item label="Health URL" name="monitor_health_url">
              <Input placeholder="http://phish-server:8080/health" spellCheck={false} />
            </Form.Item>
            <Row gutter={16}>
              <Col xs={24} sm={8}>
                <Form.Item label="检查间隔（分钟）" name="monitor_interval_minutes">
                  <Input placeholder="5" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item label="错误率告警阈值" name="monitor_alert_error_rate">
                  <Input placeholder="0.1" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item label="限速命中率阈值" name="monitor_alert_rate_limit_rate">
                  <Input placeholder="0.2" />
                </Form.Item>
              </Col>
            </Row>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={monSaving}>保存监控配置</Button>
          </Form>

          {monResultLoading ? (
            <Spin size="small" />
          ) : monResult ? (
            <Descriptions size="small" bordered column={2} title="上次探活结果">
              <Descriptions.Item label="检查时间">{monResult.checked_at || '—'}</Descriptions.Item>
              <Descriptions.Item label="状态">
                {monResult.status === 'ok' ? (
                  <Tag color="success">正常</Tag>
                ) : monResult.status === 'no_data' ? (
                  <Tag color="default">暂无数据</Tag>
                ) : (
                  <Tag color="error">{monResult.status}</Tag>
                )}
              </Descriptions.Item>
              {monResult.metrics && (
                <>
                  <Descriptions.Item label="总请求数">{monResult.metrics.requests_total ?? '—'}</Descriptions.Item>
                  <Descriptions.Item label="错误数">{monResult.metrics.errors_total ?? '—'}</Descriptions.Item>
                  <Descriptions.Item label="限速命中数">{monResult.metrics.rate_limit_hits ?? '—'}</Descriptions.Item>
                  <Descriptions.Item label="运行时长（秒）">{monResult.metrics.uptime_seconds ?? '—'}</Descriptions.Item>
                </>
              )}
              {monResult.anomalies?.length > 0 && (
                <Descriptions.Item label="告警" span={2}>
                  {monResult.anomalies.map((a, i) => <Tag color="orange" key={i}>{a}</Tag>)}
                </Descriptions.Item>
              )}
            </Descriptions>
          ) : null}
        </div>
      ),
    },
    {
      key: 'tunnel',
      label: (
        <Space size={8}>
          <CloudServerOutlined />
          <span>{tr('SSH 隧道', 'SSH Tunnel')}</span>
          {tunnelStatus.running && <Badge status="processing" />}
        </Space>
      ),
      children: (
        <div style={panelStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Title level={5} style={{ margin: 0 }}>SSH 反向隧道（自动暴露 phish-server）</Title>
            <Badge
              status={tunnelStatus.running ? 'processing' : tunnelStatus.error ? 'error' : 'default'}
              text={tunnelStatus.running ? '运行中' : tunnelStatus.error ? '错误' : '已停止'}
            />
          </div>
          <Paragraph type="secondary" style={{ fontSize: 13 }}>
            配置 VPS SSH 信息后，系统将自动建立反向隧道并配置 Caddy 提供 HTTPS 公网入口，启动成功后自动更新 <Text code>phish_base_url</Text>。
          </Paragraph>

          {tunnelStatus.error && (
            <Alert type="error" showIcon message={`隧道错误：${tunnelStatus.error}`} style={{ marginBottom: 16 }} />
          )}
          {tunnelStatus.running && tunnelStatus.url && (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 16 }}
              message={
                <span>
                  当前公网地址：<a href={tunnelStatus.url} target="_blank" rel="noreferrer">{tunnelStatus.url}</a>
                  {tunnelStatus.uptime_seconds > 0 && (
                    <Text type="secondary" style={{ marginLeft: 12, fontSize: 12 }}>
                      已运行 {Math.floor(tunnelStatus.uptime_seconds / 60)} 分钟
                      {tunnelStatus.reconnect_count > 0 && `，重连 ${tunnelStatus.reconnect_count} 次`}
                    </Text>
                  )}
                </span>
              }
            />
          )}

          <Form form={sshForm} layout="vertical" onFinish={onSshSave}>
            <Row gutter={16}>
              <Col xs={24} sm={12}>
                <Form.Item label="SSH 主机" name="ssh_host" rules={[{ required: true, message: '必填' }]}>
                  <Input placeholder="your-vps.example.com 或 IP" spellCheck={false} />
                </Form.Item>
              </Col>
              <Col xs={12} sm={6}>
                <Form.Item label="SSH 端口" name="ssh_port">
                  <InputNumber min={1} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={12} sm={6}>
                <Form.Item label="用户名" name="ssh_user" rules={[{ required: true, message: '必填' }]}>
                  <Input placeholder="root" spellCheck={false} />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="SSH 密码（一次性，用于自动生成并上传密钥）">
              <Space.Compact style={{ width: '100%' }}>
                <Input.Password
                  value={initPassword}
                  onChange={e => setInitPassword(e.target.value)}
                  placeholder="输入 SSH 密码后点右侧按钮"
                  visibilityToggle
                />
                <Button icon={<KeyOutlined />} loading={initIniting} onClick={onInitKey}>
                  自动初始化密钥
                </Button>
              </Space.Compact>
            </Form.Item>

            <Form.Item label="SSH 私钥（PEM 格式，或通过上方密码自动生成）" name="ssh_private_key">
              <Input.TextArea
                rows={5}
                placeholder={'-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----'}
                style={{ fontFamily: 'monospace', fontSize: 12 }}
              />
            </Form.Item>

            <Row gutter={16}>
              <Col xs={24} sm={8}>
                <Form.Item label="远端监听端口" name="ssh_remote_port">
                  <InputNumber min={1024} max={65535} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={16}>
                <Form.Item label="绑定域名（已解析到 VPS）" name="tunnel_domain" rules={[{ required: true, message: '必填' }]}>
                  <Input placeholder="phish.example.com" prefix={<GlobalOutlined style={{ color: '#8c8c8c' }} />} spellCheck={false} />
                </Form.Item>
              </Col>
            </Row>

            <Space wrap>
              <Button htmlType="submit" icon={<SaveOutlined />} loading={sshSaving}>保存配置</Button>
              <Button type="primary" icon={<ThunderboltOutlined />} loading={sshStarting} onClick={onStartTunnel}>启动隧道</Button>
              <Button danger icon={<ReloadOutlined />} loading={sshStopping} onClick={onStopTunnel} disabled={!tunnelStatus.running}>停止隧道</Button>
            </Space>
          </Form>
        </div>
      ),
    },
  ]

  return (
    <div className="sp-page-narrow">
      <PageHeader
        title={tr('系统设置', 'System Settings')}
        subtitle={tr('集中配置演习基础地址、认证白名单、大模型接入、Webhook 推送与公网隧道', 'Configure base URLs, CAS whitelist, LLM providers, webhooks, rate limits, and SSH tunnels')}
      />

      <Card className="sp-card" styles={{ body: { padding: isMobile ? 16 : '20px 24px 20px 8px' } }}>
        <Tabs
          tabPosition={isMobile ? 'top' : 'left'}
          items={tabItems}
        />
      </Card>
    </div>
  )
}
