import React, { useEffect, useMemo, useState } from 'react'
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom'
import {
  Layout as AntLayout, Menu, Button, Dropdown, Breadcrumb, Avatar, Drawer, Grid, Space, Tooltip,
} from 'antd'
import {
  DashboardOutlined, SendOutlined, FileTextOutlined,
  GlobalOutlined, TeamOutlined, MailOutlined, SearchOutlined,
  LogoutOutlined, UserOutlined, SettingOutlined, RocketOutlined,
  ClockCircleOutlined, RobotOutlined, ContactsOutlined, BarChartOutlined,
  MenuFoldOutlined, MenuUnfoldOutlined, MenuOutlined, TranslationOutlined,
} from '@ant-design/icons'
import BrandLogo from './common/BrandLogo'
import { getMe } from '../api/api'
import { useI18n } from '../i18n'

const { Sider, Content, Header } = AntLayout
const { useBreakpoint } = Grid

function resolveSelectedKey(pathname) {
  if (pathname.startsWith('/campaigns/')) return '/campaigns'
  if (pathname.startsWith('/reports/')) return '/reports'
  return pathname
}

/**
 * 主应用布局外壳（Ant Design Pro v6 风格）
 * 支持桌面端可折叠浅色侧边栏、移动端抽屉导航、粘性毛玻璃顶栏、中英文切换与动态面包屑。
 */
export default function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const screens = useBreakpoint()
  const isMobile = screens.lg === false
  const { t, isEn, toggleLang } = useI18n()

  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [user, setUser] = useState(null)

  useEffect(() => {
    getMe()
      .then(r => setUser(r.data))
      .catch(() => {})
  }, [])

  const menuItems = useMemo(
    () => [
      {
        type: 'group',
        label: t('nav.groupOverview'),
        children: [
          { key: '/', icon: <DashboardOutlined />, label: t('nav.dashboard') },
          { key: '/chat', icon: <RobotOutlined />, label: t('nav.chat') },
        ],
      },
      {
        type: 'group',
        label: t('nav.groupOperations'),
        children: [
          { key: '/quick-launch', icon: <RocketOutlined />, label: t('nav.quickLaunch') },
          { key: '/routine-phishing', icon: <ClockCircleOutlined />, label: t('nav.routinePhishing') },
          { key: '/campaigns', icon: <SendOutlined />, label: t('nav.campaigns') },
        ],
      },
      {
        type: 'group',
        label: t('nav.groupAssets'),
        children: [
          { key: '/templates', icon: <FileTextOutlined />, label: t('nav.templates') },
          { key: '/landing-pages', icon: <GlobalOutlined />, label: t('nav.landingPages') },
          { key: '/targets', icon: <TeamOutlined />, label: t('nav.targets') },
          { key: '/sending-profiles', icon: <MailOutlined />, label: t('nav.sendingProfiles') },
        ],
      },
      {
        type: 'group',
        label: t('nav.groupData'),
        children: [
          { key: '/harvest', icon: <SearchOutlined />, label: t('nav.harvest') },
          { key: '/employees', icon: <ContactsOutlined />, label: t('nav.employees') },
          { key: '/reports', icon: <BarChartOutlined />, label: t('nav.reports') },
        ],
      },
      {
        type: 'group',
        label: t('nav.groupSystem'),
        children: [
          { key: '/settings', icon: <SettingOutlined />, label: t('nav.settings') },
        ],
      },
    ],
    [t]
  )

  const breadcrumbItems = useMemo(() => {
    const p = location.pathname
    if (p.startsWith('/campaigns/')) {
      const id = p.split('/')[2]
      return [
        { title: t('nav.groupOperations') },
        { title: <Link to="/campaigns">{t('nav.campaigns')}</Link> },
        { title: `#${id}` },
      ]
    }
    if (p.startsWith('/reports/campaign/')) {
      const id = p.split('/')[3]
      return [
        { title: t('nav.groupData') },
        { title: <Link to="/reports">{t('nav.reports')}</Link> },
        { title: `#${id}` },
      ]
    }
    const map = {
      '/': [t('nav.groupOverview'), t('nav.dashboard')],
      '/chat': [t('nav.groupOverview'), t('nav.chat')],
      '/quick-launch': [t('nav.groupOperations'), t('nav.quickLaunch')],
      '/routine-phishing': [t('nav.groupOperations'), t('nav.routinePhishing')],
      '/campaigns': [t('nav.groupOperations'), t('nav.campaigns')],
      '/templates': [t('nav.groupAssets'), t('nav.templates')],
      '/landing-pages': [t('nav.groupAssets'), t('nav.landingPages')],
      '/targets': [t('nav.groupAssets'), t('nav.targets')],
      '/sending-profiles': [t('nav.groupAssets'), t('nav.sendingProfiles')],
      '/harvest': [t('nav.groupData'), t('nav.harvest')],
      '/employees': [t('nav.groupData'), t('nav.employees')],
      '/reports': [t('nav.groupData'), t('nav.reports')],
      '/settings': [t('nav.groupSystem'), t('nav.settings')],
      '/profile': [t('nav.groupAccount'), t('nav.profile')],
    }
    const pair = map[p] || [t('nav.groupOverview'), t('nav.dashboard')]
    return [{ title: pair[0] }, { title: pair[1] }]
  }, [location.pathname, t])

  const selectedKey = useMemo(() => resolveSelectedKey(location.pathname), [location.pathname])

  const handleLogout = () => {
    localStorage.removeItem('token')
    navigate('/login')
  }

  const handleMenuClick = ({ key }) => {
    navigate(key)
    if (isMobile) setDrawerOpen(false)
  }

  const userMenuItems = [
    { key: 'profile', icon: <UserOutlined />, label: t('nav.profile'), onClick: () => navigate('/profile') },
    { type: 'divider' },
    { key: 'logout', icon: <LogoutOutlined />, label: t('nav.logout'), onClick: handleLogout, danger: true },
  ]

  const siderWidth = collapsed ? 68 : 232

  const renderMenu = (isCollapsed = false) => (
    <Menu
      theme="light"
      mode="inline"
      inlineCollapsed={isCollapsed}
      selectedKeys={[selectedKey]}
      items={menuItems}
      onClick={handleMenuClick}
      style={{ borderInlineEnd: 'none', paddingBottom: 24 }}
    />
  )

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <Sider
          className="sp-sider"
          theme="light"
          width={232}
          collapsedWidth={68}
          collapsible
          collapsed={collapsed}
          trigger={null}
          style={{
            position: 'fixed',
            insetInlineStart: 0,
            top: 0,
            bottom: 0,
            zIndex: 100,
            borderInlineEnd: '1px solid #eef0f4',
            overflowY: 'auto',
          }}
        >
          <div
            onClick={() => navigate('/')}
            style={{
              height: 56,
              padding: collapsed ? '0' : '0 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-start',
              borderBottom: '1px solid #f0f2f5',
              cursor: 'pointer',
              position: 'sticky',
              top: 0,
              background: '#ffffff',
              zIndex: 2,
            }}
          >
            <BrandLogo collapsed={collapsed} size={30} />
          </div>
          <div style={{ paddingTop: 6 }}>{renderMenu(collapsed)}</div>
        </Sider>
      )}

      {isMobile && (
        <Drawer
          placement="left"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          width={248}
          styles={{ body: { padding: 0 }, header: { padding: '12px 18px' } }}
          title={<BrandLogo size={28} />}
        >
          <div className="sp-sider" style={{ paddingTop: 6 }}>
            {renderMenu(false)}
          </div>
        </Drawer>
      )}

      <AntLayout
        style={{
          marginInlineStart: isMobile ? 0 : siderWidth,
          transition: 'margin-inline-start 0.2s ease',
          minHeight: '100vh',
        }}
      >
        <Header
          className="sp-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: isMobile ? '0 16px' : '0 24px',
          }}
        >
          <Space size={12} style={{ minWidth: 0 }}>
            <Button
              type="text"
              aria-label="Toggle navigation"
              icon={
                isMobile ? (
                  <MenuOutlined />
                ) : collapsed ? (
                  <MenuUnfoldOutlined />
                ) : (
                  <MenuFoldOutlined />
                )
              }
              onClick={() => (isMobile ? setDrawerOpen(true) : setCollapsed(c => !c))}
              style={{ fontSize: 16, width: 34, height: 34 }}
            />
            {!isMobile && <Breadcrumb items={breadcrumbItems} />}
            {isMobile && <BrandLogo size={24} />}
          </Space>

          <Space size={8}>
            {location.pathname !== '/quick-launch' && !isMobile && (
              <Tooltip title={t('nav.quickLaunchTip')}>
                <Button
                  type="primary"
                  ghost
                  size="small"
                  icon={<RocketOutlined />}
                  onClick={() => navigate('/quick-launch')}
                >
                  {t('nav.quickLaunchBtn')}
                </Button>
              </Tooltip>
            )}
            <Tooltip title={isEn ? '切换至中文' : 'Switch to English'}>
              <Button
                type="text"
                size="small"
                icon={<TranslationOutlined />}
                onClick={toggleLang}
                style={{ fontWeight: 500, color: '#595959' }}
              >
                {isEn ? '中文' : 'EN'}
              </Button>
            </Tooltip>
            <Dropdown menu={{ items: userMenuItems }} placement="bottomRight" trigger={['click']}>
              <Button
                type="text"
                style={{
                  height: 36,
                  padding: '0 8px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  borderRadius: 8,
                }}
              >
                <Avatar
                  size={26}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: '#1677ff', fontSize: 13 }}
                >
                  {user?.username ? user.username.slice(0, 1).toUpperCase() : null}
                </Avatar>
                <span style={{ fontSize: 13, fontWeight: 500, color: '#262626' }}>
                  {user?.username || t('nav.account')}
                </span>
              </Button>
            </Dropdown>
          </Space>
        </Header>

        <Content
          className="sp-content-wrap"
          style={{
            padding: 24,
            minHeight: 'calc(100vh - 56px)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Outlet />
        </Content>
      </AntLayout>
    </AntLayout>
  )
}
