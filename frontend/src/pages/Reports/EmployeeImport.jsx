import React, { useEffect, useRef, useState } from 'react'
import {
  Button, Card, Col, Input, message, Popconfirm, Row, Select,
  Space, Table, Typography, Upload,
} from 'antd'
import {
  CloudUploadOutlined, DeleteOutlined, DownloadOutlined,
  ReloadOutlined, SearchOutlined, SyncOutlined, TeamOutlined,
  CheckCircleOutlined, WarningOutlined,
} from '@ant-design/icons'
import {
  clearEmployees, getEmployeeCount, getEmployeeDepartments,
  getEmployees, getEmployeeTemplate, importEmployees, syncEmployeesDept,
} from '../../api/api'
import PageHeader from '../../components/common/PageHeader'
import MetricCard from '../../components/common/MetricCard'
import { useI18n } from '../../i18n'

const { Text, Paragraph } = Typography
const { Dragger } = Upload

/**
 * 员工组织数据管理页
 * 支持 CSV 批量导入与覆盖、内部 API 部门同步以及四级组织架构联级筛选。
 */
export default function EmployeeImport() {
  const { tr } = useI18n()
  const [count, setCount] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [tableData, setTableData] = useState([])
  const [tableTotal, setTableTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)

  const [q, setQ] = useState('')
  const [t1, setT1] = useState(undefined)
  const [t2, setT2] = useState(undefined)
  const [t3, setT3] = useState(undefined)
  const [t4, setT4] = useState(undefined)
  const [deptData, setDeptData] = useState({ t1_list: [], t2_by_t1: {}, t3_by_t2: {}, t4_by_t3: {} })

  const filterRef = useRef({ q: '', t1: undefined, t2: undefined, t3: undefined, t4: undefined })
  filterRef.current = { q, t1, t2, t3, t4 }

  const loadCount = async () => {
    try {
      const r = await getEmployeeCount()
      setCount(r.data.count)
    } catch {
      setCount(0)
    }
  }

  const loadDepts = async () => {
    try {
      const r = await getEmployeeDepartments()
      setDeptData(r.data)
    } catch {
      // 非关键数据
    }
  }

  const loadTable = async (p = 1, overrides = {}) => {
    const { q: qv, t1: t1v, t2: t2v, t3: t3v, t4: t4v } = { ...filterRef.current, ...overrides }
    setLoading(true)
    try {
      const r = await getEmployees({
        page: p,
        page_size: 50,
        ...(qv ? { q: qv } : {}),
        ...(t1v ? { t1: t1v } : {}),
        ...(t2v ? { t2: t2v } : {}),
        ...(t3v ? { t3: t3v } : {}),
        ...(t4v ? { t4: t4v } : {}),
      })
      setTableData(r.data.items || [])
      setTableTotal(r.data.total || 0)
      setPage(p)
    } catch {
      message.error('加载员工列表失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCount()
    loadDepts()
    loadTable()
  }, [])

  const handleSearch = value => {
    setQ(value)
    loadTable(1, { q: value, t1, t2, t3, t4 })
  }

  const handleT1Change = val => {
    setT1(val); setT2(undefined); setT3(undefined); setT4(undefined)
    loadTable(1, { q, t1: val, t2: undefined, t3: undefined, t4: undefined })
  }

  const handleT2Change = val => {
    setT2(val); setT3(undefined); setT4(undefined)
    loadTable(1, { q, t1, t2: val, t3: undefined, t4: undefined })
  }

  const handleT3Change = val => {
    setT3(val); setT4(undefined)
    loadTable(1, { q, t1, t2, t3: val, t4: undefined })
  }

  const handleT4Change = val => {
    setT4(val)
    loadTable(1, { q, t1, t2, t3, t4: val })
  }

  const handleReset = () => {
    setQ(''); setT1(undefined); setT2(undefined); setT3(undefined); setT4(undefined)
    loadTable(1, { q: '', t1: undefined, t2: undefined, t3: undefined, t4: undefined })
  }

  const handleUpload = async file => {
    const fd = new FormData()
    fd.append('file', file)
    setUploading(true)
    setImportResult(null)
    try {
      const r = await importEmployees(fd)
      setImportResult(r.data)
      message.success(`导入完成：处理 ${r.data.imported} 条`)
      await loadCount()
      await loadDepts()
      setT1(undefined); setT2(undefined); setT3(undefined); setT4(undefined)
      await loadTable(1, { q, t1: undefined, t2: undefined, t3: undefined, t4: undefined })
    } catch (e) {
      message.error(e.response?.data?.detail || '导入失败')
    } finally {
      setUploading(false)
    }
    return false
  }

  const handleClear = async () => {
    try {
      const r = await clearEmployees()
      message.success(`已清空 ${r.data.deleted} 条员工数据`)
      setImportResult(null)
      setTableData([])
      setTableTotal(0)
      setDeptData({ t1_list: [], t2_by_t1: {}, t3_by_t2: {}, t4_by_t3: {} })
      setT1(undefined); setT2(undefined); setT3(undefined); setT4(undefined)
      setQ('')
      await loadCount()
    } catch {
      message.error('清空失败')
    }
  }

  const handleDownloadTemplate = async () => {
    try {
      const r = await getEmployeeTemplate()
      const url = URL.createObjectURL(new Blob([r.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = 'employee_template.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      message.error('下载模板失败')
    }
  }

  const handleSyncDept = async () => {
    setSyncing(true)
    try {
      const r = await syncEmployeesDept()
      const { queued } = r.data
      message.success(queued ? `已提交 ${queued} 人部门同步任务，稍后刷新查看结果` : '无可同步的员工（缺少 user 字段）')
    } catch (e) {
      message.error(e.response?.data?.detail || '部门同步失败')
    } finally {
      setSyncing(false)
    }
  }

  const t2Options = t1 ? (deptData.t2_by_t1[t1] || []).map(v => ({ value: v, label: v })) : []
  const t3Options = t2 ? (deptData.t3_by_t2?.[t2] || []).map(v => ({ value: v, label: v })) : []
  const t4Options = t3 ? (deptData.t4_by_t3?.[t3] || []).map(v => ({ value: v, label: v })) : []

  const columns = [
    { title: '姓名', dataIndex: 'username', width: 100 },
    { title: '工号', dataIndex: 'emp', width: 90 },
    { title: '邮箱', dataIndex: 'email', ellipsis: true },
    { title: '一级组织', dataIndex: 't1', width: 130 },
    { title: '二级部门', dataIndex: 't2', width: 140 },
    { title: '三级小组', dataIndex: 't3', width: 140 },
    { title: '四级小组', dataIndex: 't4', width: 130 },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('员工数据管理', 'Employee Directory')}
        subtitle={tr('维护企业员工通讯录与四级组织架构，用于演习报告中的部门风险归因统计', 'Manage employee records and multi-tier organizational units for department-level report attribution')}
        extra={
          <>
            <Button icon={<SyncOutlined />} loading={syncing} onClick={handleSyncDept}>
              {tr('API 同步部门', 'Sync via API')}
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>
              {tr('下载 CSV 模板', 'CSV Template')}
            </Button>
            <Popconfirm
              title={tr('确认清空全部员工数据？', 'Clear all employee records?')}
              description={tr('清空后需重新导入才能生成部门归因报告', 'Department attribution requires re-importing employee data')}
              onConfirm={handleClear}
              okText={tr('确认清空', 'Clear')}
              cancelText={tr('取消', 'Cancel')}
              okButtonProps={{ danger: true }}
            >
              <Button icon={<DeleteOutlined />} danger disabled={!count}>
                {tr('清空重导入', 'Clear All')}
              </Button>
            </Popconfirm>
          </>
        }
      />

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={8} lg={6}>
          <MetricCard
            title="已导入员工"
            value={count ?? '-'}
            suffix="人"
            icon={<TeamOutlined />}
            tone="blue"
          />
        </Col>
        {importResult && (
          <>
            <Col xs={12} sm={8} lg={6}>
              <MetricCard
                title="本次处理"
                value={importResult.imported}
                suffix="条"
                icon={<CheckCircleOutlined />}
                tone="green"
                valueColor="#52c41a"
              />
            </Col>
            <Col xs={12} sm={8} lg={6}>
              <MetricCard
                title="跳过（格式异常）"
                value={importResult.skipped}
                suffix="条"
                icon={<WarningOutlined />}
                tone="red"
                valueColor="#ff4d4f"
              />
            </Col>
          </>
        )}
      </Row>

      <Card className="sp-card" title="上传员工 CSV" style={{ marginBottom: 20 }}>
        <Paragraph type="secondary" style={{ marginBottom: 10, fontSize: 13 }}>
          CSV 必须包含表头行，必填列：<Text code>email</Text>；可选列：
          <Text code>username</Text>（姓名）、<Text code>emp</Text>（工号）、
          <Text code>t1</Text>~<Text code>t4</Text>（四级组织）、<Text code>user</Text>（系统账号）。
        </Paragraph>
        <Dragger
          accept=".csv"
          showUploadList={false}
          beforeUpload={handleUpload}
          disabled={uploading}
          style={{ padding: '16px 0', background: '#fafcff' }}
        >
          <p className="ant-upload-drag-icon">
            <CloudUploadOutlined style={{ fontSize: 38, color: '#1677ff' }} />
          </p>
          <p className="ant-upload-text">
            {uploading ? '导入中，请稍候…' : '点击或拖拽 CSV 文件到此区域上传'}
          </p>
          <p className="ant-upload-hint">支持 UTF-8 / GBK 编码，以 email 为唯一键自动增量更新</p>
        </Dragger>
      </Card>

      <Card className="sp-card" title={`员工列表（共 ${tableTotal} 人）`}>
        <div className="sp-toolbar">
          <div className="sp-toolbar-left">
            <Input.Search
              placeholder="姓名 / 工号 / 邮箱"
              allowClear
              value={q}
              onChange={e => setQ(e.target.value)}
              onSearch={handleSearch}
              style={{ width: 210 }}
              prefix={<SearchOutlined />}
            />
            <Select
              placeholder="一级组织"
              allowClear
              value={t1}
              onChange={handleT1Change}
              style={{ width: 136 }}
              options={(deptData.t1_list || []).map(v => ({ value: v, label: v }))}
            />
            <Select
              placeholder="二级部门"
              allowClear
              disabled={!t1}
              value={t2}
              onChange={handleT2Change}
              style={{ width: 150 }}
              options={t2Options}
            />
            <Select
              placeholder="三级小组"
              allowClear
              disabled={!t2}
              value={t3}
              onChange={handleT3Change}
              style={{ width: 150 }}
              options={t3Options}
            />
            <Select
              placeholder="四级小组"
              allowClear
              disabled={!t3}
              value={t4}
              onChange={handleT4Change}
              style={{ width: 136 }}
              options={t4Options}
            />
          </div>
          <Button icon={<ReloadOutlined />} onClick={handleReset}>重置筛选</Button>
        </div>

        <Table
          rowKey="id"
          dataSource={tableData}
          columns={columns}
          loading={loading}
          size="small"
          pagination={{
            current: page,
            pageSize: 50,
            total: tableTotal,
            onChange: p => loadTable(p),
            showSizeChanger: false,
            showTotal: t => `共 ${t} 人`,
          }}
          scroll={{ x: 900 }}
        />
      </Card>
    </div>
  )
}
