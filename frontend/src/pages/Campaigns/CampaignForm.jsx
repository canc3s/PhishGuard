import React, { useEffect, useState } from 'react'
import { Modal, Form, Input, Select, DatePicker, TimePicker, message, Row, Col, Divider } from 'antd'
import dayjs from 'dayjs'
import { getTemplates, getLandingPages, getSendingProfiles, getGroups, createCampaign, updateCampaign } from '../../api/api'

const WEEKDAY_OPTIONS = [
  { label: '周一', value: '1' }, { label: '周二', value: '2' }, { label: '周三', value: '3' },
  { label: '周四', value: '4' }, { label: '周五', value: '5' }, { label: '周六', value: '6' }, { label: '周日', value: '7' },
]

/**
 * 新建/编辑演习活动弹窗表单
 * 采用双列栅格分组布局，将基础资产配置与投递排期清晰分隔。
 */
export default function CampaignForm({ open, editItem, onClose, onSaved }) {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [templates, setTemplates] = useState([])
  const [pages, setPages] = useState([])
  const [profiles, setProfiles] = useState([])
  const [groups, setGroups] = useState([])

  useEffect(() => {
    getTemplates().then(r => setTemplates(r.data))
    getLandingPages().then(r => setPages(r.data))
    getSendingProfiles().then(r => setProfiles(r.data))
    getGroups().then(r => setGroups(r.data))
  }, [])

  useEffect(() => {
    if (open) {
      if (editItem) {
        form.setFieldsValue({
          ...editItem,
          launch_date: editItem.launch_date ? dayjs(editItem.launch_date) : null,
          send_by: editItem.send_by ? dayjs(editItem.send_by) : null,
          send_window_start: editItem.send_window_start ? dayjs(editItem.send_window_start, 'HH:mm:ss') : null,
          send_window_end: editItem.send_window_end ? dayjs(editItem.send_window_end, 'HH:mm:ss') : null,
          send_weekdays: editItem.send_weekdays ? editItem.send_weekdays.split(',') : ['1', '2', '3', '4', '5'],
        })
      } else {
        form.resetFields()
        form.setFieldsValue({ send_weekdays: ['1', '2', '3', '4', '5'] })
      }
    }
  }, [open, editItem])

  const onOk = async () => {
    const values = await form.validateFields()
    const payload = {
      ...values,
      launch_date: values.launch_date?.format('YYYY-MM-DDTHH:mm:ss'),
      send_by: values.send_by?.format('YYYY-MM-DDTHH:mm:ss'),
      send_window_start: values.send_window_start?.format('HH:mm:ss'),
      send_window_end: values.send_window_end?.format('HH:mm:ss'),
      send_weekdays: (values.send_weekdays || []).join(','),
    }
    setSaving(true)
    try {
      if (editItem) {
        await updateCampaign(editItem.id, payload)
      } else {
        await createCampaign(payload)
      }
      message.success('保存成功')
      onSaved()
    } catch (e) {
      message.error(e.response?.data?.detail || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editItem ? '编辑演习活动' : '新建演习活动'}
      open={open}
      onCancel={onClose}
      onOk={onOk}
      confirmLoading={saving}
      width={680}
      okText="保存"
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item name="name" label="活动名称" rules={[{ required: true, message: '请输入活动名称' }]}>
          <Input placeholder="例如：2026 Q2 全员邮件安全意识演习" />
        </Form.Item>

        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item name="template_id" label="邮件模板" rules={[{ required: true, message: '请选择邮件模板' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="选择邮件模板"
                options={templates.map(t => ({ value: t.id, label: t.name }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="landing_page_id" label="落地页">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="可选：选择落地页"
                options={pages.map(p => ({ value: p.id, label: p.name }))}
              />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item name="sending_profile_id" label="SMTP 发件配置" rules={[{ required: true, message: '请选择 SMTP 配置' }]}>
              <Select
                placeholder="选择 SMTP 发件配置"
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
                options={groups.map(g => ({ value: g.id, label: `${g.name} (${g.target_count} 人)` }))}
              />
            </Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" orientationMargin={0} style={{ fontSize: 13, color: '#8c8c8c', margin: '8px 0 16px' }}>
          投递排期设置
        </Divider>

        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item name="launch_date" label="开始发送时间">
              <DatePicker showTime style={{ width: '100%' }} placeholder="留空则启动后立即发送" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="send_by" label="发送截止时间">
              <DatePicker showTime style={{ width: '100%' }} placeholder="留空则不限截止时间" />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item label="每日发送窗口" style={{ marginBottom: 0 }}>
              <Row gutter={8} align="middle">
                <Col span={11}>
                  <Form.Item name="send_window_start">
                    <TimePicker format="HH:mm" placeholder="09:00" style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
                <Col span={2} style={{ textAlign: 'center', marginBottom: 24, color: '#8c8c8c' }}>~</Col>
                <Col span={11}>
                  <Form.Item name="send_window_end">
                    <TimePicker format="HH:mm" placeholder="18:00" style={{ width: '100%' }} />
                  </Form.Item>
                </Col>
              </Row>
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="send_weekdays" label="发送星期">
              <Select mode="multiple" options={WEEKDAY_OPTIONS} maxTagCount="responsive" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
