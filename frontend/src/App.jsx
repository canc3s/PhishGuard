import React from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ConfigProvider, App as AntApp } from 'antd'
import { antdThemeConfig } from './theme/themeConfig'
import { I18nProvider, useI18n } from './i18n'
import Layout from './components/Layout'
import ChatBot from './components/ChatBot'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Campaigns from './pages/Campaigns'
import CampaignDetail from './pages/Campaigns/CampaignDetail'
import Templates from './pages/Templates'
import LandingPages from './pages/LandingPages'
import Targets from './pages/Targets'
import SendingProfiles from './pages/SendingProfiles'
import Harvest from './pages/Harvest'
import Profile from './pages/Profile'
import Settings from './pages/Settings'
import QuickLaunch from './pages/QuickLaunch'
import RoutinePhishing from './pages/RoutinePhishing'
import Chat from './pages/Chat'
import EmployeeImport from './pages/Reports/EmployeeImport'
import CampaignReport from './pages/Reports/CampaignReport'
import ReportsList from './pages/Reports/ReportsList'

// 在模块加载阶段同步提取 URL Hash 中的 CAS Token，避免首次渲染被 RequireAuth 拦截
;(function extractHashToken() {
  const match = window.location.hash.match(/[#&]token=([^&]+)/)
  if (match) {
    localStorage.setItem('token', match[1])
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
})()

function RequireAuth({ children }) {
  const token = localStorage.getItem('token')
  return token ? children : <Navigate to="/login" replace />
}

function AuthenticatedApp({ children }) {
  const location = useLocation()
  const token = localStorage.getItem('token')
  const showFloatingChat = Boolean(token) && location.pathname !== '/chat' && location.pathname !== '/login'

  return (
    <>
      {children}
      {showFloatingChat && <ChatBot />}
    </>
  )
}

function AppContent() {
  const { antdLocale } = useI18n()

  return (
    <ConfigProvider locale={antdLocale} theme={antdThemeConfig}>
      <AntApp>
        <BrowserRouter>
          <AuthenticatedApp>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route
                path="/"
                element={
                  <RequireAuth>
                    <Layout />
                  </RequireAuth>
                }
              >
                <Route index element={<Dashboard />} />
                <Route path="campaigns" element={<Campaigns />} />
                <Route path="campaigns/:id" element={<CampaignDetail />} />
                <Route path="templates" element={<Templates />} />
                <Route path="landing-pages" element={<LandingPages />} />
                <Route path="targets" element={<Targets />} />
                <Route path="sending-profiles" element={<SendingProfiles />} />
                <Route path="harvest" element={<Harvest />} />
                <Route path="settings" element={<Settings />} />
                <Route path="quick-launch" element={<QuickLaunch />} />
                <Route path="routine-phishing" element={<RoutinePhishing />} />
                <Route path="profile" element={<Profile />} />
                <Route path="chat" element={<Chat />} />
                <Route path="employees" element={<EmployeeImport />} />
                <Route path="reports" element={<ReportsList />} />
                <Route path="reports/campaign/:id" element={<CampaignReport />} />
              </Route>
            </Routes>
          </AuthenticatedApp>
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  )
}

/**
 * 应用根组件：注入双语国际化上下文与 Ant Design 5 主题配置
 */
export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  )
}
