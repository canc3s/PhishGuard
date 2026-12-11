import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Card, Row, Col, Table, Tag, Button, Typography, Timeline, Space, Popconfirm,
  message, Descriptions, Tabs, Modal, Form, DatePicker, TimePicker, Input, Empty,
} from 'antd'
import {
  BarChartOutlined, DownloadOutlined, PauseCircleOutlined, PlayCircleOutlined,
  CheckCircleOutlined, ThunderboltOutlined, EyeOutlined, StopOutlined,
  ClockCircleOutlined, ReloadOutlined, TeamOutlined, SendOutlined,
  MailOutlined, LinkOutlined, WarningOutlined, SafetyCertificateOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getCampaign, getCampaignStats, getCampaignResults, getCampaignTimeline,
  pauseCampaign, resumeCampaign, completeCampaign, exportCampaignResults,
  getPhishSettings, sendNowCampaign, setTargetWhitelisted, rescheduleCampaign,
} from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import MetricCard from '../../components/common/MetricCard'
import {
  CampaignStatusTag, ResultStatusTag, RESULT_STATUS_MAP,
} from '../../components/common/StatusBadge'

const { Text } = Typography

/**
 * 解析事件详情 JSON 字符串
 */
function parseDetails(details) {
  if (!details) return {}
  try {
    return typeof details === 'string' ? JSON.parse(details) : details
  } catch {
    return {}
  }
}

/**
 * 格式化百分比
 */
function fmtRate(a, b) {
  return b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '0.0%'
}

/**
 * 表单提交数据详情弹窗
 */
function SubmittedDataModal({ event, onClose }) {
  if (!event) return null
  const details = parseDetails(event.details)
  const submitted = details.submitted || {}
  const entries = Object.entries(submitted)

  return (
    <Modal
      title={
        <Space>
          <ResultStatusTag status="Submitted Data" />
          <span>{fmtDate(event.time)}</span>
        </Space>
      }
      open
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
      width={540}
    >
      <Descriptions column={1} size="small" bordered style={{ marginTop: 8 }}>
        <Descriptions.Item label="来源 IP">{event.ip || '-'}</Descriptions.Item>
        <Descriptions.Item label="提交时间">{fmtDate(event.time)}</Descriptions.Item>
      </Descriptions>
      <div style={{ marginTop: 16 }}>
        <Text strong>提交的字段内容</Text>
        {entries.length > 0 ? (
          <Table
            style={{ marginTop: 8 }}
            size="small"
            pagination={false}
            bordered
            rowKey="field"
            dataSource={entries.map(([field, value]) => ({ field, value: String(value) }))}
            columns={[
              {
                title: '字段名',
                dataIndex: 'field',
                width: '36%',
                render: v => <Text code>{v}</Text>,
              },
              {
                title: '提交值',
                dataIndex: 'value',
                render: v => <span style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{v}</span>,
              },
            ]}
          />
        ) : (
          <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>无字段数据</Text>
        )}
      </div>
    </Modal>
  )
}

/**
 * 调整活动发送时间弹窗
 */
function RescheduleModal({ campaign, onClose, onSaved }) {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    form.setFieldsValue({
      launch_date: campaign.launch_date ? dayjs(campaign.launch_date) : null,
      send_by: campaign.send_by ? dayjs(campaign.send_by) : null,
      send_window_start: campaign.send_window_start ? dayjs(campaign.send_window_start, 'HH:mm:ss') : null,
      send_window_end: campaign.send_window_end ? dayjs(campaign.send_window_end, 'HH:mm:ss') : null,
    })
  }, [campaign])

  const onOk = async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      await rescheduleCampaign(campaign.id, {
        launch_date: values.launch_date?.format('YYYY-MM-DDTHH:mm:ss'),
        send_by: values.send_by?.format('YYYY-MM-DDTHH:mm:ss'),
        send_window_start: values.send_window_start?.format('HH:mm:ss'),
        send_window_end: values.send_window_end?.format('HH:mm:ss'),
      })
      message.success('已调整发送时间，尚未发送的邮件将按新节奏重新排期')
      onSaved()
    } catch (e) {
      message.error(e.response?.data?.detail || '调整失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="调整发送时间" open onCancel={onClose} onOk={onOk} confirmLoading={saving} width={500} okText="确认调整">
      <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
        仅影响尚未发送的邮件，已发送或正在发送中的邮件不受影响。
      </Typography.Paragraph>
      <Form form={form} layout="vertical">
        <Form.Item name="launch_date" label="开始发送时间">
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="send_by" label="发送截止时间">
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item label="每日发送窗口" style={{ marginBottom: 0 }}>
          <Row gutter={8} align="middle">
            <Col span={11}>
              <Form.Item name="send_window_start">
                <TimePicker format="HH:mm" placeholder="09:00" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={2} style={{ textAlign: 'center', marginBottom: 24, color: '#8c8c8c' }}>~</Col>
            <Col span={11}>
              <Form.Item name="send_window_end">
                <TimePicker format="HH:mm" placeholder="18:00" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Form.Item>
      </Form>
    </Modal>
  )
}

/**
 * 演习活动详情页
 * 展示活动配置、实时转化指标、目标投递结果、凭据提交记录及事件流水。
 */
export default function CampaignDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [campaign, setCampaign] = useState(null)
  const [stats, setStats] = useState({})
  const [results, setResults] = useState([])
  const [timeline, setTimeline] = useState([])
  const [phishBase, setPhishBase] = useState('')
  const [viewEvent, setViewEvent] = useState(null)
  const [rescheduling, setRescheduling] = useState(false)
  const [loading, setLoading] = useState(true)
  const [emailSearch, setEmailSearch] = useState('')

  const reload = async () => {
    setLoading(true)
    try {
      const [c, s, r, t] = await Promise.all([
        getCampaign(id),
        getCampaignStats(id),
        getCampaignResults(id),
        getCampaignTimeline(id),
      ])
      setCampaign(c.data)
      setStats(s.data || {})
      setResults(r.data || [])
      setTimeline(t.data || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    reload()
    getPhishSettings()
      .then(r => setPhishBase((r.data.phish_base_url || '').replace(/\/$/, '')))
      .catch(() => {})
  }, [id])

  const filteredResults = useMemo(() => {
    if (!emailSearch.trim()) return results
    const q = emailSearch.toLowerCase()
    return results.filter(r => r.target_email?.toLowerCase().includes(q) || r.ip?.includes(q))
  }, [results, emailSearch])

  const onPause = async () => {
    try { await pauseCampaign(id); message.success('已暂停'); reload() }
    catch { message.error('操作失败') }
  }

  const onResume = async () => {
    try { await resumeCampaign(id); message.success('已恢复'); reload() }
    catch { message.error('操作失败') }
  }

  const onComplete = async () => {
    try { await completeCampaign(id); message.success('已标记完成'); reload() }
    catch { message.error('操作失败') }
  }

  const onSendNow = async () => {
    try { await sendNowCampaign(id); message.success('立即发送已触发'); reload() }
    catch (e) { message.error(e.response?.data?.detail || '操作失败') }
  }

  const onExport = async () => {
    try {
      const resp = await exportCampaignResults(id)
      const url = URL.createObjectURL(new Blob([resp.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `campaign_${id}_results.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch { message.error('导出失败') }
  }

  const onToggleWhitelist = async r => {
    if (!campaign?.target_group_id) return
    try {
      await setTargetWhitelisted(campaign.target_group_id, r.target_id, !r.target_whitelisted)
      message.success(r.target_whitelisted ? '已取消白名单' : '已加入白名单，后续活动将跳过此目标')
      reload()
    } catch {
      message.error('操作失败')
    }
  }

  const resultColumns = [
    { title: '邮箱', dataIndex: 'target_email', width: 210, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 112,
      sorter: (a, b) => a.status.localeCompare(b.status),
      filters: Object.entries(RESULT_STATUS_MAP).map(([value, cfg]) => ({ text: cfg.label, value })),
      onFilter: (value, record) => record.status === value,
      render: s => <ResultStatusTag status={s} />,
    },
    {
      title: '预计发送时间',
      dataIndex: 'scheduled_at',
      width: 168,
      sorter: (a, b) => (a.scheduled_at || '').localeCompare(b.scheduled_at || ''),
      render: v => fmtDate(v),
    },
    { title: 'IP', dataIndex: 'ip', width: 130, render: v => v || '-' },
    {
      title: '最后更新',
      dataIndex: 'modified_at',
      width: 168,
      sorter: (a, b) => (a.modified_at || '').localeCompare(b.modified_at || ''),
      render: v => fmtDate(v),
    },
    {
      title: '错误信息',
      dataIndex: 'send_error',
      ellipsis: true,
      render: (v, r) =>
        v ? (
          <Text type="danger" style={{ fontSize: 12 }}>
            {r.retry_count > 0 ? `[重试${r.retry_count}次] ` : ''}{v}
          </Text>
        ) : '-',
    },
    {
      title: '白名单',
      dataIndex: 'target_whitelisted',
      width: 114,
      sorter: (a, b) => Number(b.target_whitelisted) - Number(a.target_whitelisted),
      filters: [{ text: '已加白', value: true }, { text: '正常', value: false }],
      onFilter: (value, record) => record.target_whitelisted === value,
      render: v =>
        v ? <Tag color="orange" icon={<StopOutlined />}>已加白</Tag> : <Tag color="default">正常</Tag>,
    },
    {
      title: '钓鱼链接',
      width: 130,
      render: (_, r) =>
        phishBase ? (
          <Text copyable={{ text: `${phishBase}/${id}/${r.rid}` }} style={{ fontSize: 12, fontFamily: 'monospace' }}>
            {`.../${r.rid}`}
          </Text>
        ) : '-',
    },
    {
      title: '操作',
      width: 112,
      render: (_, r) => (
        <Button
          size="small"
          type={r.target_whitelisted ? 'default' : 'dashed'}
          icon={r.target_whitelisted ? <CheckCircleOutlined /> : <StopOutlined />}
          onClick={() => onToggleWhitelist(r)}
        >
          {r.target_whitelisted ? '取消加白' : '加白'}
        </Button>
      ),
    },
  ]

  const submittedEvents = timeline.filter(e => e.type === 'Submitted Data')

  const submittedColumns = [
    { title: '提交时间', dataIndex: 'time', width: 170, render: v => fmtDate(v) },
    { title: '目标邮箱', dataIndex: 'target_email', render: v => v || '-' },
    { title: '来源 IP', dataIndex: 'ip', width: 140, render: v => v || '-' },
    {
      title: '提交字段',
      render: (_, e) => {
        const d = parseDetails(e.details)
        const submitted = d.submitted || d.fields_submitted
        if (!submitted) return <Text type="secondary">无</Text>
        const keys = Array.isArray(submitted) ? submitted : Object.keys(submitted)
        return (
          <Space size={4} wrap>
            {keys.map(k => <Tag key={k}>{k}</Tag>)}
          </Space>
        )
      },
    },
    {
      title: '操作',
      width: 90,
      render: (_, e) => {
        const d = parseDetails(e.details)
        if (!d.submitted || Object.keys(d.submitted).length === 0) return '-'
        return (
          <Button size="small" icon={<EyeOutlined />} onClick={() => setViewEvent(e)}>
            查看
          </Button>
        )
      },
    },
  ]

  const status = campaign?.status
  const actionButtons = (
    <>
      <Button icon={<ReloadOutlined />} onClick={reload} loading={loading}>刷新</Button>
      {(status === 'scheduled' || status === 'running' || status === 'paused') && (
        <Button icon={<ClockCircleOutlined />} onClick={() => setRescheduling(true)}>调整时间</Button>
      )}
      {status === 'running' && (
        <Button icon={<PauseCircleOutlined />} onClick={onPause}>暂停</Button>
      )}
      {status === 'paused' && (
        <Button icon={<PlayCircleOutlined />} type="primary" onClick={onResume}>恢复</Button>
      )}
      {(status === 'running' || status === 'paused') && (
        <Popconfirm title="确定标记此活动为已完成？" onConfirm={onComplete}>
          <Button icon={<CheckCircleOutlined />}>标记完成</Button>
        </Popconfirm>
      )}
      {status !== 'completed' && (
        <Popconfirm title="确定立即发送？将忽略原定时间" onConfirm={onSendNow}>
          <Button type="primary" danger icon={<ThunderboltOutlined />}>立即发送</Button>
        </Popconfirm>
      )}
      <Button icon={<DownloadOutlined />} onClick={onExport}>导出 CSV</Button>
      <Button type="primary" ghost icon={<BarChartOutlined />} onClick={() => navigate(`/reports/campaign/${id}`)}>
        查看报告
      </Button>
    </>
  )

  const tabItems = [
    {
      key: 'results',
      label: `目标结果 (${results.length})`,
      children: (
        <div>
          <div className="sp-toolbar">
            <Input.Search
              placeholder="搜索目标邮箱或 IP"
              allowClear
              style={{ width: 260 }}
              value={emailSearch}
              onChange={e => setEmailSearch(e.target.value)}
            />
          </div>
          <Table
            rowKey="id"
            loading={loading}
            dataSource={filteredResults}
            columns={resultColumns}
            size="small"
            scroll={{ x: 1220 }}
            pagination={{ pageSize: 20, showTotal: t => `共 ${t} 条` }}
          />
        </div>
      ),
    },
    {
      key: 'submitted',
      label: (
        <Space size={6}>
          <span>提交数据</span>
          {submittedEvents.length > 0 && <Tag color="red" style={{ marginInlineEnd: 0 }}>{submittedEvents.length}</Tag>}
        </Space>
      ),
      children:
        submittedEvents.length === 0 ? (
          <Empty description="暂无表单提交记录" style={{ padding: '32px 0' }} />
        ) : (
          <Table
            rowKey="id"
            dataSource={submittedEvents}
            columns={submittedColumns}
            size="small"
            pagination={{ pageSize: 20 }}
            expandable={{
              expandedRowRender: e => {
                const submitted = parseDetails(e.details).submitted || {}
                return (
                  <Descriptions size="small" column={2} bordered style={{ margin: '4px 16px' }}>
                    {Object.entries(submitted).map(([k, v]) => (
                      <Descriptions.Item key={k} label={<Text code>{k}</Text>}>
                        <span style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{String(v)}</span>
                      </Descriptions.Item>
                    ))}
                  </Descriptions>
                )
              },
              rowExpandable: e => {
                const s = parseDetails(e.details).submitted
                return Boolean(s && Object.keys(s).length > 0)
              },
            }}
          />
        ),
    },
    {
      key: 'timeline',
      label: `事件流水 (${timeline.length})`,
      children:
        timeline.length === 0 ? (
          <Empty description="暂无事件流水" style={{ padding: '32px 0' }} />
        ) : (
          <div style={{ maxHeight: 520, overflowY: 'auto', padding: '12px 8px' }}>
            <Timeline
              items={timeline.slice(0, 200).map(e => {
                const submitted = parseDetails(e.details).submitted
                const color = RESULT_STATUS_MAP[e.type]?.color || 'blue'
                return {
                  color: color === 'default' ? 'gray' : color,
                  children: (
                    <Space wrap size={8} align="center">
                      <ResultStatusTag status={e.type} />
                      {e.target_email && <Text strong style={{ fontSize: 13 }}>{e.target_email}</Text>}
                      <Text type="secondary" className="sp-tabular" style={{ fontSize: 12 }}>
                        {fmtDate(e.time)}
                      </Text>
                      {e.ip && <Tag style={{ fontSize: 12 }}>IP: {e.ip}</Tag>}
                      {submitted && Object.keys(submitted).length > 0 && (
                        <Button
                          size="small"
                          type="link"
                          icon={<EyeOutlined />}
                          style={{ padding: 0 }}
                          onClick={() => setViewEvent(e)}
                        >
                          查看提交内容
                        </Button>
                      )}
                    </Space>
                  ),
                }
              })}
            />
          </div>
        ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={campaign?.name || `活动 #${id}`}
        tag={status ? <CampaignStatusTag status={status} /> : null}
        onBack={() => navigate('/campaigns')}
        extra={actionButtons}
      />

      {(phishBase || campaign) && (
        <Card className="sp-card" size="small" style={{ marginBottom: 16 }}>
          <Descriptions size="small" column={{ xs: 1, lg: 3 }}>
            {phishBase && (
              <Descriptions.Item label="钓鱼链接格式">
                <Text code copyable={{ text: `${phishBase}/${id}/<rid>` }} style={{ whiteSpace: 'nowrap' }}>
                  {phishBase}/{id}/{'<rid>'}
                </Text>
              </Descriptions.Item>
            )}
            {campaign && (
              <>
                <Descriptions.Item label="开始发送时间">{fmtDate(campaign.launch_date)}</Descriptions.Item>
                <Descriptions.Item label="发送截止时间">{fmtDate(campaign.send_by)}</Descriptions.Item>
              </>
            )}
          </Descriptions>
        </Card>
      )}

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard title="总目标" value={stats.total || 0} icon={<TeamOutlined />} tone="neutral" />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="已发送"
            value={stats.sent || 0}
            subText={`占比 ${fmtRate(stats.sent || 0, stats.total || 0)}`}
            icon={<SendOutlined />}
            tone="blue"
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="已开信"
            value={stats.opened || 0}
            subText={`开信率 ${fmtRate(stats.opened || 0, stats.sent || 0)}`}
            icon={<MailOutlined />}
            tone="cyan"
            valueColor="#1677ff"
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="已点击"
            value={stats.clicked || 0}
            subText={`点击率 ${fmtRate(stats.clicked || 0, stats.sent || 0)}`}
            icon={<LinkOutlined />}
            tone="orange"
            valueColor="#fa8c16"
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="已提交"
            value={stats.submitted || 0}
            subText={`提交率 ${fmtRate(stats.submitted || 0, stats.sent || 0)}`}
            icon={<WarningOutlined />}
            tone="red"
            valueColor="#ff4d4f"
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="已举报"
            value={stats.reported || 0}
            subText={`举报率 ${fmtRate(stats.reported || 0, stats.sent || 0)}`}
            icon={<SafetyCertificateOutlined />}
            tone="green"
            valueColor="#52c41a"
          />
        </Col>
      </Row>

      <Card className="sp-card">
        <Tabs items={tabItems} />
      </Card>

      {viewEvent && <SubmittedDataModal event={viewEvent} onClose={() => setViewEvent(null)} />}
      {rescheduling && campaign && (
        <RescheduleModal
          campaign={campaign}
          onClose={() => setRescheduling(false)}
          onSaved={() => {
            setRescheduling(false)
            reload()
          }}
        />
      )}
    </div>
  )
}
