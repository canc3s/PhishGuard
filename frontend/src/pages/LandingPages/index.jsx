import React, { useEffect, useMemo, useState } from 'react'
import { Table, Button, Space, Popconfirm, message, Modal, Form, Input, Switch, Typography, Radio, Alert, Card, Tag, Select, Row, Col } from 'antd'
import { PlusOutlined, ImportOutlined, GlobalOutlined, EyeOutlined, RobotOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons'
import { useSearchParams } from 'react-router-dom'
import { getLandingPages, createLandingPage, updateLandingPage, deleteLandingPage, importSite, generateAILandingPage, getPhishSettings } from '../../api/api'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

export default function LandingPages() {
  const { tr } = useI18n()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [modeFilter, setModeFilter] = useState(undefined)
  const [phishBaseUrl, setPhishBaseUrl] = useState('')
  const [open, setOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [htmlPreview, setHtmlPreview] = useState('')
  const [mode, setMode] = useState('static')
  const [importing, setImporting] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [form] = Form.useForm()
  const [importForm] = Form.useForm()
  const [aiForm] = Form.useForm()
  const [searchParams] = useSearchParams()

  const load = async () => {
    setLoading(true)
    try {
      const r = await getLandingPages()
      setData(r.data || [])
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
    getPhishSettings().then(r => setPhishBaseUrl((r.data.phish_base_url || '').replace(/\/$/, ''))).catch(() => {})
  }, [])

  const filteredData = useMemo(
    () =>
      data.filter(item => {
        if (modeFilter && item.mode !== modeFilter) return false
        if (searchText && !item.name?.toLowerCase().includes(searchText.toLowerCase())) return false
        return true
      }),
    [data, modeFilter, searchText]
  )

  useEffect(() => {
    const openId = searchParams.get('open')
    if (!openId || data.length === 0) return
    const item = data.find(p => String(p.id) === openId)
    if (item) openEdit(item)
  }, [data, searchParams.get('open')])

  const openEdit = item => {
    setEditItem(item)
    const m = item?.mode || 'static'
    setMode(m)
    form.setFieldsValue(item || { name: '', mode: 'static', html: '', proxy_url: '', capture_credentials: false, redirect_url: '' })
    setHtmlPreview(item?.html || '')
    setOpen(true)
  }

  const onModeChange = e => {
    setMode(e.target.value)
    form.setFieldValue('mode', e.target.value)
  }

  const onSave = async () => {
    const values = await form.validateFields()
    try {
      if (editItem) {
        await updateLandingPage(editItem.id, values)
      } else {
        await createLandingPage(values)
      }
      message.success('保存成功')
      setOpen(false)
      load()
    } catch {
      message.error('保存失败')
    }
  }

  const onImport = async ({ url }) => {
    setImporting(true)
    try {
      await importSite(url)
      message.success('导入成功')
      setImportOpen(false)
      importForm.resetFields()
      load()
    } catch {
      message.error('导入失败，请检查 URL')
    } finally {
      setImporting(false)
    }
  }

  const onImportSubmit = async () => {
    const values = await importForm.validateFields()
    await onImport({ url: values.url })
  }

  const onAIGenerate = async () => {
    const values = await aiForm.validateFields()
    setAiLoading(true)
    try {
      const { data: draft } = await generateAILandingPage(values)
      setAiOpen(false)
      aiForm.resetFields()
      setEditItem(null)
      setMode('static')
      form.setFieldsValue({
        name: draft.name,
        mode: 'static',
        html: draft.html,
        redirect_url: draft.redirect_url,
        proxy_url: '',
        capture_credentials: false,
      })
      setHtmlPreview(draft.html)
      setOpen(true)
      message.success('已生成草稿，请检查后保存')
    } catch (e) {
      message.error(`生成失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setAiLoading(false)
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '名称', dataIndex: 'name', render: v => <span style={{ fontWeight: 500 }}>{v}</span> },
    {
      title: '模式',
      dataIndex: 'mode',
      width: 120,
      render: v => v === 'proxy'
        ? <Tag color="blue" icon={<GlobalOutlined />}>透明代理</Tag>
        : <Tag>静态 HTML</Tag>,
    },
    {
      title: '记录表单提交',
      dataIndex: 'capture_credentials',
      width: 120,
      render: v => v ? <Tag color="green">已开启</Tag> : <Tag color="default">未开启</Tag>,
    },
    { title: '跳转 URL', dataIndex: 'redirect_url', ellipsis: true, render: v => v || '-' },
    {
      title: '操作',
      width: 220,
      render: (_, r) => (
        <Space size={6}>
          <Button size="small" icon={<EyeOutlined />}
            onClick={() => window.open(`${phishBaseUrl}/preview/${r.id}`, '_blank')}>预览</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Popconfirm title="确定删除此落地页？" onConfirm={async () => { await deleteLandingPage(r.id); message.success('已删除'); load() }}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('落地页管理', 'Landing Pages')}
        subtitle={tr('配置演习落地页的静态 HTML 或透明代理模式，并支持实时沙箱预览', 'Manage static HTML or transparent reverse-proxy landing pages with live sandbox preview')}
        extra={
          <>
            <Button icon={<RobotOutlined />} onClick={() => { aiForm.resetFields(); setAiOpen(true) }}>{tr('AI 生成', 'AI Generate')}</Button>
            <Button icon={<ImportOutlined />} onClick={() => { importForm.resetFields(); setImportOpen(true) }}>{tr('从 URL 导入', 'Import URL')}</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openEdit(null)}>{tr('新建落地页', 'New Page')}</Button>
          </>
        }
      />

      <Card className="sp-card">
        <div className="sp-toolbar">
          <div className="sp-toolbar-left">
            <Input.Search
              placeholder="搜索落地页名称"
              allowClear
              style={{ width: 240 }}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
            <Select
              allowClear
              placeholder="全部模式"
              style={{ width: 140 }}
              value={modeFilter}
              onChange={setModeFilter}
              options={[
                { value: 'static', label: '静态 HTML' },
                { value: 'proxy', label: '透明代理' },
              ]}
            />
          </div>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>
        </div>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={filteredData}
          columns={columns}
          scroll={{ x: 860 }}
          pagination={{ pageSize: 15, showTotal: t => `共 ${t} 条` }}
        />
      </Card>

      {/* Edit / Create Modal */}
      <Modal
        title={editItem ? '编辑落地页' : '新建落地页'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={onSave}
        width={mode === 'static' ? 1200 : 640}
      >
        <Form form={form} layout="vertical" initialValues={{ mode: 'static' }}>
          <Form.Item name="name" label="名称" rules={[{ required: true }]}><Input /></Form.Item>

          <Form.Item label="模式">
            <Radio.Group value={mode} onChange={onModeChange}>
              <Radio.Button value="static">静态 HTML</Radio.Button>
              <Radio.Button value="proxy"><GlobalOutlined /> 透明代理</Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="mode" hidden><Input /></Form.Item>

          {mode === 'proxy' ? (
            <>
              <Alert
                type="info"
                style={{ marginBottom: 12 }}
                message="透明代理模式"
                description="所有请求实时转发到目标地址，资源和 JS 正常加载，表单提交自动被拦截记录。适用于 OWA、M365 等 SPA 应用。"
              />
              <Form.Item name="proxy_url" label="目标地址" rules={[{ required: true }]}
                extra="如 https://mail.example.com">
                <Input placeholder="https://target.example.com" />
              </Form.Item>
            </>
          ) : (
            <div style={{ display: 'flex', gap: 16 }}>
              <div style={{ flex: 1 }}>
                <Form.Item name="html" label="HTML 内容">
                  <Input.TextArea
                    rows={20}
                    style={{ fontFamily: 'monospace', fontSize: 12 }}
                    onChange={e => setHtmlPreview(e.target.value)}
                  />
                </Form.Item>
              </div>
              <div style={{ flex: 1 }}>
                <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>实时预览</Typography.Text>
                <div className="sp-browser-frame">
                  <div className="sp-browser-bar">
                    <span className="sp-browser-dots"><span /><span /><span /></span>
                    <span>沙箱预览</span>
                  </div>
                  <iframe
                    srcDoc={htmlPreview}
                    sandbox="allow-same-origin"
                    style={{ width: '100%', height: 486, border: 'none', display: 'block', background: '#fff' }}
                    title="preview"
                  />
                </div>
              </div>
            </div>
          )}

          <Form.Item name="capture_credentials" label="记录表单提交事件" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="redirect_url" label="提交后跳转 URL（培训页）">
            <Input placeholder="https://example.com/security-training" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="从 URL 导入落地页"
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        onOk={onImportSubmit}
        confirmLoading={importing}
        okText="导入"
      >
        <Form form={importForm} layout="vertical">
          <Form.Item name="url" label="网站 URL" rules={[{ required: true }]}>
            <Input placeholder="https://example.com/login" />
          </Form.Item>
          <Alert
            type="info"
            showIcon
            message="直接抓取目标 URL 的 HTML，适合静态页面。动态 SPA 建议使用透明代理模式。"
          />
        </Form>
      </Modal>

      <Modal
        title={<><RobotOutlined /> AI 生成落地页</>}
        open={aiOpen}
        onCancel={() => setAiOpen(false)}
        onOk={onAIGenerate}
        okText="生成"
        cancelText="取消"
        confirmLoading={aiLoading}
        width={560}
        destroyOnClose
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          仅用于内部安全意识演练。描述需求即可，系统名称、视觉风格由 AI 自行决定。生成结果是草稿，请审阅修改后再保存。
        </Typography.Paragraph>
        <Form form={aiForm} layout="vertical">
          <Form.Item name="prompt" label="描述需求" rules={[{ required: true, message: '请描述需求' }]}>
            <Input.TextArea
              rows={5}
              autoFocus
              placeholder="例如：模拟企业 VPN 登录页，要求输入工号和密码；或模拟微软 365 邮箱登录页。"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
