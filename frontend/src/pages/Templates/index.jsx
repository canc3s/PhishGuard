import React, { useEffect, useMemo, useState } from 'react'
import { Table, Button, Space, Popconfirm, message, Modal, Form, Input, Typography, Upload, List, Tag, Card, Row, Col } from 'antd'
import { PlusOutlined, EyeOutlined, PaperClipOutlined, DeleteOutlined, UploadOutlined, RobotOutlined, EditOutlined, ReloadOutlined } from '@ant-design/icons'
import { useSearchParams } from 'react-router-dom'
import {
  getTemplates, createTemplate, updateTemplate, deleteTemplate,
  uploadTemplateAttachment, deleteTemplateAttachment,
  generateAITemplate,
} from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

function renderVars(html, vars) {
  if (!html) return ''
  return html
    .replace(/\{\{FirstName\}\}/g, vars.firstName || 'John')
    .replace(/\{\{LastName\}\}/g, vars.lastName || 'Doe')
    .replace(/\{\{Email\}\}/g, vars.email || 'test@example.com')
    .replace(/\{\{URL\}\}/g, vars.url || 'http://example.com/phish')
    .replace(/\{\{Tracker\}\}/g, '<img src="http://example.com/track.png" width="1" height="1" />')
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function Templates() {
  const { tr } = useI18n()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [open, setOpen] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const [previewItem, setPreviewItem] = useState(null)
  const [previewVars, setPreviewVars] = useState({ firstName: 'John', lastName: 'Doe', email: 'test@example.com', url: 'http://example.com/demo' })
  const [aiOpen, setAiOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiForm] = Form.useForm()
  const [form] = Form.useForm()
  const [searchParams] = useSearchParams()

  const load = async () => {
    setLoading(true)
    try {
      const r = await getTemplates()
      setData(r.data || [])
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  const filteredData = useMemo(() => {
    if (!searchText.trim()) return data
    const q = searchText.toLowerCase()
    return data.filter(t => t.name?.toLowerCase().includes(q) || t.subject?.toLowerCase().includes(q))
  }, [data, searchText])

  useEffect(() => {
    const openId = searchParams.get('open')
    if (!openId || data.length === 0) return
    const item = data.find(t => String(t.id) === openId)
    if (item) openEdit(item)
  }, [data, searchParams.get('open')])

  const openEdit = item => {
    setEditItem(item)
    form.setFieldsValue(item || { name: '', subject: '', html: '', text: '' })
    setAttachments(item?.attachments || [])
    setOpen(true)
  }

  const onSave = async () => {
    const values = await form.validateFields()
    try {
      if (editItem) {
        await updateTemplate(editItem.id, values)
      } else {
        await createTemplate(values)
      }
      message.success('保存成功')
      setOpen(false)
      load()
    } catch {
      message.error('保存失败')
    }
  }

  const onUpload = async file => {
    if (!editItem) {
      message.warning('请先保存模板后再上传附件')
      return false
    }
    setUploading(true)
    try {
      const { data: att } = await uploadTemplateAttachment(editItem.id, file)
      setAttachments(prev => [...prev, att])
      message.success(`${file.name} 上传成功`)
      load()
    } catch {
      message.error('上传失败')
    } finally {
      setUploading(false)
    }
    return false
  }

  const onDeleteAtt = async (aid) => {
    try {
      await deleteTemplateAttachment(editItem.id, aid)
      setAttachments(prev => prev.filter(a => a.id !== aid))
      message.success('已删除')
      load()
    } catch {
      message.error('删除失败')
    }
  }

  const openAi = () => {
    aiForm.resetFields()
    setAiOpen(true)
  }

  const onGenerate = async () => {
    const values = await aiForm.validateFields()
    setAiLoading(true)
    try {
      const { data: draft } = await generateAITemplate(values)
      setAiOpen(false)
      setEditItem(null)
      setAttachments([])
      form.setFieldsValue(draft)
      setOpen(true)
      message.success('已生成草稿，请检查后保存')
    } catch (e) {
      const detail = e?.response?.data?.detail || e.message
      message.error(`生成失败：${detail}`)
    } finally {
      setAiLoading(false)
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '模板名称', dataIndex: 'name', render: v => <span style={{ fontWeight: 500 }}>{v}</span> },
    { title: '邮件主题', dataIndex: 'subject', ellipsis: true },
    {
      title: '附件',
      dataIndex: 'attachments',
      width: 120,
      render: atts => atts?.length
        ? <Tag icon={<PaperClipOutlined />} color="blue">{atts.length} 个附件</Tag>
        : <Typography.Text type="secondary">无</Typography.Text>,
    },
    { title: '最后修改', dataIndex: 'modified_at', width: 170, render: v => fmtDate(v) },
    {
      title: '操作',
      width: 220,
      render: (_, r) => (
        <Space size={6}>
          <Button size="small" icon={<EyeOutlined />} onClick={() => setPreviewItem(r)}>预览</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Popconfirm title="确定删除此模板？" onConfirm={async () => { await deleteTemplate(r.id); message.success('已删除'); load() }}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('邮件模板', 'Email Templates')}
        subtitle={tr('管理邮件 HTML 模板、变量占位符与附件资源，支持实时变量渲染预览', 'Manage HTML email templates, merge variables, and attachments with live preview')}
        extra={
          <>
            <Button icon={<RobotOutlined />} onClick={openAi}>{tr('AI 生成', 'AI Generate')}</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openEdit(null)}>{tr('新建模板', 'New Template')}</Button>
          </>
        }
      />

      <Card className="sp-card">
        <div className="sp-toolbar">
          <Input.Search
            placeholder="搜索模板名称或主题"
            allowClear
            style={{ width: 260 }}
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
          />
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

      <Modal
        title={editItem ? '编辑模板' : '新建模板'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={onSave}
        width={860}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="name" label="模板名称" rules={[{ required: true, message: '请输入模板名称' }]}><Input /></Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="subject" label="邮件主题" rules={[{ required: true, message: '请输入邮件主题' }]}>
                <Input placeholder="支持变量: {{FirstName}} {{Email}} {{URL}}" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="html" label="HTML 正文">
            <Input.TextArea rows={12} style={{ fontFamily: 'monospace', fontSize: 12 }} placeholder={'<p>Dear {{FirstName}},</p>\n<p><a href="{{URL}}">点击此处</a></p>\n{{Tracker}}'} />
          </Form.Item>
          <Form.Item name="text" label="纯文本正文">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>

        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <Typography.Text strong><PaperClipOutlined /> 附件</Typography.Text>
            <Upload beforeUpload={onUpload} showUploadList={false} multiple>
              <Button size="small" icon={<UploadOutlined />} loading={uploading} disabled={!editItem}>
                {editItem ? '上传附件' : '保存模板后可上传附件'}
              </Button>
            </Upload>
          </div>
          {attachments.length > 0 ? (
            <List
              size="small"
              bordered
              dataSource={attachments}
              renderItem={att => (
                <List.Item
                  actions={[
                    <Popconfirm key="del" title="确定删除此附件？" onConfirm={() => onDeleteAtt(att.id)}>
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>,
                  ]}
                >
                  <Space>
                    <PaperClipOutlined />
                    <span>{att.filename}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtSize(att.size)}</Typography.Text>
                    <Tag style={{ fontSize: 11 }}>{att.content_type}</Tag>
                  </Space>
                </List.Item>
              )}
            />
          ) : (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>暂无附件</Typography.Text>
          )}
        </div>

        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 12 }}>
          可用变量：{'{{'+'FirstName'+'}}'}、{'{{'+'LastName'+'}}'}、{'{{'+'Email'+'}}'}、{'{{'+'URL'+'}}'}（钓鱼链接）、{'{{'+'Tracker'+'}}'}（追踪像素）
        </Typography.Text>
      </Modal>

      <Modal
        title={`预览模板：${previewItem?.name || ''}`}
        open={!!previewItem}
        onCancel={() => setPreviewItem(null)}
        footer={null}
        width={900}
      >
        <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
          {[
            { label: '姓名', key: 'firstName', placeholder: 'John' },
            { label: '姓氏', key: 'lastName', placeholder: 'Doe' },
            { label: '邮箱', key: 'email', placeholder: 'test@example.com' },
            { label: 'URL', key: 'url', placeholder: 'http://example.com/phish' },
          ].map(f => (
            <div key={f.key} style={{ flex: 1 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{f.label}</Typography.Text>
              <Input
                size="small"
                placeholder={f.placeholder}
                value={previewVars[f.key]}
                onChange={e => setPreviewVars(prev => ({ ...prev, [f.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        {previewItem?.attachments?.length > 0 && (
          <div style={{ marginBottom: 8 }}>
            <Space wrap>
              {previewItem.attachments.map(a => (
                <Tag key={a.id} icon={<PaperClipOutlined />}>{a.filename} ({fmtSize(a.size)})</Tag>
              ))}
            </Space>
          </div>
        )}
        <div className="sp-browser-frame">
          <div className="sp-browser-bar">
            <span className="sp-browser-dots"><span /><span /><span /></span>
            <span>主题：{previewItem?.subject || '-'}</span>
          </div>
          <div
            style={{ padding: 16, background: '#fff', minHeight: 320 }}
            dangerouslySetInnerHTML={{ __html: renderVars(previewItem?.html, previewVars) }}
          />
        </div>
      </Modal>

      <Modal
        title={<><RobotOutlined /> AI 生成钓鱼邮件模板</>}
        open={aiOpen}
        onCancel={() => setAiOpen(false)}
        onOk={onGenerate}
        okText="生成"
        cancelText="取消"
        confirmLoading={aiLoading}
        width={560}
        destroyOnClose
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          仅用于内部安全意识演练。描述需求即可，语言、语气、发件人身份等由 AI 自行决定。生成结果是草稿，请审阅修改后再保存。
        </Typography.Paragraph>
        <Form form={aiForm} layout="vertical">
          <Form.Item name="prompt" label="描述需求" rules={[{ required: true, message: '请描述需求' }]}>
            <Input.TextArea
              rows={5}
              autoFocus
              placeholder="例如：模拟 IT 部门发起的密码到期重置通知，紧迫语气，引导员工点击链接重新登录企业邮箱。"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
