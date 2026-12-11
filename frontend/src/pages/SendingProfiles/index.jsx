import React, { useEffect, useMemo, useState } from 'react'
import {
  Table, Button, Space, Popconfirm, message, Modal, Form, Input, Switch,
  InputNumber, Typography, Tag, Card, Row, Col,
} from 'antd'
import {
  PlusOutlined, ReloadOutlined, ApiOutlined, EditOutlined, DeleteOutlined,
} from '@ant-design/icons'
import {
  getSendingProfiles, createSendingProfile, updateSendingProfile,
  deleteSendingProfile, testSendingProfile,
} from '../../api/api'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Text } = Typography

/**
 * SMTP 发件配置管理页
 * 管理外部或内置 SMTP 发件服务器，支持在线连通性测试与 TLS/SSL 加密配置。
 */
export default function SendingProfiles() {
  const { tr } = useI18n()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testingId, setTestingId] = useState(null)
  const [searchText, setSearchText] = useState('')
  const [open, setOpen] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [form] = Form.useForm()

  const load = async () => {
    setLoading(true)
    try {
      const r = await getSendingProfiles()
      setData(r.data || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const filteredData = useMemo(() => {
    if (!searchText.trim()) return data
    const q = searchText.toLowerCase()
    return data.filter(
      p =>
        p.name?.toLowerCase().includes(q) ||
        p.host?.toLowerCase().includes(q) ||
        p.from_address?.toLowerCase().includes(q)
    )
  }, [data, searchText])

  const openEdit = item => {
    setEditItem(item)
    form.setFieldsValue(item ? { ...item, password: '' } : { port: 25, use_tls: false, use_ssl: false })
    setOpen(true)
  }

  const onSave = async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      if (editItem) {
        const payload = { ...values }
        if (!payload.password) delete payload.password
        await updateSendingProfile(editItem.id, payload)
      } else {
        await createSendingProfile(values)
      }
      message.success('保存成功')
      setOpen(false)
      load()
    } catch (e) {
      message.error(e.response?.data?.detail || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async id => {
    setTestingId(id)
    try {
      await testSendingProfile(id)
      message.success('SMTP 连接测试成功')
    } catch (e) {
      message.error(`测试失败：${e.response?.data?.detail || e.message}`)
    } finally {
      setTestingId(null)
    }
  }

  const isBuiltin = r => r.name === '内置邮件服务'

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    {
      title: '配置名称',
      dataIndex: 'name',
      render: (v, r) => (
        <Space>
          <span style={{ fontWeight: 500 }}>{v}</span>
          {isBuiltin(r) && <Tag color="blue">内置</Tag>}
        </Space>
      ),
    },
    {
      title: '服务器地址',
      dataIndex: 'host',
      render: (h, r) => <Text code>{`${h}:${r.port}`}</Text>,
    },
    {
      title: '发件人',
      dataIndex: 'from_address',
      render: (a, r) => (r.from_name ? `${r.from_name} <${a}>` : a),
    },
    {
      title: '安全传输',
      width: 120,
      render: (_, r) =>
        r.use_ssl ? (
          <Tag color="green">SSL/TLS</Tag>
        ) : r.use_tls ? (
          <Tag color="cyan">STARTTLS</Tag>
        ) : (
          <Tag color="default">明文</Tag>
        ),
    },
    {
      title: '认证',
      dataIndex: 'username',
      width: 90,
      render: v => (v ? <Tag color="green">已认证</Tag> : <Tag color="default">无</Tag>),
    },
    {
      title: '操作',
      width: 230,
      render: (_, r) => (
        <Space size={6}>
          <Button
            size="small"
            icon={<ApiOutlined />}
            loading={testingId === r.id}
            onClick={() => handleTest(r.id)}
          >
            测试
          </Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          {!isBuiltin(r) && (
            <Popconfirm
              title="确定删除此发件配置？"
              onConfirm={async () => {
                await deleteSendingProfile(r.id)
                message.success('已删除')
                load()
              }}
            >
              <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('SMTP 发件配置', 'SMTP Sending Profiles')}
        subtitle={tr('配置演习邮件投递所需的 SMTP 服务器、发件人身份与加密传输协议', 'Configure SMTP relays, sender identities, and TLS/SSL encryption for simulation delivery')}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openEdit(null)}>
            {tr('新建配置', 'New Profile')}
          </Button>
        }
      />

      <Card className="sp-card">
        <div className="sp-toolbar">
          <Input.Search
            placeholder="搜索配置名称、服务器或发件人"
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
          scroll={{ x: 900 }}
          pagination={{ pageSize: 15, showTotal: t => `共 ${t} 条` }}
        />
      </Card>

      <Modal
        title={editItem ? '编辑 SMTP 配置' : '新建 SMTP 配置'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={onSave}
        confirmLoading={saving}
        width={600}
        okText="保存"
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="配置名称" rules={[{ required: true, message: '请输入配置名称' }]}>
            <Input placeholder="例如：企业内部中继 SMTP" />
          </Form.Item>

          <Row gutter={16}>
            <Col xs={24} sm={16}>
              <Form.Item name="host" label="SMTP 服务器" rules={[{ required: true, message: '请输入服务器地址' }]}>
                <Input placeholder="smtp.example.com 或 postfix（内置）" spellCheck={false} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item name="port" label="端口" rules={[{ required: true, message: '请输入端口' }]}>
                <InputNumber min={1} max={65535} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="username" label="用户名（无认证留空）">
                <Input placeholder="无认证可留空" spellCheck={false} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="password" label={editItem ? '密码（留空保持不变）' : '密码（无认证留空）'}>
                <Input.Password />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="from_address" label="发件人地址" rules={[{ required: true, message: '请输入发件人地址' }]}>
                <Input placeholder="security@company.com" spellCheck={false} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="from_name" label="发件人名称">
                <Input placeholder="IT Security Team" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="use_tls" label="启用 STARTTLS" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="use_ssl" label="启用 SSL/TLS" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  )
}
