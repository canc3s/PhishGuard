import React from 'react'
import { Badge, Tag } from 'antd'
import { useI18n } from '../../i18n'

/**
 * 演习活动状态颜色映射
 */
export const CAMPAIGN_STATUS_MAP = {
  draft: { label: '草稿', en: 'Draft', color: 'default', badge: 'default' },
  scheduled: { label: '已排程', en: 'Scheduled', color: 'processing', badge: 'processing' },
  running: { label: '进行中', en: 'Running', color: 'blue', badge: 'processing' },
  paused: { label: '已暂停', en: 'Paused', color: 'warning', badge: 'warning' },
  completed: { label: '已完成', en: 'Completed', color: 'success', badge: 'success' },
}

/**
 * 目标事件/结果状态映射
 */
export const RESULT_STATUS_MAP = {
  Scheduled: { label: '已排程', en: 'Scheduled', color: 'default' },
  Sending: { label: '发送中', en: 'Sending', color: 'processing' },
  'Email Sent': { label: '已发送', en: 'Sent', color: 'blue' },
  'Email Opened': { label: '已开信', en: 'Opened', color: 'cyan' },
  'Clicked Link': { label: '已点击', en: 'Clicked', color: 'orange' },
  'Submitted Data': { label: '已提交', en: 'Submitted', color: 'red' },
  Reported: { label: '已举报', en: 'Reported', color: 'green' },
  Error: { label: '发送失败', en: 'Error', color: 'error' },
}

/**
 * 邮箱采集任务状态映射
 */
export const HARVEST_STATUS_MAP = {
  pending: { label: '等待中', en: 'Pending', badge: 'default' },
  running: { label: '采集中', en: 'Running', badge: 'processing' },
  done: { label: '已完成', en: 'Done', badge: 'success' },
  failed: { label: '失败', en: 'Failed', badge: 'error' },
}

/**
 * 演习活动状态标签（自动适配中英文）
 */
export function CampaignStatusTag({ status }) {
  const { isEn } = useI18n()
  const cfg = CAMPAIGN_STATUS_MAP[status]
  const text = cfg ? (isEn ? cfg.en : cfg.label) : status || '-'
  return <Tag color={cfg?.color || 'default'} style={{ marginInlineEnd: 0 }}>{text}</Tag>
}

/**
 * 目标事件/结果状态标签（自动适配中英文）
 */
export function ResultStatusTag({ status }) {
  const { isEn } = useI18n()
  const cfg = RESULT_STATUS_MAP[status]
  const text = cfg ? (isEn ? cfg.en : cfg.label) : status || '-'
  return <Tag color={cfg?.color || 'default'} style={{ marginInlineEnd: 0 }}>{text}</Tag>
}

/**
 * 邮箱采集任务状态徽标（自动适配中英文）
 */
export function HarvestStatusBadge({ status }) {
  const { isEn } = useI18n()
  const cfg = HARVEST_STATUS_MAP[status]
  const text = cfg ? (isEn ? cfg.en : cfg.label) : status || '-'
  return <Badge status={cfg?.badge || 'default'} text={text} />
}
