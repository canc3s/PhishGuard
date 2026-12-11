import http from './index'

export const login = (username, password) =>
  http.post('/auth/token', new URLSearchParams({ username, password }), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })

export const getMe = () => http.get('/auth/me')
export const register = (username, password) => http.post('/auth/register', { username, password })

export const getCampaigns = () => http.get('/campaigns/')
export const getCampaign = id => http.get(`/campaigns/${id}`)
export const createCampaign = data => http.post('/campaigns/', data)
export const updateCampaign = (id, data) => http.put(`/campaigns/${id}`, data)
export const rescheduleCampaign = (id, data) => http.put(`/campaigns/${id}/reschedule`, data)
export const deleteCampaign = id => http.delete(`/campaigns/${id}`)
export const launchCampaign = id => http.post(`/campaigns/${id}/launch`)
export const sendNowCampaign = id => http.post(`/campaigns/${id}/send-now`)
export const completeCampaign = id => http.post(`/campaigns/${id}/complete`)
export const getCampaignStats = id => http.get(`/campaigns/${id}/stats`)
export const getCampaignResults = id => http.get(`/campaigns/${id}/results`)
export const getCampaignTimeline = id => http.get(`/campaigns/${id}/timeline`)
export const pauseCampaign = id => http.post(`/campaigns/${id}/pause`)
export const resumeCampaign = id => http.post(`/campaigns/${id}/resume`)
export const exportCampaignResults = id => http.get(`/campaigns/${id}/results/export`, { responseType: 'blob' })

export const getTemplates = () => http.get('/templates/')
export const createTemplate = data => http.post('/templates/', data)
export const updateTemplate = (id, data) => http.put(`/templates/${id}`, data)
export const deleteTemplate = id => http.delete(`/templates/${id}`)
export const getTemplateAttachments = id => http.get(`/templates/${id}/attachments`)
export const uploadTemplateAttachment = (id, file) => {
  const fd = new FormData()
  fd.append('file', file)
  return http.post(`/templates/${id}/attachments`, fd)
}
export const deleteTemplateAttachment = (tid, aid) => http.delete(`/templates/${tid}/attachments/${aid}`)
export const generateAITemplate = data => http.post('/templates/generate-ai', data)

export const getLandingPages = () => http.get('/landing-pages/')
export const createLandingPage = data => http.post('/landing-pages/', data)
export const updateLandingPage = (id, data) => http.put(`/landing-pages/${id}`, data)
export const deleteLandingPage = id => http.delete(`/landing-pages/${id}`)
export const importSite = (url) => http.post('/landing-pages/import-site', { url })
export const generateAILandingPage = data => http.post('/landing-pages/generate-ai', data)

export const getGroups = () => http.get('/groups/')
export const createGroup = name => http.post('/groups/', { name })
export const deleteGroup = id => http.delete(`/groups/${id}`)
export const getTargets = (gid, includeDupes = false) =>
  http.get(`/groups/${gid}/targets`, { params: { include_dupes: includeDupes } })
export const addTargets = (gid, targets, dedupCrossDomain = true) =>
  http.post(`/groups/${gid}/targets`, { targets, dedup_cross_domain: dedupCrossDomain })
export const deleteTarget = (gid, tid) => http.delete(`/groups/${gid}/targets/${tid}`)
export const setTargetWhitelisted = (gid, tid, whitelisted) =>
  http.patch(`/groups/${gid}/targets/${tid}/whitelist`, null, { params: { whitelisted } })
export const importCsv = (gid, file, dedupCrossDomain = true) => {
  const fd = new FormData()
  fd.append('file', file)
  return http.post(`/groups/${gid}/import-csv?dedup_cross_domain=${dedupCrossDomain}`, fd)
}

export const getSendingProfiles = () => http.get('/sending-profiles/')
export const createSendingProfile = data => http.post('/sending-profiles/', data)
export const updateSendingProfile = (id, data) => http.put(`/sending-profiles/${id}`, data)
export const deleteSendingProfile = id => http.delete(`/sending-profiles/${id}`)
export const testSendingProfile = id => http.post(`/sending-profiles/${id}/test`)

export const getHarvestJobs = () => http.get('/harvest/jobs')
export const createHarvestJob = data => http.post('/harvest/jobs', data)
export const updateHarvestJob = (id, data) => http.put(`/harvest/jobs/${id}`, data)
export const deleteHarvestJob = id => http.delete(`/harvest/jobs/${id}`)
export const importHarvestJob = (jid, groupId, crossDomain = true) =>
  http.post(`/harvest/jobs/${jid}/import?group_id=${groupId}&dedup_cross_domain=${crossDomain}`)
export const getHarvestSchedules = () => http.get('/harvest/schedules')
export const createHarvestSchedule = data => http.post('/harvest/schedules', data)
export const updateHarvestSchedule = (id, data) => http.put(`/harvest/schedules/${id}`, data)
export const toggleHarvestSchedule = id => http.put(`/harvest/schedules/${id}/toggle`)
export const deleteHarvestSchedule = id => http.delete(`/harvest/schedules/${id}`)
export const runHarvestScheduleNow = id => http.post(`/harvest/schedules/${id}/run-now`)
export const getHarvestApiKeys = () => http.get('/harvest/api-keys/raw')
export const updateHarvestApiKey = (source, fields) => http.put(`/harvest/api-keys/${source}`, { fields })
export const getAvailableSources = () => http.get('/harvest/sources/available')

export const aiPreview = data => http.post('/campaigns/ai-preview', data)
export const quickLaunch = data => http.post('/campaigns/quick-launch', data)
export const getQuickLaunchHistory = () => http.get('/campaigns/quick-launch/history')

export const getRoutinePhishingSchedules = () => http.get('/routine-phishing/')
export const createRoutinePhishingSchedule = data => http.post('/routine-phishing/', data)
export const updateRoutinePhishingSchedule = (id, data) => http.put(`/routine-phishing/${id}`, data)
export const toggleRoutinePhishingSchedule = id => http.put(`/routine-phishing/${id}/toggle`)
export const deleteRoutinePhishingSchedule = id => http.delete(`/routine-phishing/${id}`)
export const runRoutinePhishingNow = id => http.post(`/routine-phishing/${id}/run-now`)
export const getRoutinePhishingRunLogs = sid => http.get(`/routine-phishing/${sid}/run-logs`)
export const getRoutinePhishingAllRunLogs = () => http.get('/routine-phishing/run-logs/all')

export const chatStream = (messages) =>
  fetch(`${import.meta.env.VITE_API_BASE || '/api'}/chat/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token')}`,
    },
    body: JSON.stringify({ messages }),
  })

export const getSettings = () => http.get('/settings/')
export const getLLMSettings = () => http.get('/settings/llm')
export const updateLLMSettings = data => http.put('/settings/llm', data)
export const testLLMSettings = data => http.post('/settings/llm/test', data)
export const getWebhookSettings = () => http.get('/settings/webhook')
export const updateWebhookSettings = data => http.put('/settings/webhook', data)
export const testWebhookSettings = () => http.post('/settings/webhook/test')
export const getPhishSettings = () => http.get('/settings/phish-url')
export const updatePhishSettings = data => http.put('/settings/phish-url', data)
export const getAuthConfig = () => http.get('/auth/config')
export const getAuthWhitelist = () => http.get('/settings/auth-whitelist')
export const updateAuthWhitelist = data => http.put('/settings/auth-whitelist', data)
export const getRateLimits = () => http.get('/settings/rate-limits')
export const updateRateLimits = data => http.put('/settings/rate-limits', data)
export const getMonitorSettings = () => http.get('/settings/phish-monitor')
export const updateMonitorSettings = data => http.put('/settings/phish-monitor', data)
export const getMonitorLastResult = () => http.get('/settings/phish-monitor/last-result')
export const triggerMonitorCheck = () => http.post('/settings/phish-monitor/check')

// ── SSH Tunnel ────────────────────────────────────────────────────────────────
export const getTunnelSettings = () => http.get('/settings/tunnel')
export const updateTunnelSettings = (data) => http.put('/settings/tunnel', data)
export const startTunnel = () => http.post('/settings/tunnel/start')
export const stopTunnel = () => http.post('/settings/tunnel/stop')
export const getTunnelStatus = () => http.get('/settings/tunnel/status')
export const initTunnelKey = (data) => http.post('/settings/tunnel/init-key', data)
export const regenerateApiToken = () => http.post('/auth/api-token/regenerate')

export const syncGroupEmployees = (gid) => http.post(`/groups/${gid}/sync-employees`)
export const enrichGroupDepartments = (gid) => http.post(`/groups/${gid}/enrich-departments`)
export const whitelistInvalidTargets = (gid) => http.post(`/groups/${gid}/whitelist-invalid`)

// ── 员工数据 ────────────────────────────────────────────────────────────────
export const getEmployeeCount = () => http.get('/employees/count')
export const getEmployeeDepartments = () => http.get('/employees/departments')
export const getEmployees = (params) => http.get('/employees/', { params })
export const importEmployees = (formData) => http.post('/employees/import', formData)
export const clearEmployees = () => http.delete('/employees/')
export const getEmployeeTemplate = () =>
  http.get('/employees/template', { responseType: 'blob' })
export const syncEmployeesDept = (users = '') =>
  http.post('/employees/sync-dept', null, { params: users ? { users } : {} })

// ── 演习报告 ────────────────────────────────────────────────────────────────
export const getCampaignReport = (id) => http.get(`/reports/campaign/${id}`)
export const exportCampaignReport = (id) =>
  http.get(`/reports/campaign/${id}/export`, { responseType: 'blob' })
