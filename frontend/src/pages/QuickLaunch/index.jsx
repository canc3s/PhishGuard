import React, { useEffect, useState } from 'react'
import {
  Steps, Button, Form, Input, Select, DatePicker, TimePicker,
  Typography, message, Spin, Tabs, Alert, Space, Card, Result, Table, Tag, Checkbox, Row, Col,
} from 'antd'
import {
  RocketOutlined, RobotOutlined, LeftOutlined, CheckCircleOutlined,
  HistoryOutlined, SyncOutlined, WarningOutlined, EditOutlined, SendOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import { getSendingProfiles, getGroups, aiPreview, quickLaunch, getQuickLaunchHistory } from '../../api/api'
import { fmtDate } from '../../utils/date'
import PageHeader from '../../components/common/PageHeader'
import { useI18n } from '../../i18n'

const { Text } = Typography
const WEEKDAY_OPTIONS = [
  { label: '周一', value: '1' }, { label: '周二', value: '2' }, { label: '周三', value: '3' },
  { label: '周四', value: '4' }, { label: '周五', value: '5' },
  { label: '周六', value: '6' }, { label: '周日', value: '7' },
]

const COLLECT_FIELD_OPTIONS = [
  { label: '账号', value: 'username' },
  { label: '密码', value: 'password' },
  { label: '邮箱', value: 'email' },
  { label: '姓名', value: 'name' },
  { label: '工号', value: 'emp_id' },
  { label: '手机号', value: 'phone' },
  { label: '银行卡号', value: 'bank_card' },
]

/**
 * 一键演练向导页
 * 通过三步向导完成场景描述、AI 内容生成与预览微调、投递排期与发起。
 */
export default function QuickLaunch() {
  const { tr } = useI18n()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [profiles, setProfiles] = useState([])
  const [groups, setGroups] = useState([])
  const [generating, setGenerating] = useState(false)
  const [refining, setRefining] = useState(false)
  const [refinePrompt, setRefinePrompt] = useState('')
  const [launching, setLaunching] = useState(false)
  const [preview, setPreview] = useState(null)
  const [result, setResult] = useState(null)
  const [step1Values, setStep1Values] = useState({})
  const [history, setHistory] = useState([])
  const [step1Form] = Form.useForm()
  const [step3Form] = Form.useForm()

  const loadHistory = () => getQuickLaunchHistory().then(r => setHistory(r.data || [])).catch(() => {})

  useEffect(() => {
    getSendingProfiles().then(r => setProfiles(r.data || []))
    getGroups().then(r => setGroups(r.data || []))
    loadHistory()
  }, [])

  const onGenerate = async () => {
    const values = await step1Form.validateFields()
    setStep1Values(values)
    setGenerating(true)
    try {
      const { data } = await aiPreview({
        prompt: values.prompt,
        collect_fields: values.collect_fields || ['username', 'password'],
      })
      setPreview(data)
      setStep(1)
    } catch (e) {
      message.error(`AI 生成失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setGenerating(false)
    }
  }

  const onRefine = async () => {
    if (!refinePrompt.trim()) return
    setRefining(true)
    try {
      const { data } = await aiPreview({
        prompt: step1Values.prompt,
        refine_prompt: refinePrompt,
        current_template_html: preview.template_html,
        current_landing_html: preview.landing_page_html,
        collect_fields: step1Values.collect_fields || ['username', 'password'],
      })
      setPreview(data)
      setRefinePrompt('')
      message.success('内容已根据要求更新')
    } catch (e) {
      message.error(`调整失败：${e?.response?.data?.detail || e.message}`)
    } finally {
      setRefining(false)
    }
  }

  const onLaunch = async () => {
    const timing = await step3Form.validateFields()
    const basics = step1Values
    setLaunching(true)
    try {
      const { data } = await quickLaunch({
        name: basics.name,
        prompt: basics.prompt || '',
        sending_profile_id: basics.sending_profile_id,
        target_group_id: basics.target_group_id,
        launch_date: timing.launch_date?.format('YYYY-MM-DDTHH:mm:ss') || null,
        send_by: timing.send_by?.format('YYYY-MM-DDTHH:mm:ss') || null,
        send_window_start: timing.send_window_start?.format('HH:mm:ss') || null,
        send_window_end: timing.send_window_end?.format('HH:mm:ss') || null,
        send_weekdays: (timing.send_weekdays || ['1', '2', '3', '4', '5']).join(','),
        template_name: preview.template_name,
        template_subject: preview.template_subject,
        template_html: preview.template_html,
        template_text: preview.template_text,
        landing_page_name: preview.landing_page_name,
        landing_page_html: preview.landing_page_html,
        landing_page_redirect_url: preview.landing_page_redirect_url,
      })
      setResult(data)
      setStep(3)
      loadHistory()
    } catch (e) {
      const detail = e?.response?.data?.detail
      let msg
      if (Array.isArray(detail)) {
        msg = detail.map(d => `${d.loc?.slice(-1)[0]}: ${d.msg}`).join('；')
      } else {
        msg = detail || e.message || String(e)
      }
      message.error(`发起失败：${msg}`, 8)
    } finally {
      setLaunching(false)
    }
  }

  if (step === 3 && result) {
    return (
      <div className="sp-page-narrow" style={{ marginTop: 24 }}>
        <Card className="sp-card">
          <Result
            status="success"
            title="演习活动已成功发起"
            subTitle={`活动 ID：#${result.campaign_id}，邮件将按照所配置的排期窗口错峰投递。`}
            extra={[
              <Button type="primary" key="view" onClick={() => navigate(`/campaigns/${result.campaign_id}`)}>
                查看活动详情
              </Button>,
              <Button key="list" onClick={() => navigate('/campaigns')}>
                返回活动列表
              </Button>,
              <Button
                key="again"
                onClick={() => {
                  setStep(0)
                  setResult(null)
                  setPreview(null)
                }}
              >
                继续发起新演习
              </Button>,
            ]}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="sp-page-narrow">
      <PageHeader
        title={tr('一键发起演习', 'Quick Launch Wizard')}
        subtitle={tr('通过自然语言描述安全演习主题，由 AI 自动生成配套邮件模板与落地页并一键排期', 'Describe a simulation scenario in plain language and let AI generate the email template and landing page')}
      />

      <Card className="sp-card" style={{ marginBottom: 20 }} styles={{ body: { padding: '20px 28px' } }}>
        <Steps
          current={step}
          items={[
            { title: '场景描述', description: '填写目标与主题', icon: <EditOutlined /> },
            { title: 'AI 生成预览', description: '检查并微调内容', icon: <RobotOutlined /> },
            { title: '投递设置', description: '配置排期并启动', icon: <SendOutlined /> },
          ]}
        />
      </Card>

      {/* 步骤 0：基础信息与场景描述 */}
      {step === 0 && (
        <Card className="sp-card">
          <Form form={step1Form} layout="vertical">
            <Form.Item name="name" label="活动名称" rules={[{ required: true, message: '请填写活动名称' }]}>
              <Input placeholder="例如：2026 Q2 IT 密码安全提醒演练" size="large" />
            </Form.Item>

            <Row gutter={16}>
              <Col xs={24} sm={12}>
                <Form.Item name="sending_profile_id" label="SMTP 发件配置" rules={[{ required: true, message: '请选择发件配置' }]}>
                  <Select
                    placeholder="选择发件配置"
                    options={profiles.map(p => ({ value: p.id, label: p.name }))}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="target_group_id" label="目标群组" rules={[{ required: true, message: '请选择目标群组' }]}>
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="选择目标群组"
                    options={groups.map(g => ({ value: g.id, label: `${g.name}（${g.target_count} 人）` }))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item
              name="prompt"
              label="演习场景描述"
              rules={[{ required: true, message: '请描述演习场景' }]}
              extra="AI 将根据场景描述同步生成配套邮件模板与交互落地页，描述越具体效果越贴近真实演习"
            >
              <Input.TextArea
                rows={4}
                placeholder="例如：模拟企业 IT 服务台发送年度账号安全合规检查通知，引导员工点击链接验证内网账号状态"
              />
            </Form.Item>

            <Form.Item
              name="collect_fields"
              label="落地页表单字段"
              initialValue={['username', 'password']}
              extra="AI 将依据所选字段生成演习落地页表单"
            >
              <div style={{ padding: '12px 16px', background: '#fafafa', borderRadius: 8, border: '1px solid #f0f2f5' }}>
                <Checkbox.Group options={COLLECT_FIELD_OPTIONS} />
              </div>
            </Form.Item>
          </Form>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <Button
              type="primary"
              size="large"
              icon={<RobotOutlined />}
              loading={generating}
              onClick={onGenerate}
            >
              AI 生成演习内容
            </Button>
          </div>
        </Card>
      )}

      {/* 步骤 1：AI 生成结果预览与微调 */}
      {step === 1 && preview && (
        <div>
          <Alert
            type="info"
            showIcon
            message="以下邮件模板与落地页由 AI 自动生成，可直接手动编辑源码或使用下方指令继续微调。"
            style={{ marginBottom: 16 }}
          />
          {preview.validation_notes?.length > 0 && (
            <Alert
              type="warning"
              showIcon
              icon={<WarningOutlined />}
              message="AI 自检发现以下问题（已自动修正落地页）"
              description={
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {preview.validation_notes.map((note, i) => <li key={i}>{note}</li>)}
                </ul>
              }
              style={{ marginBottom: 16 }}
            />
          )}

          <Card className="sp-card" style={{ marginBottom: 16 }}>
            <Tabs
              defaultActiveKey="email"
              items={[
                {
                  key: 'email',
                  label: '邮件模板',
                  children: (
                    <Row gutter={16}>
                      <Col xs={24} lg={12}>
                        <Form layout="vertical">
                          <Form.Item label="模板名称">
                            <Input
                              value={preview.template_name}
                              onChange={e => setPreview(p => ({ ...p, template_name: e.target.value }))}
                            />
                          </Form.Item>
                          <Form.Item label="邮件主题">
                            <Input
                              value={preview.template_subject}
                              onChange={e => setPreview(p => ({ ...p, template_subject: e.target.value }))}
                            />
                          </Form.Item>
                          <Form.Item label="HTML 正文" style={{ marginBottom: 0 }}>
                            <Input.TextArea
                              rows={16}
                              style={{ fontFamily: 'monospace', fontSize: 12 }}
                              value={preview.template_html}
                              onChange={e => setPreview(p => ({ ...p, template_html: e.target.value }))}
                            />
                          </Form.Item>
                        </Form>
                      </Col>
                      <Col xs={24} lg={12}>
                        <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>邮件效果预览</Text>
                        <div className="sp-browser-frame">
                          <div className="sp-browser-bar">
                            <span className="sp-browser-dots"><span /><span /><span /></span>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {preview.template_subject || '邮件预览'}
                            </span>
                          </div>
                          <iframe
                            srcDoc={preview.template_html}
                            sandbox="allow-same-origin"
                            style={{ width: '100%', height: 472, border: 'none', display: 'block' }}
                            title="email-preview"
                          />
                        </div>
                      </Col>
                    </Row>
                  ),
                },
                {
                  key: 'landing',
                  label: '落地页',
                  children: (
                    <Row gutter={16}>
                      <Col xs={24} lg={12}>
                        <Form layout="vertical">
                          <Form.Item label="落地页名称">
                            <Input
                              value={preview.landing_page_name}
                              onChange={e => setPreview(p => ({ ...p, landing_page_name: e.target.value }))}
                            />
                          </Form.Item>
                          <Form.Item label="提交后跳转 URL">
                            <Input
                              value={preview.landing_page_redirect_url}
                              onChange={e => setPreview(p => ({ ...p, landing_page_redirect_url: e.target.value }))}
                            />
                          </Form.Item>
                          <Form.Item label="HTML 源码" style={{ marginBottom: 0 }}>
                            <Input.TextArea
                              rows={16}
                              style={{ fontFamily: 'monospace', fontSize: 12 }}
                              value={preview.landing_page_html}
                              onChange={e => setPreview(p => ({ ...p, landing_page_html: e.target.value }))}
                            />
                          </Form.Item>
                        </Form>
                      </Col>
                      <Col xs={24} lg={12}>
                        <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>落地页效果预览</Text>
                        <div className="sp-browser-frame">
                          <div className="sp-browser-bar">
                            <span className="sp-browser-dots"><span /><span /><span /></span>
                            <span>{preview.landing_page_name || '落地页预览'}</span>
                          </div>
                          <iframe
                            srcDoc={preview.landing_page_html}
                            sandbox="allow-same-origin"
                            style={{ width: '100%', height: 500, border: 'none', display: 'block' }}
                            title="landing-preview"
                          />
                        </div>
                      </Col>
                    </Row>
                  ),
                },
              ]}
            />
          </Card>

          <Card
            className="sp-card"
            size="small"
            style={{ marginBottom: 16 }}
            title={<Space><SyncOutlined />继续让 AI 微调</Space>}
          >
            <Space.Compact style={{ width: '100%' }}>
              <Input.TextArea
                rows={2}
                value={refinePrompt}
                onChange={e => setRefinePrompt(e.target.value)}
                placeholder="描述调整需求，例如：语气更正式、落地页改为企业统一认证门户风格…"
                style={{ flex: 1 }}
              />
              <Button
                type="default"
                icon={<RobotOutlined />}
                loading={refining}
                onClick={onRefine}
                style={{ height: 'auto', alignSelf: 'stretch' }}
              >
                重新生成
              </Button>
            </Space.Compact>
          </Card>

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button icon={<LeftOutlined />} onClick={() => setStep(0)}>上一步</Button>
            <Button type="primary" onClick={() => setStep(2)}>下一步：配置投递</Button>
          </div>
        </div>
      )}

      {/* 步骤 2：投递设置 */}
      {step === 2 && (
        <Card className="sp-card">
          <Form
            form={step3Form}
            layout="vertical"
            initialValues={{
              send_weekdays: ['1', '2', '3', '4', '5'],
              launch_date: dayjs(),
              send_by: dayjs().add(3, 'hour'),
            }}
          >
            <Row gutter={16}>
              <Col xs={24} sm={12}>
                <Form.Item name="launch_date" label="开始发送时间" extra="留空则立即开始">
                  <DatePicker showTime style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="send_by" label="发送截止时间" extra="留空则不限截止，所有目标发完为止">
                  <DatePicker showTime style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} sm={12}>
                <Form.Item label="每日发送窗口">
                  <Space>
                    <Form.Item name="send_window_start" noStyle>
                      <TimePicker format="HH:mm" placeholder="09:00" />
                    </Form.Item>
                    <span style={{ color: '#8c8c8c' }}>~</span>
                    <Form.Item name="send_window_end" noStyle>
                      <TimePicker format="HH:mm" placeholder="18:00" />
                    </Form.Item>
                  </Space>
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="send_weekdays" label="发送星期">
                  <Select mode="multiple" options={WEEKDAY_OPTIONS} />
                </Form.Item>
              </Col>
            </Row>
          </Form>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
            <Button icon={<LeftOutlined />} onClick={() => setStep(1)}>上一步</Button>
            <Button
              type="primary"
              size="large"
              icon={<RocketOutlined />}
              loading={launching}
              onClick={onLaunch}
            >
              确认发起演习
            </Button>
          </div>
        </Card>
      )}

      {/* AI 生成全屏加载遮罩 */}
      {generating && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <Card style={{ textAlign: 'center', padding: '12px 24px', borderRadius: 12 }}>
            <Spin size="large" />
            <div style={{ marginTop: 16, fontSize: 15, fontWeight: 500 }}>
              AI 正在生成邮件模板与落地页，请稍候…
            </div>
          </Card>
        </div>
      )}

      {/* 最近发起历史 */}
      {history.length > 0 && step === 0 && (
        <Card
          className="sp-card"
          title={<Space><HistoryOutlined />最近发起记录</Space>}
          style={{ marginTop: 20 }}
          size="small"
        >
          <Table
            rowKey="id"
            dataSource={history}
            size="small"
            pagination={false}
            columns={[
              {
                title: '活动名称',
                dataIndex: 'campaign_name',
                render: (v, r) =>
                  r.campaign_id ? (
                    <a onClick={() => navigate(`/campaigns/${r.campaign_id}`)} style={{ fontWeight: 500 }}>
                      {v}
                    </a>
                  ) : (
                    v
                  ),
              },
              { title: '场景描述', dataIndex: 'prompt', ellipsis: true },
              { title: '发起时间', dataIndex: 'created_at', width: 170, render: v => fmtDate(v) },
              {
                title: '状态',
                width: 90,
                render: (_, r) =>
                  r.campaign_id ? <Tag color="green">已发起</Tag> : <Tag color="default">已删除</Tag>,
              },
            ]}
          />
        </Card>
      )}
    </div>
  )
}
