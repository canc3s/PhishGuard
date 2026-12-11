import React, { useEffect, useState } from 'react'
import {
  Table, Button, Space, Popconfirm, message, Modal, Form, Input,
  Select, Tag, Typography, Tabs, Badge, TimePicker, InputNumber, Tooltip, Card, Row, Col,
} from 'antd'
import {
  PlusOutlined, EditOutlined, PlayCircleOutlined, ReloadOutlined,
  LoadingOutlined, DeleteOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getRoutinePhishingSchedules, createRoutinePhishingSchedule, updateRoutinePhishingSchedule,
  toggleRoutinePhishingSchedule, deleteRoutinePhishingSchedule,
  runRoutinePhishingNow, getRoutinePhishingAllRunLogs,
  getGroups, getSendingProfiles,
} from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Text } = Typography

const WEEKDAY_OPTIONS = [
  { label: '周一', value: '1' },
  { label: '周二', value: '2' },
  { label: '周三', value: '3' },
  { label: '周四', value: '4' },
  { label: '周五', value: '5' },
  { label: '周六', value: '6' },
  { label: '周日', value: '7' },
]

const STATUS_BADGE = {
  running: <Badge status="processing" text="执行中" />,
  success: <Badge status="success" text="成功" />,
  failed: <Badge status="error" text="失败" />,
}

function parseWeekdays(str) {
  return (str || '1,2,3,4,5').split(',').map(s => s.trim()).filter(Boolean)
}

function formatWeekdays(arr) {
  return (arr || []).join(',')
}

/**
 * 常态化周期演习管理页
 * 支持定时周期演习任务配置、手动立即触发与执行日志追踪。
 */
export default function RoutinePhishing() {
  const { tr } = useI18n()
  const [schedules, setSchedules] = useState([])
  const [groups, setGroups] = useState([])
  const [profiles, setProfiles] = useState([])
  const [allLogs, setAllLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [scheduleModal, setScheduleModal] = useState(false)
  const [editSchedule, setEditSchedule] = useState(null)
  const [form] = Form.useForm()
  const [selectedSid, setSelectedSid] = useState(null)
  const [filteredLogs, setFilteredLogs] = useState([])
  const [loadingRunNow, setLoadingRunNow] = useState(null)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [s, l] = await Promise.all([
        getRoutinePhishingSchedules(),
        getRoutinePhishingAllRunLogs(),
      ])
      setSchedules(s.data || [])
      setAllLogs(l.data || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    getGroups().then(r => setGroups(r.data || []))
    getSendingProfiles().then(r => setProfiles(r.data || []))
  }, [])

  useEffect(() => {
    if (selectedSid) {
      setFilteredLogs(allLogs.filter(l => l.schedule_id === selectedSid))
    } else {
      setFilteredLogs(allLogs)
    }
  }, [selectedSid, allLogs])

  const openCreate = () => {
    setEditSchedule(null)
    form.resetFields()
    form.setFieldsValue({ send_weekdays: ['1', '2', '3', '4', '5'], campaign_duration_days: 3 })
    setScheduleModal(true)
  }

  const openEdit = s => {
    setEditSchedule(s)
    form.setFieldsValue({
      name: s.name,
      scenario_hint: s.scenario_hint,
      sending_profile_id: s.sending_profile_id,
      target_group_id: s.target_group_id,
      cron_expr: s.cron_expr,
      send_window_start: s.send_window_start ? dayjs(s.send_window_start, 'HH:mm:ss') : null,
      send_window_end: s.send_window_end ? dayjs(s.send_window_end, 'HH:mm:ss') : null,
      send_weekdays: parseWeekdays(s.send_weekdays),
      campaign_duration_days: s.campaign_duration_days,
    })
    setScheduleModal(true)
  }

  const onSave = async () => {
    const values = await form.validateFields()
    const payload = {
      ...values,
      send_weekdays: formatWeekdays(values.send_weekdays),
      send_window_start: values.send_window_start ? values.send_window_start.format('HH:mm:ss') : null,
      send_window_end: values.send_window_end ? values.send_window_end.format('HH:mm:ss') : null,
    }
    setSaving(true)
    try {
      if (editSchedule) {
        await updateRoutinePhishingSchedule(editSchedule.id, payload)
        message.success('已更新')
      } else {
        await createRoutinePhishingSchedule(payload)
        message.success('已创建')
      }
      setScheduleModal(false)
      loadAll()
    } finally {
      setSaving(false)
    }
  }

  const onToggle = async s => {
    await toggleRoutinePhishingSchedule(s.id)
    message.success(s.enabled ? '已禁用' : '已启用')
    loadAll()
  }

  const onRunNow = async s => {
    setLoadingRunNow(s.id)
    try {
      await runRoutinePhishingNow(s.id)
      message.success('已触发执行，请稍后刷新查看执行历史')
      setTimeout(loadAll, 3000)
    } catch {
      message.error('触发失败')
    } finally {
      setLoadingRunNow(null)
    }
  }

  const scheduleColumns = [
    {
      title: '任务名称',
      dataIndex: 'name',
      render: (v, r) => (
        <Space>
          <span style={{ fontWeight: 500 }}>{v}</span>
          <Tag color={r.enabled ? 'success' : 'default'}>{r.enabled ? '已启用' : '已禁用'}</Tag>
        </Space>
      ),
    },
    { title: 'Cron 表达式', dataIndex: 'cron_expr', render: v => <Text code>{v}</Text> },
    {
      title: '发件配置',
      dataIndex: 'sending_profile_id',
      render: v => profiles.find(p => p.id === v)?.name || v,
    },
    {
      title: '目标群组',
      dataIndex: 'target_group_id',
      render: v => groups.find(g => g.id === v)?.name || v,
    },
    { title: '投递周期', dataIndex: 'campaign_duration_days', width: 96, render: v => `${v} 天` },
    { title: '上次执行', dataIndex: 'last_run', width: 170, render: v => fmtDate(v) },
    {
      title: '操作',
      width: 280,
      render: (_, r) => (
        <Space size={6}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Tooltip title="立即触发一次，不受 Cron 排期限制">
            <Button
              size="small"
              icon={loadingRunNow === r.id ? <LoadingOutlined /> : <PlayCircleOutlined />}
              onClick={() => onRunNow(r)}
              disabled={loadingRunNow === r.id}
            >
              立即执行
            </Button>
          </Tooltip>
          <Button size="small" onClick={() => onToggle(r)}>
            {r.enabled ? '禁用' : '启用'}
          </Button>
          <Popconfirm
            title="确定删除此常态任务？"
            onConfirm={async () => {
              await deleteRoutinePhishingSchedule(r.id)
              message.success('已删除')
              loadAll()
            }}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const logColumns = [
    { title: '执行时间', dataIndex: 'started_at', width: 170, render: v => fmtDate(v) },
    {
      title: '任务名称',
      dataIndex: 'schedule_id',
      render: v => schedules.find(s => s.id === v)?.name || `#${v}`,
    },
    { title: '状态', dataIndex: 'status', width: 100, render: v => STATUS_BADGE[v] || v },
    {
      title: '耗时',
      width: 80,
      render: (_, r) => {
        if (!r.finished_at) return '-'
        const sec = Math.round((new Date(r.finished_at) - new Date(r.started_at)) / 1000)
        return `${sec}s`
      },
    },
    {
      title: '关联活动',
      dataIndex: 'campaign_id',
      width: 100,
      render: v => (v ? <Typography.Link href={`/campaigns/${v}`} target="_blank">#{v}</Typography.Link> : '-'),
    },
    {
      title: '错误信息',
      dataIndex: 'error',
      render: v => (v ? <Text type="danger" style={{ fontSize: 12 }}>{v}</Text> : '-'),
    },
  ]

  const tabItems = [
    {
      key: 'schedules',
      label: `常态任务 (${schedules.length})`,
      children: (
        <Table
          rowKey="id"
          loading={loading}
          dataSource={schedules}
          columns={scheduleColumns}
          scroll={{ x: 960 }}
          pagination={{ pageSize: 15, showTotal: t => `共 ${t} 条` }}
        />
      ),
    },
    {
      key: 'logs',
      label: `执行历史 (${allLogs.length})`,
      children: (
        <div>
          <div className="sp-toolbar">
            <div className="sp-toolbar-left">
              <Text type="secondary" style={{ fontSize: 13 }}>按任务筛选：</Text>
              <Select
                allowClear
                placeholder="全部任务"
                style={{ width: 240 }}
                options={schedules.map(s => ({ value: s.id, label: s.name }))}
                onChange={v => setSelectedSid(v ?? null)}
              />
            </div>
          </div>
          <Table
            rowKey="id"
            loading={loading}
            dataSource={filteredLogs}
            columns={logColumns}
            scroll={{ x: 820 }}
            expandable={{
              expandedRowRender: r =>
                r.prompt_used ? (
                  <div style={{ padding: '6px 12px' }}>
                    <Text strong style={{ fontSize: 13 }}>AI 使用的 Prompt：</Text>
                    <div
                      style={{
                        marginTop: 6,
                        padding: '10px 14px',
                        background: '#fafafa',
                        border: '1px solid #f0f2f5',
                        borderRadius: 8,
                        fontSize: 13,
                        color: '#434343',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {r.prompt_used}
                    </div>
                  </div>
                ) : null,
              rowExpandable: r => Boolean(r.prompt_used),
            }}
          />
        </div>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('常态化演习', 'Routine Simulation Drills')}
        subtitle={tr('按 Cron 周期自动构思演习主题并周期性发起全员安全意识测试', 'Automate recurring security awareness drills on a Cron schedule with AI-generated scenarios')}
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadAll} loading={loading}>{tr('刷新', 'Refresh')}</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{tr('新建常态任务', 'New Schedule')}</Button>
          </>
        }
      />

      <Card className="sp-card">
        <Tabs items={tabItems} />
      </Card>

      <Modal
        title={editSchedule ? '编辑常态任务' : '新建常态任务'}
        open={scheduleModal}
        onCancel={() => setScheduleModal(false)}
        onOk={onSave}
        confirmLoading={saving}
        width={620}
        okText="保存"
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="任务名称" rules={[{ required: true, message: '请输入任务名称' }]}>
            <Input placeholder="例如：每月员工安全意识定期测试" />
          </Form.Item>
          <Form.Item
            name="scenario_hint"
            label="场景提示（选填）"
            extra="留空则由 AI 自动构思演习主题；也可指定方向"
          >
            <Input.TextArea rows={3} placeholder="留空 = AI 自动构思" />
          </Form.Item>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="sending_profile_id" label="发件配置" rules={[{ required: true, message: '请选择发件配置' }]}>
                <Select options={profiles.map(p => ({ value: p.id, label: `${p.name} (${p.from_address})` }))} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="target_group_id" label="目标群组" rules={[{ required: true, message: '请选择目标群组' }]}>
                <Select options={groups.map(g => ({ value: g.id, label: `${g.name} (${g.target_count} 人)` }))} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="cron_expr"
                label="Cron 表达式"
                rules={[{ required: true, message: '请输入 Cron 表达式' }]}
                extra="分 时 日 月 周，如 0 9 1 * *（每月1日9点）"
              >
                <Input placeholder="0 9 1 * *" style={{ fontFamily: 'monospace' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="campaign_duration_days" label="投递周期（天）" extra="在多少天内把邮件分散投递完毕">
                <InputNumber min={1} max={30} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item label="发送时间窗口">
                <Space>
                  <Form.Item name="send_window_start" noStyle>
                    <TimePicker format="HH:mm" placeholder="09:00" />
                  </Form.Item>
                  <span style={{ color: '#8c8c8c' }}>~</span>
                  <Form.Item name="send_window_end" noStyle>
                    <TimePicker format="HH:mm" placeholder="18:00" />
                  </Form.Item>
                </Space>
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="send_weekdays" label="发送星期">
                <Select mode="multiple" options={WEEKDAY_OPTIONS} maxTagCount="responsive" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  )
}
