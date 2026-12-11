import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, Form, Input, Button, message, Typography, Alert, Spin } from 'antd'
import { UserOutlined, LockOutlined, SafetyCertificateOutlined, TranslationOutlined } from '@ant-design/icons'
import { login, getAuthConfig } from '../api/api'
import BrandLogo from '../components/common/BrandLogo'
import { useI18n } from '../i18n'

const { Paragraph, Text } = Typography

/**
 * 系统登录页（支持中英文切换、CAS SSO 与本地账号密码登录）
 */
export default function Login() {
  const navigate = useNavigate()
  const { t, isEn, toggleLang } = useI18n()
  const [loading, setLoading] = useState(false)
  const [casEnabled, setCasEnabled] = useState(false)
  const [casLoginUrl, setCasLoginUrl] = useState('')
  const [configLoaded, setConfigLoaded] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    getAuthConfig()
      .then(r => {
        setCasEnabled(r.data.cas_enabled)
        setCasLoginUrl(r.data.cas_login_url)
      })
      .catch(() => {})
      .finally(() => setConfigLoaded(true))
  }, [])

  const onFinish = async values => {
    setLoading(true)
    setErrorMsg('')
    try {
      const { data } = await login(values.username, values.password)
      localStorage.setItem('token', data.access_token)
      message.success(t('login.success'))
      navigate('/')
    } catch {
      setErrorMsg(t('login.failed'))
    } finally {
      setLoading(false)
    }
  }

  if (!configLoaded) {
    return (
      <div className="sp-login-bg">
        <Spin size="large" />
      </div>
    )
  }

  return (
    <div className="sp-login-bg" style={{ position: 'relative' }}>
      <Button
        type="text"
        icon={<TranslationOutlined />}
        onClick={toggleLang}
        style={{ position: 'fixed', top: 20, right: 24, fontWeight: 500, color: '#595959' }}
      >
        {isEn ? '中文' : 'English'}
      </Button>

      <div style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <BrandLogo size={40} showSubtitle />
        </div>

        <Card
          className="sp-card"
          styles={{ body: { padding: '28px 28px 24px' } }}
          style={{
            borderRadius: 14,
            boxShadow: '0 8px 28px rgba(16, 24, 40, 0.08), 0 2px 6px rgba(16, 24, 40, 0.04)',
          }}
        >
          {casEnabled ? (
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 12,
                  background: '#e6f4ff',
                  color: '#1677ff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 24,
                  marginBottom: 16,
                }}
              >
                <SafetyCertificateOutlined />
              </div>
              <Paragraph type="secondary" style={{ marginBottom: 24 }}>
                {t('login.ssoDesc')}
              </Paragraph>
              <Button
                type="primary"
                block
                size="large"
                icon={<SafetyCertificateOutlined />}
                onClick={() => {
                  window.location.href = casLoginUrl
                }}
              >
                {t('login.ssoBtn')}
              </Button>
            </div>
          ) : (
            <Form onFinish={onFinish} layout="vertical" size="large" requiredMark={false}>
              {errorMsg && (
                <Alert type="error" showIcon message={errorMsg} style={{ marginBottom: 20 }} />
              )}
              <Form.Item
                name="username"
                label={t('login.username')}
                rules={[{ required: true, message: t('login.usernameRequired') }]}
              >
                <Input
                  prefix={<UserOutlined style={{ color: '#8c8c8c' }} />}
                  placeholder={t('login.usernamePlaceholder')}
                  autoComplete="username"
                  spellCheck={false}
                />
              </Form.Item>
              <Form.Item
                name="password"
                label={t('login.password')}
                rules={[{ required: true, message: t('login.passwordRequired') }]}
              >
                <Input.Password
                  prefix={<LockOutlined style={{ color: '#8c8c8c' }} />}
                  placeholder={t('login.passwordPlaceholder')}
                  autoComplete="current-password"
                />
              </Form.Item>
              <Form.Item style={{ marginBottom: 4, marginTop: 8 }}>
                <Button type="primary" htmlType="submit" loading={loading} block>
                  {t('login.submit')}
                </Button>
              </Form.Item>
            </Form>
          )}
        </Card>

        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {t('brand.footerNote')}
          </Text>
        </div>
      </div>
    </div>
  )
}
