import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Empty, Input, Select, Spin, Table } from 'antd'
import { BarChartOutlined, ReloadOutlined } from '@ant-design/icons'
import { getCampaigns } from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { CampaignStatusTag, CAMPAIGN_STATUS_MAP } from '../../components/common/StatusBadge'
import { useI18n } from '../../i18n'

/**
 * 演习报告列表页
 * 展示全部可生成与查阅的演习活动报告入口，支持搜索与状态筛选。
 */
export default function ReportsList() {
  const { tr } = useI18n()
  const [campaigns, setCampaigns] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState(undefined)
  const navigate = useNavigate()

  const load = async () => {
    setLoading(true)
    try {
      const r = await getCampaigns()
      setCampaigns(r.data || [])
    } catch {
      // 忽略异常
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const filtered = useMemo(
    () =>
      campaigns.filter(c => {
        if (statusFilter && c.status !== statusFilter) return false
        if (searchText && !c.name?.toLowerCase().includes(searchText.toLowerCase())) return false
        return true
      }),
    [campaigns, statusFilter, searchText]
  )

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    {
      title: '活动名称',
      dataIndex: 'name',
      render: (t, r) => (
        <a onClick={() => navigate(`/reports/campaign/${r.id}`)} style={{ fontWeight: 500 }}>
          {t}
        </a>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: s => <CampaignStatusTag status={s} />,
    },
    { title: '邮件模板', dataIndex: 'template_name', ellipsis: true, render: v => v || '-' },
    {
      title: '开始时间',
      dataIndex: 'launch_date',
      width: 170,
      render: v => fmtDate(v),
    },
    {
      title: '操作',
      width: 120,
      render: (_, r) => (
        <Button
          size="small"
          type="primary"
          ghost
          icon={<BarChartOutlined />}
          onClick={() => navigate(`/reports/campaign/${r.id}`)}
        >
          查看报告
        </Button>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={tr('演习报告', 'Simulation Reports')}
        subtitle={tr('按活动维度查看部门安全意识评估、风险等级分布与个人明细，支持一键导出 Excel', 'Inspect department-level awareness metrics, risk breakdowns, and export Excel reports')}
      />

      <Card className="sp-card">
        <div className="sp-toolbar">
          <div className="sp-toolbar-left">
            <Input.Search
              placeholder="搜索活动名称"
              allowClear
              style={{ width: 240 }}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
            <Select
              allowClear
              placeholder="全部状态"
              style={{ width: 140 }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={Object.entries(CAMPAIGN_STATUS_MAP).map(([value, cfg]) => ({
                value,
                label: cfg.label,
              }))}
            />
          </div>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>
        ) : filtered.length === 0 ? (
          <Empty description="暂无演习活动报告" style={{ padding: '32px 0' }} />
        ) : (
          <Table
            rowKey="id"
            dataSource={filtered}
            columns={columns}
            scroll={{ x: 760 }}
            pagination={{ pageSize: 20, showTotal: t => `共 ${t} 条` }}
          />
        )}
      </Card>
    </div>
  )
}
