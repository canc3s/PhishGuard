import React, { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Alert, Button, Card, Col, Input, message, Row, Select, Space, Spin, Table, Tag, Tooltip, Typography,
} from 'antd'
import {
  FileExcelOutlined, InfoCircleOutlined, TeamOutlined, SendOutlined,
  MailOutlined, LinkOutlined, WarningOutlined, SafetyCertificateOutlined,
} from '@ant-design/icons'
import { exportCampaignReport, getCampaignReport } from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import MetricCard from '../../components/common/MetricCard'

const { Text } = Typography
const { Search } = Input

const RISK_CONFIG = {
  red: { label: '高危', color: 'red', hex: '#ff4d4f', order: 5 },
  orange: { label: '中危', color: 'orange', hex: '#fa8c16', order: 4 },
  yellow: { label: '低危', color: 'gold', hex: '#fadb14', order: 3 },
  blue: { label: '已举报', color: 'blue', hex: '#1677ff', order: 6 },
  green: { label: '安全', color: 'green', hex: '#52c41a', order: 2 },
  gray: { label: '未发送', color: 'default', hex: '#d9d9d9', order: 1 },
}

function fmtRate(r) {
  return `${((r || 0) * 100).toFixed(1)}%`
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/**
 * 风险等级分布条形图组件
 */
function RiskBar({ employees }) {
  const counts = { red: 0, orange: 0, yellow: 0, blue: 0, green: 0, gray: 0 }
  for (const e of employees) counts[e.risk.color] = (counts[e.risk.color] || 0) + 1
  const total = employees.length || 1
  const order = ['blue', 'red', 'orange', 'yellow', 'green', 'gray']

  return (
    <div>
      <div
        style={{
          display: 'flex',
          height: 16,
          borderRadius: 8,
          overflow: 'hidden',
          marginBottom: 12,
          background: '#f0f2f5',
        }}
      >
        {order.map(k => {
          const pct = (counts[k] / total) * 100
          if (!pct) return null
          return (
            <Tooltip key={k} title={`${RISK_CONFIG[k].label}：${counts[k]} 人 (${fmtRate(counts[k] / total)})`}>
              <div style={{ width: `${pct}%`, background: RISK_CONFIG[k].hex }} />
            </Tooltip>
          )
        })}
      </div>
      <Space wrap size={8}>
        {order.map(
          k =>
            counts[k] > 0 && (
              <Tag key={k} color={RISK_CONFIG[k].color}>
                {RISK_CONFIG[k].label} {counts[k]} 人（{fmtRate(counts[k] / total)}）
              </Tag>
            )
        )}
      </Space>
    </div>
  )
}

function zeroMetrics() {
  return { total: 0, sent: 0, opened: 0, clicked: 0, submitted: 0, reported: 0 }
}
function accumulate(node, d) {
  node.total += d.total
  node.sent += d.sent
  node.opened += d.opened
  node.clicked += d.clicked
  node.submitted += d.submitted
  node.reported += d.reported
}
function safeRate(n, d) {
  return d > 0 ? n / d : 0
}

/**
 * 构建 T1 -> T2 -> T3 组织树汇总数据
 */
function buildDeptTree(breakdown) {
  const tree = {}
  for (const d of breakdown) {
    const k1 = d.t1 || '(未匹配)'
    const k2 = d.t2 || '—'
    if (!tree[k1]) tree[k1] = { key: k1, t1: k1, children: {}, ...zeroMetrics() }
    const node1 = tree[k1]
    accumulate(node1, d)
    if (!node1.children[k2]) node1.children[k2] = { key: `${k1}/${k2}`, t2: k2, children: {}, ...zeroMetrics() }
    const node2 = node1.children[k2]
    accumulate(node2, d)
    const k3 = d.t3 || ''
    if (k3) {
      if (!node2.children[k3]) node2.children[k3] = { key: `${k1}/${k2}/${k3}`, t3: k3, ...zeroMetrics() }
      accumulate(node2.children[k3], d)
    }
  }
  return Object.values(tree).map(n1 => ({
    ...n1,
    click_rate: safeRate(n1.clicked, n1.sent),
    submit_rate: safeRate(n1.submitted, n1.sent),
    children: Object.values(n1.children).map(n2 => ({
      ...n2,
      click_rate: safeRate(n2.clicked, n2.sent),
      submit_rate: safeRate(n2.submitted, n2.sent),
      children:
        Object.keys(n2.children).length > 0
          ? Object.values(n2.children).map(n3 => ({
              ...n3,
              click_rate: safeRate(n3.clicked, n3.sent),
              submit_rate: safeRate(n3.submitted, n3.sent),
            }))
          : undefined,
    })),
  }))
}

/**
 * 演习活动分析报告页
 */
export default function CampaignReport() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [riskFilter, setRiskFilter] = useState(null)
  const [searchText, setSearchText] = useState('')

  useEffect(() => {
    setLoading(true)
    getCampaignReport(id)
      .then(r => setReport(r.data))
      .catch(() => message.error('加载报告失败'))
      .finally(() => setLoading(false))
  }, [id])

  const handleExport = async () => {
    setExporting(true)
    try {
      const r = await exportCampaignReport(id)
      const name = report?.campaign?.name || `campaign_${id}`
      downloadBlob(r.data, `演习报告_${name}.xlsx`)
      message.success('Excel 导出成功')
    } catch {
      message.error('导出失败')
    } finally {
      setExporting(false)
    }
  }

  const deptTree = useMemo(() => (report ? buildDeptTree(report.department_breakdown) : []), [report])

  const filteredEmployees = useMemo(() => {
    if (!report) return []
    return report.employees.filter(e => {
      if (riskFilter && e.risk.color !== riskFilter) return false
      if (searchText) {
        const s = searchText.toLowerCase()
        return (
          e.email.toLowerCase().includes(s) ||
          e.username.toLowerCase().includes(s) ||
          e.emp.toLowerCase().includes(s)
        )
      }
      return true
    })
  }, [report, riskFilter, searchText])

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    )
  }
  if (!report) return <Alert type="error" showIcon message="报告加载失败" />

  const { campaign, stats, unmatched_count } = report

  const deptColumns = [
    {
      title: '组织部门',
      key: 'org',
      render: (_, r) => <Text strong={Boolean(r.t1 && !r.t2)}>{r.t3 || r.t2 || r.t1 || '-'}</Text>,
    },
    { title: '总人数', dataIndex: 'total', width: 90, align: 'center' },
    { title: '已发送', dataIndex: 'sent', width: 90, align: 'center' },
    { title: '已开信', dataIndex: 'opened', width: 90, align: 'center' },
    {
      title: '点击率',
      dataIndex: 'click_rate',
      width: 100,
      align: 'center',
      render: v => (
        <Text style={{ color: v > 0.3 ? '#fa8c16' : v > 0.1 ? '#d48806' : 'inherit' }}>
          {fmtRate(v)}
        </Text>
      ),
    },
    {
      title: '提交率',
      dataIndex: 'submit_rate',
      width: 100,
      align: 'center',
      render: v => (
        <Text style={{ color: v > 0.2 ? '#ff4d4f' : v > 0.05 ? '#fa8c16' : 'inherit' }} strong={v > 0.2}>
          {fmtRate(v)}
        </Text>
      ),
    },
    { title: '已举报', dataIndex: 'reported', width: 90, align: 'center' },
  ]

  const empColumns = [
    {
      title: '姓名',
      dataIndex: 'username',
      width: 100,
      render: (v, r) => v || <Text type="secondary">{r.email.split('@')[0]}</Text>,
    },
    { title: '工号', dataIndex: 'emp', width: 90, render: v => v || '-' },
    { title: '邮箱', dataIndex: 'email', ellipsis: true },
    { title: '一级组织', dataIndex: 't1', width: 120, render: v => v || <Text type="secondary">-</Text> },
    { title: '二级部门', dataIndex: 't2', width: 140, ellipsis: true, render: v => v || <Text type="secondary">-</Text> },
    { title: '三级小组', dataIndex: 't3', width: 140, ellipsis: true, render: v => v || <Text type="secondary">-</Text> },
    { title: '演习结果', dataIndex: 'status', width: 110, render: v => <Text>{v}</Text> },
    { title: '风险等级', dataIndex: 'risk', width: 95, render: r => <Tag color={r.color}>{r.label}</Tag> },
    { title: '操作时间', dataIndex: 'modified_at', width: 170, render: v => fmtDate(v) },
    { title: 'IP', dataIndex: 'ip', width: 130, render: v => v || '-' },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={campaign.name}
        subtitle={`演习周期：${fmtDate(campaign.launch_date)} ~ ${fmtDate(campaign.send_by)}　|　报告生成于 ${fmtDate(report.generated_at)}`}
        onBack={() => navigate('/reports')}
        extra={
          <Button type="primary" icon={<FileExcelOutlined />} loading={exporting} onClick={handleExport}>
            导出 Excel 报告
          </Button>
        }
      />

      {unmatched_count > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<InfoCircleOutlined />}
          message={`有 ${unmatched_count} 名目标未匹配到员工组织架构数据，建议在「员工数据」页完善导入后再复核`}
          style={{ marginBottom: 16 }}
        />
      )}

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard title="总目标" value={stats.total} icon={<TeamOutlined />} tone="neutral" />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard title="已发送" value={stats.sent} icon={<SendOutlined />} tone="blue" />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard title="开信率" value={fmtRate(stats.open_rate)} subText={`${stats.opened} 人`} icon={<MailOutlined />} tone="cyan" />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="点击率"
            value={fmtRate(stats.click_rate)}
            subText={`${stats.clicked} 人`}
            icon={<LinkOutlined />}
            tone="orange"
            valueColor={stats.click_rate > 0.1 ? '#fa8c16' : undefined}
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard
            title="提交率"
            value={fmtRate(stats.submit_rate)}
            subText={`${stats.submitted} 人`}
            icon={<WarningOutlined />}
            tone="red"
            valueColor={stats.submit_rate > 0.05 ? '#ff4d4f' : undefined}
          />
        </Col>
        <Col xs={12} sm={8} xl={4}>
          <MetricCard title="举报率" value={fmtRate(stats.report_rate)} subText={`${stats.reported} 人`} icon={<SafetyCertificateOutlined />} tone="green" />
        </Col>
      </Row>

      <Card className="sp-card" title="风险等级分布" style={{ marginBottom: 20 }}>
        <RiskBar employees={report.employees} />
      </Card>

      <Card className="sp-card" title="部门汇总（按提交率排序）" style={{ marginBottom: 20 }}>
        <Table
          rowKey="key"
          dataSource={deptTree}
          columns={deptColumns}
          size="small"
          pagination={false}
          expandable={{ defaultExpandedRowKeys: deptTree.map(d => d.key) }}
          scroll={{ x: 700 }}
          rowClassName={r => (r.submit_rate > 0.2 ? 'sp-row-danger' : '')}
        />
      </Card>

      <Card
        className="sp-card"
        title={`个人明细（${filteredEmployees.length} / ${report.employees.length} 人）`}
        extra={
          <Space wrap size={8}>
            <Select
              placeholder="按风险筛选"
              allowClear
              style={{ width: 130 }}
              value={riskFilter}
              onChange={setRiskFilter}
              options={Object.entries(RISK_CONFIG).map(([k, v]) => ({
                value: k,
                label: <Tag color={v.color} style={{ marginInlineEnd: 0 }}>{v.label}</Tag>,
              }))}
            />
            <Search
              placeholder="搜索姓名 / 邮箱 / 工号"
              allowClear
              style={{ width: 220 }}
              onSearch={setSearchText}
              onChange={e => !e.target.value && setSearchText('')}
            />
          </Space>
        }
      >
        <Table
          rowKey="email"
          dataSource={filteredEmployees}
          columns={empColumns}
          size="small"
          pagination={{ pageSize: 50, showTotal: t => `共 ${t} 人`, showSizeChanger: false }}
          scroll={{ x: 1200 }}
        />
      </Card>
    </div>
  )
}
