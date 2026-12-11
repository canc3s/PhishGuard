import React, { useEffect, useMemo, useState } from 'react'
import {
  Table, Button, Space, Popconfirm, message, Modal, Form, Input, Upload, Tag,
  Typography, Drawer, Tooltip, Alert, Card, Row, Col, Empty, Spin,
} from 'antd'
import {
  PlusOutlined, UploadOutlined, UserAddOutlined, StopOutlined, CheckCircleOutlined,
  WarningOutlined, SyncOutlined, DeleteOutlined, TeamOutlined, ReloadOutlined,
} from '@ant-design/icons'
import {
  getGroups, createGroup, deleteGroup, getTargets, addTargets, deleteTarget,
  importCsv, setTargetWhitelisted, syncGroupEmployees, whitelistInvalidTargets,
} from '../../api/api'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Text } = Typography

/**
 * 目标群组管理页
 * 采用主从双栏布局：左侧为目标群组列表，右侧为选中群组的成员详情、导入与治理工具栏。
 */
export default function Targets() {
  const { tr } = useI18n()
  const [groups, setGroups] = useState([])
  const [groupsLoading, setGroupsLoading] = useState(true)
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [targets, setTargets] = useState([])
  const [targetsLoading, setTargetsLoading] = useState(false)
  const [targetSearch, setTargetSearch] = useState('')
  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [addDrawerOpen, setAddDrawerOpen] = useState(false)
  const [invalidEntries, setInvalidEntries] = useState([])
  const [cleaning, setCleaning] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [groupForm] = Form.useForm()
  const [addForm] = Form.useForm()

  const loadGroups = async () => {
    setGroupsLoading(true)
    try {
      const r = await getGroups()
      const list = r.data || []
      setGroups(list)
      if (!selectedGroup && list.length > 0) {
        loadTargets(list[0].id)
      }
    } finally {
      setGroupsLoading(false)
    }
  }

  useEffect(() => {
    loadGroups()
  }, [])

  const loadTargets = async gid => {
    setSelectedGroup(gid)
    setTargetsLoading(true)
    try {
      const r = await getTargets(gid)
      setTargets(r.data || [])
    } finally {
      setTargetsLoading(false)
    }
  }

  const filteredTargets = useMemo(() => {
    if (!targetSearch.trim()) return targets
    const q = targetSearch.toLowerCase()
    return targets.filter(
      t =>
        t.email?.toLowerCase().includes(q) ||
        `${t.first_name || ''} ${t.last_name || ''}`.toLowerCase().includes(q) ||
        t.department?.toLowerCase().includes(q)
    )
  }, [targets, targetSearch])

  const onAddTargets = async () => {
    const values = await addForm.validateFields()
    const lines = values.emails.split('\n').map(s => s.trim()).filter(Boolean)
    const targetsData = lines.map(email => ({ email }))
    try {
      const { data } = await addTargets(selectedGroup, targetsData, true)
      const inv = data.invalid || []
      message.success(
        `导入 ${data.inserted} 个，去重 ${data.exact_dupes + data.cross_domain_dupes} 个${inv.length ? `，${inv.length} 条无效` : ''}`
      )
      setInvalidEntries(inv)
      setAddDrawerOpen(false)
      loadTargets(selectedGroup)
      loadGroups()
    } catch {
      message.error('导入失败')
    }
  }

  const handleCsvUpload = async file => {
    try {
      const { data } = await importCsv(selectedGroup, file)
      const inv = data.invalid || []
      message.success(
        `CSV 导入 ${data.inserted} 个，去重 ${data.exact_dupes + data.cross_domain_dupes} 个${inv.length ? `，${inv.length} 条无效` : ''}`
      )
      setInvalidEntries(inv)
      loadTargets(selectedGroup)
      loadGroups()
    } catch {
      message.error('CSV 导入失败')
    }
    return false
  }

  const handleSyncEmployees = async () => {
    setSyncing(true)
    try {
      const { data } = await syncGroupEmployees(selectedGroup)
      if (data.queued === 0) {
        message.info('该群组暂无目标')
      } else {
        message.success(`已提交 ${data.queued} 人部门同步任务，稍后刷新查看结果`)
      }
    } catch (e) {
      message.error(e.response?.data?.detail || '同步失败')
    } finally {
      setSyncing(false)
    }
  }

  const handleWhitelistInvalid = async () => {
    setCleaning(true)
    try {
      const { data } = await whitelistInvalidTargets(selectedGroup)
      if (data.whitelisted === 0) {
        message.info('未发现格式异常的邮箱')
      } else {
        message.success(`已将 ${data.whitelisted} 个无效邮箱加入白名单`)
        loadTargets(selectedGroup)
      }
    } catch (e) {
      message.error(e.response?.data?.detail || '操作失败')
    } finally {
      setCleaning(false)
    }
  }

  const toggleWhitelist = async r => {
    try {
      await setTargetWhitelisted(selectedGroup, r.id, !r.whitelisted)
      message.success(r.whitelisted ? '已取消白名单' : '已加入白名单')
      loadTargets(selectedGroup)
    } catch {
      message.error('操作失败')
    }
  }

  const activeGroupObj = groups.find(g => g.id === selectedGroup)

  const targetColumns = [
    { title: '邮箱', dataIndex: 'email', ellipsis: true },
    {
      title: '姓名',
      width: 110,
      render: (_, r) => `${r.first_name || ''} ${r.last_name || ''}`.trim() || '-',
    },
    { title: '部门', dataIndex: 'department', ellipsis: true, render: v => v || '-' },
    { title: '来源', dataIndex: 'source', width: 96, render: v => <Tag>{v || '-'}</Tag> },
    {
      title: '白名单',
      dataIndex: 'whitelisted',
      width: 100,
      render: v =>
        v ? <Tag color="orange" icon={<StopOutlined />}>已加白</Tag> : <Tag color="default">正常</Tag>,
      filters: [{ text: '已加白', value: true }, { text: '正常', value: false }],
      onFilter: (value, record) => record.whitelisted === value,
    },
    {
      title: '操作',
      width: 165,
      render: (_, r) => (
        <Space size={6}>
          <Tooltip title={r.whitelisted ? '取消白名单，后续活动将重新发送' : '加入白名单，后续活动将跳过此目标'}>
            <Button
              size="small"
              type={r.whitelisted ? 'default' : 'dashed'}
              icon={r.whitelisted ? <CheckCircleOutlined /> : <StopOutlined />}
              onClick={() => toggleWhitelist(r)}
            >
              {r.whitelisted ? '取消加白' : '加白'}
            </Button>
          </Tooltip>
          <Popconfirm
            title="确定删除此目标？"
            onConfirm={async () => {
              try {
                await deleteTarget(selectedGroup, r.id)
                loadTargets(selectedGroup)
                loadGroups()
              } catch (e) {
                message.error(e.response?.data?.detail || '删除失败')
              }
            }}
          >
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('目标群组', 'Target Groups')}
        subtitle={tr('管理演习受众分组，支持 CSV 批量导入、跨域自动去重、部门同步与白名单治理', 'Organize target audiences with CSV import, cross-domain deduplication, and whitelist controls')}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              groupForm.resetFields()
              setGroupModalOpen(true)
            }}
          >
            {tr('新建群组', 'New Group')}
          </Button>
        }
      />

      <Row gutter={[16, 16]} align="top">
        {/* 左侧：群组列表 */}
        <Col xs={24} lg={7}>
          <Card
            className="sp-card"
            title={<Space><TeamOutlined />群组列表 ({groups.length})</Space>}
            extra={<Button type="text" size="small" icon={<ReloadOutlined />} onClick={loadGroups} />}
            styles={{ body: { padding: 12 } }}
          >
            {groupsLoading ? (
              <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
            ) : groups.length === 0 ? (
              <Empty description="暂无群组" style={{ padding: '24px 0' }} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {groups.map(g => {
                  const isActive = g.id === selectedGroup
                  return (
                    <div
                      key={g.id}
                      role="button"
                      tabIndex={0}
                      className={`sp-group-item ${isActive ? 'sp-group-item-active' : ''}`}
                      onClick={() => loadTargets(g.id)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          loadTargets(g.id)
                        }
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: isActive ? 600 : 500,
                            color: isActive ? '#1677ff' : '#262626',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {g.name}
                        </div>
                      </div>
                      <Space size={6} onClick={e => e.stopPropagation()}>
                        <Tag color={isActive ? 'blue' : 'default'} style={{ marginInlineEnd: 0 }}>
                          {g.target_count}
                        </Tag>
                        <Popconfirm
                          title="确定删除该群组及其所有目标？"
                          onConfirm={async () => {
                            await deleteGroup(g.id)
                            message.success('群组已删除')
                            if (selectedGroup === g.id) {
                              setSelectedGroup(null)
                              setTargets([])
                            }
                            loadGroups()
                          }}
                        >
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            aria-label={`删除群组 ${g.name}`}
                          />
                        </Popconfirm>
                      </Space>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </Col>

        {/* 右侧：选中群组的目标成员 */}
        <Col xs={24} lg={17}>
          <Card
            className="sp-card"
            title={
              activeGroupObj
                ? `群组「${activeGroupObj.name}」成员 (${targets.length})`
                : '群组成员'
            }
            extra={
              selectedGroup && (
                <Space wrap size={6}>
                  <Tooltip title="用邮箱前缀查询内部 API 补全部门和姓名，任务在后台执行">
                    <Button size="small" icon={<SyncOutlined />} loading={syncing} onClick={handleSyncEmployees}>
                      同步员工信息
                    </Button>
                  </Tooltip>
                  <Popconfirm
                    title="将所有格式异常的邮箱加入白名单？"
                    description="后续演习将跳过这些目标，历史数据保留。"
                    onConfirm={handleWhitelistInvalid}
                    okText="确认"
                    cancelText="取消"
                  >
                    <Button size="small" icon={<StopOutlined />} loading={cleaning}>清理无效邮箱</Button>
                  </Popconfirm>
                  <Upload beforeUpload={handleCsvUpload} accept=".csv" showUploadList={false}>
                    <Button size="small" icon={<UploadOutlined />}>导入 CSV</Button>
                  </Upload>
                  <Button
                    size="small"
                    type="primary"
                    icon={<UserAddOutlined />}
                    onClick={() => {
                      addForm.resetFields()
                      setAddDrawerOpen(true)
                    }}
                  >
                    手动添加
                  </Button>
                </Space>
              )
            }
          >
            {!selectedGroup ? (
              <Empty description="请在左侧选择一个目标群组查看成员" style={{ padding: '48px 0' }} />
            ) : (
              <>
                {invalidEntries.length > 0 && (
                  <Alert
                    type="warning"
                    icon={<WarningOutlined />}
                    showIcon
                    closable
                    onClose={() => setInvalidEntries([])}
                    style={{ marginBottom: 14 }}
                    message={`${invalidEntries.length} 条无效邮箱已跳过（已清洗仍无法识别）`}
                    description={
                      <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {invalidEntries.map((s, i) => <Tag key={i} color="warning">{s}</Tag>)}
                      </div>
                    }
                  />
                )}
                <div className="sp-toolbar">
                  <Input.Search
                    placeholder="搜索邮箱、姓名或部门"
                    allowClear
                    style={{ width: 260 }}
                    value={targetSearch}
                    onChange={e => setTargetSearch(e.target.value)}
                  />
                  <Button icon={<ReloadOutlined />} onClick={() => loadTargets(selectedGroup)} loading={targetsLoading}>
                    刷新
                  </Button>
                </div>
                <Table
                  rowKey="id"
                  loading={targetsLoading}
                  dataSource={filteredTargets}
                  columns={targetColumns}
                  size="small"
                  scroll={{ x: 760 }}
                  pagination={{ pageSize: 20, showTotal: t => `共 ${t} 人` }}
                />
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        title="新建目标群组"
        open={groupModalOpen}
        onCancel={() => setGroupModalOpen(false)}
        onOk={async () => {
          const { name } = await groupForm.validateFields()
          await createGroup(name)
          message.success('群组创建成功')
          setGroupModalOpen(false)
          loadGroups()
        }}
        okText="创建"
      >
        <Form form={groupForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="群组名称" rules={[{ required: true, message: '请输入群组名称' }]}>
            <Input placeholder="例如：研发中心全体员工" />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title="手动添加目标邮箱"
        open={addDrawerOpen}
        onClose={() => setAddDrawerOpen(false)}
        width={460}
        extra={<Button type="primary" onClick={onAddTargets}>确认导入</Button>}
      >
        <Form form={addForm} layout="vertical">
          <Form.Item name="emails" label="邮箱列表（每行一个）" rules={[{ required: true, message: '请输入至少一个邮箱' }]}>
            <Input.TextArea
              rows={18}
              style={{ fontFamily: 'monospace', fontSize: 13 }}
              placeholder={'user1@example.com\nuser2@example.com'}
            />
          </Form.Item>
          <Text type="secondary" style={{ fontSize: 12 }}>
            支持跨域同前缀自动去重（如 user@corp.com 与 user@sub.corp.com）。
          </Text>
        </Form>
      </Drawer>
    </div>
  )
}
