import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Row, Col, Card, Table, Typography, Button, Space, Progress, Input, Select, Empty, Skeleton,
} from 'antd'
import {
  TeamOutlined, SendOutlined, MailOutlined, LinkOutlined, WarningOutlined,
  RocketOutlined, ReloadOutlined, BarChartOutlined, EyeOutlined,
} from '@ant-design/icons'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid,
} from 'recharts'
import { getCampaigns, getCampaignStats } from '../api/api'
import PageHeader from '../components/common/PageHeader'
import MetricCard from '../components/common/MetricCard'
import { CampaignStatusTag, CAMPAIGN_STATUS_MAP } from '../components/common/StatusBadge'
import { useI18n } from '../i18n'

const { Text } = Typography

function fmtRate(a, b) {
  return b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '0.0%'
}

/**
 * 仪表盘总览页（支持中英文双语）
 */
export default function Dashboard() {
  const navigate = useNavigate()
  const { t, isEn } = useI18n()
  const [campaigns, setCampaigns] = useState([])
  const [statMap, setStatMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState(undefined)

  const loadData = async () => {
    setLoading(true)
    try {
      const r = await getCampaigns()
      const all = r.data || []
      setCampaigns(all)
      const entries = await Promise.all(
        all.map(c =>
          getCampaignStats(c.id)
            .then(s => [c.id, s.data])
            .catch(() => [c.id, {}])
        )
      )
      setStatMap(Object.fromEntries(entries))
    } catch {
      // 忽略异常
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const totals = useMemo(
    () =>
      Object.values(statMap).reduce(
        (acc, s) => ({
          total: acc.total + (s.total || 0),
          sent: acc.sent + (s.sent || 0),
          opened: acc.opened + (s.opened || 0),
          clicked: acc.clicked + (s.clicked || 0),
          submitted: acc.submitted + (s.submitted || 0),
        }),
        { total: 0, sent: 0, opened: 0, clicked: 0, submitted: 0 }
      ),
    [statMap]
  )

  const seriesSent = t('dashboard.seriesSent')
  const seriesOpened = t('dashboard.seriesOpened')
  const seriesClicked = t('dashboard.seriesClicked')
  const seriesSubmitted = t('dashboard.seriesSubmitted')

  const chartData = useMemo(
    () =>
      campaigns.slice(0, 12).map(c => {
        const s = statMap[c.id] || {}
        return {
          name: c.name.length > 10 ? `${c.name.slice(0, 10)}…` : c.name,
          fullName: c.name,
          [seriesSent]: s.sent || 0,
          [seriesOpened]: s.opened || 0,
          [seriesClicked]: s.clicked || 0,
          [seriesSubmitted]: s.submitted || 0,
        }
      }),
    [campaigns, statMap, seriesSent, seriesOpened, seriesClicked, seriesSubmitted]
  )

  const filteredCampaigns = useMemo(
    () =>
      campaigns.filter(c => {
        if (statusFilter && c.status !== statusFilter) return false
        if (searchText && !c.name.toLowerCase().includes(searchText.toLowerCase())) return false
        return true
      }),
    [campaigns, statusFilter, searchText]
  )

  const funnelSteps = [
    { label: t('dashboard.sentEmails'), count: totals.sent, base: totals.total, color: '#1677ff' },
    { label: t('dashboard.opened'), count: totals.opened, base: totals.sent, color: '#13c2c2' },
    { label: t('dashboard.clicked'), count: totals.clicked, base: totals.sent, color: '#fa8c16' },
    { label: t('dashboard.submitted'), count: totals.submitted, base: totals.sent, color: '#ff4d4f' },
  ]

  const columns = [
    {
      title: t('dashboard.colName'),
      dataIndex: 'name',
      key: 'name',
      render: (name, r) => (
        <a onClick={() => navigate(`/campaigns/${r.id}`)} style={{ fontWeight: 500 }}>
          {name}
        </a>
      ),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: s => <CampaignStatusTag status={s} />,
    },
    {
      title: t('dashboard.colProgress'),
      key: 'sent',
      width: 130,
      render: (_, r) => {
        const s = statMap[r.id]
        return s ? `${s.sent || 0} / ${s.total || 0}` : '-'
      },
    },
    {
      title: t('dashboard.colOpenRate'),
      key: 'open_rate',
      width: 100,
      render: (_, r) => {
        const s = statMap[r.id]
        return s && s.sent > 0 ? fmtRate(s.opened || 0, s.sent) : '-'
      },
    },
    {
      title: t('dashboard.colClickRate'),
      key: 'click_rate',
      width: 100,
      render: (_, r) => {
        const s = statMap[r.id]
        if (!s || !s.sent) return '-'
        const pct = ((s.clicked || 0) / s.sent) * 100
        return (
          <Text style={{ color: pct > 15 ? '#fa8c16' : undefined, fontWeight: pct > 15 ? 600 : 400 }}>
            {pct.toFixed(1)}%
          </Text>
        )
      },
    },
    {
      title: t('dashboard.colSubmitRate'),
      key: 'submit_rate',
      width: 100,
      render: (_, r) => {
        const s = statMap[r.id]
        if (!s || !s.sent) return '-'
        const pct = ((s.submitted || 0) / s.sent) * 100
        return (
          <Text style={{ color: pct > 5 ? '#ff4d4f' : undefined, fontWeight: pct > 5 ? 600 : 400 }}>
            {pct.toFixed(1)}%
          </Text>
        )
      },
    },
    {
      title: t('common.actions'),
      key: 'actions',
      width: 160,
      render: (_, r) => (
        <Space size={4}>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => navigate(`/campaigns/${r.id}`)}>
            {t('common.detail')}
          </Button>
          <Button type="link" size="small" icon={<BarChartOutlined />} onClick={() => navigate(`/reports/campaign/${r.id}`)}>
            {t('common.report')}
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle', { count: campaigns.length })}
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadData} loading={loading}>
              {t('common.refresh')}
            </Button>
            <Button type="primary" icon={<RocketOutlined />} onClick={() => navigate('/quick-launch')}>
              {t('dashboard.launchBtn')}
            </Button>
          </>
        }
      />

      <div className="sp-kpi-grid-5">
        <MetricCard
          title={t('dashboard.totalTargets')}
          value={totals.total}
          subText={t('dashboard.coverCampaigns', { count: campaigns.length })}
          icon={<TeamOutlined />}
          tone="neutral"
        />
        <MetricCard
          title={t('dashboard.sentEmails')}
          value={totals.sent}
          subText={t('dashboard.deliveryShare', { rate: fmtRate(totals.sent, totals.total) })}
          icon={<SendOutlined />}
          tone="blue"
        />
        <MetricCard
          title={t('dashboard.opened')}
          value={totals.opened}
          subText={t('dashboard.openRate', { rate: fmtRate(totals.opened, totals.sent) })}
          icon={<MailOutlined />}
          tone="cyan"
        />
        <MetricCard
          title={t('dashboard.clicked')}
          value={totals.clicked}
          subText={t('dashboard.clickRate', { rate: fmtRate(totals.clicked, totals.sent) })}
          icon={<LinkOutlined />}
          tone="orange"
          valueColor={totals.clicked > 0 ? '#fa8c16' : undefined}
        />
        <MetricCard
          title={t('dashboard.submitted')}
          value={totals.submitted}
          subText={t('dashboard.submitRate', { rate: fmtRate(totals.submitted, totals.sent) })}
          icon={<WarningOutlined />}
          tone="red"
          valueColor={totals.submitted > 0 ? '#ff4d4f' : undefined}
        />
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} lg={16}>
          <Card
            className="sp-card"
            title={t('dashboard.chartTitle')}
            extra={<Text type="secondary" style={{ fontSize: 12 }}>{t('dashboard.recent12')}</Text>}
            style={{ height: '100%' }}
          >
            {loading ? (
              <Skeleton active paragraph={{ rows: 5 }} />
            ) : chartData.length === 0 ? (
              <Empty description={t('common.empty')} style={{ padding: '32px 0' }} />
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f2f5" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#595959' }} axisLine={{ stroke: '#eef0f4' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#8c8c8c' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid #eef0f4',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                    }}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName || ''}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey={seriesSent} fill="#1677ff" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey={seriesOpened} fill="#13c2c2" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey={seriesClicked} fill="#fa8c16" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey={seriesSubmitted} fill="#ff4d4f" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <Card className="sp-card" title={t('dashboard.funnelTitle')} style={{ height: '100%' }}>
            {loading ? (
              <Skeleton active paragraph={{ rows: 5 }} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 4 }}>
                {funnelSteps.map(step => {
                  const pct = step.base > 0 ? Number(((step.count / step.base) * 100).toFixed(1)) : 0
                  return (
                    <div key={step.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={{ fontSize: 13, fontWeight: 500 }}>{step.label}</Text>
                        <Text className="sp-tabular" style={{ fontSize: 13 }}>
                          <span style={{ fontWeight: 600 }}>{step.count}</span>
                          <span style={{ color: '#8c8c8c', marginLeft: 6 }}>({pct}%)</span>
                        </Text>
                      </div>
                      <Progress
                        percent={pct}
                        showInfo={false}
                        strokeColor={step.color}
                        trailColor="#f0f2f5"
                        size={['100%', 8]}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Card
        className="sp-card"
        title={t('dashboard.allCampaigns')}
        extra={
          <Space wrap size={8}>
            <Input.Search
              placeholder={t('dashboard.searchPlaceholder')}
              allowClear
              style={{ width: 200 }}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
            <Select
              allowClear
              placeholder={t('dashboard.filterStatus')}
              style={{ width: 140 }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={Object.entries(CAMPAIGN_STATUS_MAP).map(([value, cfg]) => ({
                value,
                label: isEn ? cfg.en : cfg.label,
              }))}
            />
          </Space>
        }
      >
        <Table
          rowKey="id"
          loading={loading}
          dataSource={filteredCampaigns}
          columns={columns}
          scroll={{ x: 820 }}
          pagination={{ pageSize: 10, showTotal: count => t('common.totalItems', { count }) }}
        />
      </Card>
    </div>
  )
}
