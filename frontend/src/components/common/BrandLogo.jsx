import React from 'react'
import { useI18n } from '../../i18n'

/**
 * PhishGuard 品牌标识组件
 * 使用定制矢量盾牌图标，支持折叠态与中英文副标题展示。
 */
export default function BrandLogo({ collapsed = false, size = 30, showSubtitle = false }) {
  const { t } = useI18n()

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
        userSelect: 'none',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <rect width="36" height="36" rx="9" fill="#1677FF" />
        <path
          d="M18 7.5L27 11.2V17.4C27 22.85 23.16 27.72 18 29C12.84 27.72 9 22.85 9 17.4V11.2L18 7.5Z"
          fill="rgba(255,255,255,0.16)"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M20.5 13.5V19.2C20.5 20.86 19.16 22.2 17.5 22.2C15.84 22.2 14.5 20.86 14.5 19.2C14.5 18.2 15 17.3 15.8 16.8"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="20.5" cy="12.8" r="1.4" fill="#FFFFFF" />
      </svg>

      {!collapsed && (
        <div style={{ minWidth: 0, lineHeight: 1.2 }}>
          <div
            translate="no"
            style={{
              fontSize: showSubtitle ? 20 : 16,
              fontWeight: 700,
              color: '#141414',
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            PhishGuard
          </div>
          {showSubtitle && (
            <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 2 }}>
              {t('brand.subtitle')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
