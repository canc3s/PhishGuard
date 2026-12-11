import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import zhCN from 'antd/locale/zh_CN'
import enUS from 'antd/locale/en_US'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/en'
import { translations } from './translations'

const STORAGE_KEY = 'pg_lang'
const I18nContext = createContext(null)

/**
 * 读取初始语言偏好（优先 localStorage，其次浏览器语言）
 */
function detectInitialLang() {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved === 'zh-CN' || saved === 'en-US') return saved
  const navLang = (navigator.language || '').toLowerCase()
  return navLang.startsWith('en') ? 'en-US' : 'zh-CN'
}

/**
 * 按点路径读取翻译文本并替换 {var} 占位符
 */
function lookup(dict, key, params) {
  const parts = key.split('.')
  let cur = dict
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) {
      cur = cur[p]
    } else {
      return key
    }
  }
  if (typeof cur !== 'string') return key
  if (!params) return cur
  return cur.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`))
}

/**
 * 全局中英文双语 Provider
 * 统一同步 Ant Design 语言包、dayjs 本地化、HTML lang 属性与页面词典。
 */
export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detectInitialLang)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, lang)
    document.documentElement.lang = lang
    dayjs.locale(lang === 'en-US' ? 'en' : 'zh-cn')
  }, [lang])

  const value = useMemo(() => {
    const isEn = lang === 'en-US'
    const dict = translations[lang] || translations['zh-CN']
    return {
      lang,
      isEn,
      antdLocale: isEn ? enUS : zhCN,
      setLang: next => setLangState(next),
      toggleLang: () => setLangState(prev => (prev === 'zh-CN' ? 'en-US' : 'zh-CN')),
      t: (key, params) => lookup(dict, key, params),
      tr: (zh, en) => (isEn ? en : zh),
    }
  }, [lang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/**
 * 获取当前语言上下文与翻译函数
 */
export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within I18nProvider')
  return ctx
}
