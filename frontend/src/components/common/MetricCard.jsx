import React from 'react'
import { Card, Typography } from 'antd'

const { Text } = Typography

const TONE_STYLES = {
  blue: { bg: '#e6f4ff', color: '#1677ff' },
  cyan: { bg: '#e6fffb', color: '#13c2c2' },
  orange: { bg: '#fff7e6', color: '#fa8c16' },
  red: { bg: '#fff1f0', color: '#ff4d4f' },
  green: { bg: '#f6ffed', color: '#52c41a' },
  neutral: { bg: '#f5f7fa', color: '#595959' },
}

/**
 * 指标统计卡片组件
 * 采用 Ant Design 5 卡片质感，配合柔和图标徽标与等宽数字，用于仪表盘与详情页核心数据展示。
 *
 * 参数:
 *   title: 指标名称
 *   value: 主数值
 *   suffix: 可选后缀（如 %、人）
 *   subText: 可选底部辅助信息（如转化率或人数）
 *   icon: 可选 Ant Design 图标节点
 *   tone: 语义色板（blue | cyan | orange | red | green | neutral）
 *   valueColor: 可选主数值强调色
 */
export default function MetricCard({
  title,
  value,
  suffix,
  subText,
  icon,
  tone = 'blue',
  valueColor,
}) {
  const palette = TONE_STYLES[tone] || TONE_STYLES.blue

  return (
    <Card
      className="sp-card sp-card-hoverable"
      styles={{ body: { padding: '16px 18px' } }}
      style={{ height: '100%' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>
            {title}
          </Text>
          <div
            className="sp-tabular"
            style={{
              fontSize: 26,
              fontWeight: 600,
              lineHeight: 1.25,
              color: valueColor || '#141414',
              letterSpacing: '-0.02em',
            }}
          >
            {value ?? 0}
            {suffix && (
              <span style={{ fontSize: 14, fontWeight: 400, color: '#8c8c8c', marginLeft: 4 }}>
                {suffix}
              </span>
            )}
          </div>
          {subText && (
            <div className="sp-tabular" style={{ fontSize: 12, color: '#8c8c8c', marginTop: 6 }}>
              {subText}
            </div>
          )}
        </div>
        {icon && (
          <div
            aria-hidden="true"
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: palette.bg,
              color: palette.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
        )}
      </div>
    </Card>
  )
}
