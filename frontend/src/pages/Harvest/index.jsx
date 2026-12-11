import React, { useEffect, useMemo, useState } from 'react'
import {
  Table, Button, Space, Popconfirm, message, Modal, Form, Input, Select,
  Tag, Typography, Tabs, Card, Row, Col, Empty,
} from 'antd'
import {
  PlusOutlined, PlayCircleOutlined, ImportOutlined, KeyOutlined,
  SaveOutlined, LinkOutlined, EditOutlined, DeleteOutlined, ReloadOutlined,
} from '@ant-design/icons'
import {
  getHarvestJobs, createHarvestJob, updateHarvestJob, importHarvestJob, deleteHarvestJob,
  getHarvestSchedules, createHarvestSchedule, updateHarvestSchedule, toggleHarvestSchedule,
  deleteHarvestSchedule, runHarvestScheduleNow,
  getHarvestApiKeys, updateHarvestApiKey, getAvailableSources,
  getGroups,
} from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { HarvestStatusBadge } from '../../components/common/StatusBadge'
import { useI18n } from '../../i18n'

const { Text } = Typography

const SOURCE_URLS = {
  bevigil: 'https://bevigil.com/register',
  bitbucket: 'https://bitbucket.org/account/settings/app-passwords/',
  brave: 'https://api.search.brave.com/register',
  censys: 'https://search.censys.io/account/api',
  dehashed: 'https://dehashed.com',
  dnsdumpster: 'https://dnsdumpster.com',
  github: 'https://github.com/settings/tokens',
  haveibeenpwned: 'https://haveibeenpwned.com/API/Key',
  hunter: 'https://hunter.io',
  hunterhow: 'https://hunter.how',
  intelx: 'https://intelx.io/account?tab=developer',
  leakix: 'https://leakix.net',
  leaklookup: 'https://leak-lookup.com',
  mojeek: 'https://www.mojeek.com/services/search/web-search-api/',
  rocketreach: 'https://rocketreach.co',
  tomba: 'https://tomba.io',
  venacus: 'https://venacus.com',
  whoisxml: 'https://www.whoisxmlapi.com',
  windvane: 'https://windvane.lichoin.com',
  zoomeye: 'https://www.zoomeye.org',
}

/**
 * 邮箱采集管理页
 * 支持一次性与定时域名邮箱采集、一键导入目标群组，以及多数据源 API 密钥维护。
 */
export default function Harvest() {
  const { tr } = useI18n()
  const [jobs, setJobs] = useState([])
  const [schedules, setSchedules] = useState([])
  const [groups, setGroups] = useState([])
  const [availableSources, setAvailableSources] = useState([])
  const [apiKeyEdits, setApiKeyEdits] = useState({})
  const [keySearch, setKeySearch] = useState('')
  const [savingKey, setSavingKey] = useState(null)
  const [loading, setLoading] = useState(true)
  const [jobModal, setJobModal] = useState(false)
  const [editJob, setEditJob] = useState(null)
  const [scheduleModal, setScheduleModal] = useState(false)
  const [editSchedule, setEditSchedule] = useState(null)
  const [importModal, setImportModal] = useState({ open: false, jobId: null, emails: 0 })
  const [activeTab, setActiveTab] = useState('jobs')
  const [jobForm] = Form.useForm()
  const [scheduleForm] = Form.useForm()
  const [importForm] = Form.useForm()

  const loadJobs = () => getHarvestJobs().then(r => setJobs(r.data || []))
  const loadSchedules = () => getHarvestSchedules().then(r => setSchedules(r.data || []))
  const loadApiKeys = () =>
    getHarvestApiKeys().then(r => {
      setApiKeyEdits(
        Object.fromEntries(Object.entries(r.data || {}).map(([src, fields]) => [src, { ...fields }]))
      )
    })
  const loadAvailableSources = () => getAvailableSources().then(s => setAvailableSources(s.data?.sources || []))

  const loadAll = async () => {
    setLoading(true)
    try {
      await Promise.all([loadJobs(), loadSchedules(), loadApiKeys(), loadAvailableSources()])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    getGroups().then(r => setGroups(r.data || []))
  }, [])

  const filteredApiKeys = useMemo(() => {
    const entries = Object.entries(apiKeyEdits)
    if (!keySearch.trim()) return entries
    const q = keySearch.toLowerCase()
    return entries.filter(([src]) => src.toLowerCase().includes(q))
  }, [apiKeyEdits, keySearch])

  const onCreateJob = async () => {
    const values = await jobForm.validateFields()
    values.domain = values.domain.replace(/[\n\r]+/g, ',')
    values.sources = (values.sources || []).join(',')
    if (editJob) {
      await updateHarvestJob(editJob.id, values)
      message.success('已更新并重新提交采集')
    } else {
      await createHarvestJob(values)
      message.success('采集任务已提交')
    }
    setJobModal(false)
    setEditJob(null)
    loadJobs()
  }

  const openEditJob = job => {
    setEditJob(job)
    jobForm.setFieldsValue({
      domain: job.domain,
      sources: job.sources ? job.sources.split(',') : [],
    })
    setJobModal(true)
  }

  const onImport = async () => {
    const { group_id } = await importForm.validateFields()
    const { data } = await importHarvestJob(importModal.jobId, group_id, true)
    message.success(`导入 ${data.inserted} 个，去重 ${data.exact_dupes + data.cross_domain_dupes} 个`)
    setImportModal({ open: false, jobId: null, emails: 0 })
  }

  const onCreateSchedule = async () => {
    const values = await scheduleForm.validateFields()
    values.domain = values.domain.replace(/[\n\r]+/g, ',')
    values.sources = (values.sources || []).join(',')
    if (editSchedule) {
      await updateHarvestSchedule(editSchedule.id, values)
      message.success('定时采集已更新')
    } else {
      await createHarvestSchedule(values)
      message.success('定时采集已创建')
    }
    setScheduleModal(false)
    setEditSchedule(null)
    loadSchedules()
  }

  const openEditSchedule = s => {
    setEditSchedule(s)
    scheduleForm.setFieldsValue({
      domain: s.domain,
      sources: s.sources ? s.sources.split(',') : [],
      cron_expr: s.cron_expr,
      target_group_id: s.target_group_id ?? undefined,
    })
    setScheduleModal(true)
  }

  const onSaveApiKey = async source => {
    setSavingKey(source)
    try {
      await updateHarvestApiKey(source, apiKeyEdits[source])
      message.success(`${source} 密钥已保存`)
      loadAvailableSources()
    } catch {
      message.error('保存失败')
    } finally {
      setSavingKey(null)
    }
  }

  const jobColumns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '目标域名', dataIndex: 'domain', render: v => <span style={{ fontWeight: 500 }}>{v}</span> },
    {
      title: '数据源',
      dataIndex: 'sources',
      render: v => (
        <Space size={4} wrap>
          {(v || '').split(',').filter(Boolean).map(s => <Tag key={s}>{s}</Tag>)}
        </Space>
      ),
    },
    { title: '状态', dataIndex: 'status', width: 110, render: s => <HarvestStatusBadge status={s} /> },
    { title: '发现邮箱', dataIndex: 'emails_found', width: 100, render: v => <Tag color="blue">{v}</Tag> },
    { title: '创建时间', dataIndex: 'created_at', width: 170, render: v => fmtDate(v) },
    {
      title: '操作',
      width: 260,
      render: (_, r) => (
        <Space size={6} wrap>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEditJob(r)}>编辑</Button>
          {r.status === 'done' && r.emails_found > 0 && (
            <Button
              size="small"
              type="primary"
              ghost
              icon={<ImportOutlined />}
              onClick={() => {
                importForm.resetFields()
                setImportModal({ open: true, jobId: r.id, emails: r.emails_found })
              }}
            >
              导入 ({r.emails_found})
            </Button>
          )}
          <Popconfirm title="确定删除此采集任务？" onConfirm={async () => { await deleteHarvestJob(r.id); loadJobs() }}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const scheduleColumns = [
    { title: '目标域名', dataIndex: 'domain', render: v => <span style={{ fontWeight: 500 }}>{v}</span> },
    { title: 'Cron 表达式', dataIndex: 'cron_expr', render: v => <Text code>{v}</Text> },
    {
      title: '状态',
      dataIndex: 'enabled',
      width: 96,
      render: v => <Tag color={v ? 'success' : 'default'}>{v ? '已启用' : '已禁用'}</Tag>,
    },
    { title: '最后执行', dataIndex: 'last_run', width: 170, render: v => fmtDate(v) },
    {
      title: '操作',
      width: 290,
      render: (_, r) => (
        <Space size={6}>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEditSchedule(r)}>编辑</Button>
          <Button size="small" onClick={async () => { await toggleHarvestSchedule(r.id); loadSchedules() }}>
            {r.enabled ? '禁用' : '启用'}
          </Button>
          <Button
            size="small"
            icon={<PlayCircleOutlined />}
            onClick={async () => {
              try {
                await runHarvestScheduleNow(r.id)
                message.success(`已触发 ${r.domain} 采集任务`)
                loadJobs()
                setActiveTab('jobs')
              } catch {
                message.error('触发失败')
              }
            }}
          >
            立即触发
          </Button>
          <Popconfirm title="确定删除此定时任务？" onConfirm={async () => { await deleteHarvestSchedule(r.id); loadSchedules() }}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const tabItems = [
    {
      key: 'jobs',
      label: `采集任务 (${jobs.length})`,
      children: (
        <div>
          <div className="sp-toolbar">
            <div />
            <Space>
              <Button icon={<ReloadOutlined />} onClick={loadJobs}>刷新</Button>
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={() => {
                  setEditJob(null)
                  jobForm.resetFields()
                  setJobModal(true)
                }}
              >
                立即采集
              </Button>
            </Space>
          </div>
          <Table rowKey="id" loading={loading} dataSource={jobs} columns={jobColumns} scroll={{ x: 900 }} />
        </div>
      ),
    },
    {
      key: 'schedules',
      label: `定时采集 (${schedules.length})`,
      children: (
        <div>
          <div className="sp-toolbar">
            <div />
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditSchedule(null)
                scheduleForm.resetFields()
                setScheduleModal(true)
              }}
            >
              新建定时采集
            </Button>
          </div>
          <Table rowKey="id" loading={loading} dataSource={schedules} columns={scheduleColumns} scroll={{ x: 820 }} />
        </div>
      ),
    },
    {
      key: 'apikeys',
      label: <Space size={6}><KeyOutlined />API 密钥</Space>,
      children: (
        <div>
          <div className="sp-toolbar">
            <Input.Search
              placeholder="筛选数据源名称"
              allowClear
              style={{ width: 240 }}
              value={keySearch}
              onChange={e => setKeySearch(e.target.value)}
            />
            <Button icon={<ReloadOutlined />} onClick={loadApiKeys}>刷新</Button>
          </div>
          {filteredApiKeys.length === 0 ? (
            <Empty description="暂无 API 密钥配置，请检查 harvester-config/api-keys.yaml 是否已挂载" />
          ) : (
            <Row gutter={[14, 14]}>
              {filteredApiKeys.map(([source, fields]) => (
                <Col xs={24} md={12} key={source}>
                  <Card
                    size="small"
                    className="sp-card"
                    title={
                      <Space>
                        <Text code style={{ fontWeight: 600 }}>{source}</Text>
                        {SOURCE_URLS[source] && (
                          <Typography.Link href={SOURCE_URLS[source]} target="_blank" style={{ fontSize: 12 }}>
                            <LinkOutlined /> 官网
                          </Typography.Link>
                        )}
                      </Space>
                    }
                    extra={
                      <Button
                        type="primary"
                        size="small"
                        icon={<SaveOutlined />}
                        loading={savingKey === source}
                        onClick={() => onSaveApiKey(source)}
                      >
                        保存
                      </Button>
                    }
                  >
                    <Space direction="vertical" style={{ width: '100%' }} size={8}>
                      {Object.keys(fields).map(field => (
                        <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Text type="secondary" style={{ minWidth: 68, fontSize: 12 }}>{field}</Text>
                          <Input.Password
                            size="small"
                            value={fields[field] ?? ''}
                            placeholder={`输入 ${source} ${field}`}
                            onChange={e =>
                              setApiKeyEdits(prev => ({
                                ...prev,
                                [source]: { ...prev[source], [field]: e.target.value || null },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </Space>
                  </Card>
                </Col>
              ))}
            </Row>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('邮箱采集', 'Email Harvesting')}
        subtitle={tr('基于公开情报源自动发现目标域名关联邮箱，支持定时采集与一键入库目标群组', 'Discover domain email addresses via OSINT sources with scheduled jobs and one-click group import')}
      />

      <Card className="sp-card">
        <Tabs items={tabItems} activeKey={activeTab} onChange={setActiveTab} />
      </Card>

      <Modal
        title={editJob ? '编辑采集任务' : '立即采集'}
        open={jobModal}
        onCancel={() => { setJobModal(false); setEditJob(null) }}
        onOk={onCreateJob}
        okText="提交"
      >
        <Form form={jobForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="domain" label="目标域名" rules={[{ required: true, message: '请输入目标域名' }]} extra="多个域名用逗号或换行分隔">
            <Input.TextArea rows={3} placeholder="example.com, subsidiary.com" spellCheck={false} />
          </Form.Item>
          <Form.Item name="sources" label="数据源" initialValue={['baidu', 'duckduckgo', 'yahoo']}>
            <Select mode="multiple" options={availableSources.map(s => ({ value: s, label: s }))} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="导入邮箱到目标群组"
        open={importModal.open}
        onCancel={() => setImportModal({ open: false, jobId: null, emails: 0 })}
        onOk={onImport}
        okText="导入"
      >
        <p style={{ marginTop: 8 }}>将导入 <strong>{importModal.emails}</strong> 个邮箱（系统将自动执行跨域去重）。</p>
        <Form form={importForm} layout="vertical">
          <Form.Item name="group_id" label="目标群组" rules={[{ required: true, message: '请选择目标群组' }]}>
            <Select options={groups.map(g => ({ value: g.id, label: `${g.name} (${g.target_count} 人)` }))} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={editSchedule ? '编辑定时采集' : '新建定时采集'}
        open={scheduleModal}
        onCancel={() => { setScheduleModal(false); setEditSchedule(null) }}
        onOk={onCreateSchedule}
        okText="保存"
      >
        <Form form={scheduleForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="domain" label="目标域名" rules={[{ required: true, message: '请输入目标域名' }]} extra="多个域名用逗号或换行分隔">
            <Input.TextArea rows={3} placeholder={'example.com\nsubsidiary.com'} spellCheck={false} />
          </Form.Item>
          <Form.Item name="sources" label="数据源" initialValue={['baidu', 'duckduckgo', 'yahoo']}>
            <Select mode="multiple" options={availableSources.map(s => ({ value: s, label: s }))} />
          </Form.Item>
          <Form.Item name="cron_expr" label="Cron 表达式" rules={[{ required: true, message: '请输入 Cron 表达式' }]} extra="如 0 3 * * 1 = 每周一凌晨3点">
            <Input placeholder="0 3 * * 1" style={{ fontFamily: 'monospace' }} />
          </Form.Item>
          <Form.Item name="target_group_id" label="自动导入到群组">
            <Select allowClear options={groups.map(g => ({ value: g.id, label: g.name }))} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
