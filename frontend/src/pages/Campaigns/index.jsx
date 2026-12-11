import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Table, Button, Space, Popconfirm, message, Card, Input, Select } from 'antd'
import {
  PlusOutlined, RocketOutlined, ReloadOutlined, PlayCircleOutlined,
  ThunderboltOutlined, EditOutlined, DeleteOutlined,
} from '@ant-design/icons'
import { getCampaigns, deleteCampaign, launchCampaign, sendNowCampaign } from '../../api/api'
import CampaignForm from './CampaignForm'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { CampaignStatusTag, CAMPAIGN_STATUS_MAP } from '../../components/common/StatusBadge'
import { useI18n } from '../../i18n'

/**
 * 演习活动管理页（支持中英文双语）
 */
export default function Campaigns() {
  const { t, isEn } = useI18n()
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState(undefined)
  const navigate = useNavigate()

  const load = async () => {
    setLoading(true)
    try {
      const r = await getCampaigns()
      setData(r.data || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const filteredData = useMemo(
    () =>
      data.filter(item => {
        if (statusFilter && item.status !== statusFilter) return false
        if (searchText && !item.name?.toLowerCase().includes(searchText.toLowerCase())) return false
        return true
      }),
    [data, statusFilter, searchText]
  )

  const handleDelete = async id => {
    await deleteCampaign(id)
    message.success(t('common.deletedSuccess'))
    load()
  }

  const handleLaunch = async id => {
    await launchCampaign(id)
    message.success(isEn ? 'Campaign scheduled' : '活动已排程')
    load()
  }

  const handleSendNow = async id => {
    try {
      await sendNowCampaign(id)
      message.success(isEn ? 'Immediate send triggered' : '立即发送已触发')
      load()
    } catch (e) {
      message.error(e.response?.data?.detail || t('common.opFailed'))
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    {
      title: t('dashboard.colName'),
      dataIndex: 'name',
      render: (text, r) => (
        <a onClick={() => navigate(`/campaigns/${r.id}`)} style={{ fontWeight: 500 }}>
          {text}
        </a>
      ),
    },
    {
      title: t('common.status'),
      dataIndex: 'status',
      width: 110,
      render: s => <CampaignStatusTag status={s} />,
    },
    {
      title: t('campaigns.colTemplate'),
      dataIndex: 'template_name',
      ellipsis: true,
      render: (v, r) =>
        v ? (
          <a onClick={() => navigate(`/templates?open=${r.template_id}`)} title={`ID: ${r.template_id}`}>
            {v}
          </a>
        ) : '-',
    },
    {
      title: t('campaigns.colLanding'),
      dataIndex: 'landing_page_name',
      ellipsis: true,
      render: (v, r) =>
        v ? (
          <a onClick={() => navigate(`/landing-pages?open=${r.landing_page_id}`)} title={`ID: ${r.landing_page_id}`}>
            {v}
          </a>
        ) : '-',
    },
    { title: t('campaigns.colStart'), dataIndex: 'launch_date', width: 175, render: v => <span style={{ whiteSpace: 'nowrap' }}>{fmtDate(v)}</span> },
    { title: t('campaigns.colEnd'), dataIndex: 'send_by', width: 175, render: v => <span style={{ whiteSpace: 'nowrap' }}>{fmtDate(v)}</span> },
    {
      title: t('common.actions'),
      width: 310,
      render: (_, r) => (
        <Space size={6}>
          {r.status === 'draft' && (
            <Button size="small" type="primary" icon={<PlayCircleOutlined />} onClick={() => handleLaunch(r.id)}>
              {t('campaigns.start')}
            </Button>
          )}
          {r.status !== 'completed' && (
            <Popconfirm title={t('campaigns.sendNowConfirm')} onConfirm={() => handleSendNow(r.id)}>
              <Button size="small" type="primary" danger icon={<ThunderboltOutlined />}>
                {t('campaigns.sendNow')}
              </Button>
            </Popconfirm>
          )}
          {r.status === 'draft' && (
            <Button
              size="small"
              icon={<EditOutlined />}
              onClick={() => {
                setEditItem(r)
                setOpen(true)
              }}
            >
              {t('common.edit')}
            </Button>
          )}
          <Popconfirm title={t('campaigns.deleteConfirm')} onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="sp-page">
      <PageHeader
        title={t('campaigns.title')}
        subtitle={t('campaigns.subtitle')}
        extra={
          <>
            <Button icon={<RocketOutlined />} onClick={() => navigate('/quick-launch')}>
              {t('campaigns.aiLaunch')}
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditItem(null)
                setOpen(true)
              }}
            >
              {t('campaigns.newCampaign')}
            </Button>
          </>
        }
      />

      <Card className="sp-card">
        <div className="sp-toolbar">
          <div className="sp-toolbar-left">
            <Input.Search
              placeholder={t('dashboard.searchPlaceholder')}
              allowClear
              style={{ width: 240 }}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
            <Select
              allowClear
              placeholder={t('common.allStatus')}
              style={{ width: 140 }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={Object.entries(CAMPAIGN_STATUS_MAP).map(([value, cfg]) => ({
                value,
                label: isEn ? cfg.en : cfg.label,
              }))}
            />
          </div>
          <div className="sp-toolbar-right">
            <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
              {t('common.refresh')}
            </Button>
          </div>
        </div>

        <Table
          rowKey="id"
          loading={loading}
          dataSource={filteredData}
          columns={columns}
          scroll={{ x: 1140 }}
          pagination={{ pageSize: 15, showTotal: count => t('common.totalItems', { count }) }}
        />
      </Card>

      <CampaignForm
        open={open}
        editItem={editItem}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false)
          load()
        }}
      />
    </div>
  )
}
