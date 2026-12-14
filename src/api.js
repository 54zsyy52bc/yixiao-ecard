// 前端 API 客户端：自动携带 token，统一错误处理

let token = localStorage.getItem('ecard_token') || null
let currentUser = JSON.parse(localStorage.getItem('ecard_user') || 'null')

export const setSession = (t, u) => {
  token = t; currentUser = u
  if (t) {
    localStorage.setItem('ecard_token', t)
    localStorage.setItem('ecard_user', JSON.stringify(u))
  } else {
    localStorage.removeItem('ecard_token')
    localStorage.removeItem('ecard_user')
  }
}
export const getToken = () => token
export const getUser = () => currentUser

export async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`/api/${path}`, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.ok === false) {
    const e = new Error(data.error || `请求失败 (${res.status})`)
    e.status = res.status; e.code = data.code
    if (res.status === 401) setSession(null, null)
    throw e
  }
  return data.data
}

export const api = {
  login: (body) => request('auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request('auth/me'),
  changePassword: (oldPassword, newPassword) =>
    request('auth/change-password', { method: 'POST', body: JSON.stringify({ oldPassword, newPassword }) }),
  updateProfile: (patch) => request('auth/profile', { method: 'PUT', body: JSON.stringify(patch) }),
  batchImport: (body) => request('batch', { method: 'POST', body: JSON.stringify(body) }),
  activities: () => request('activities'),
  activity: (id) => request(`activities/${id}`),
  myApplications: () => request('applications/mine'),
  apply: (body) => request('applications', { method: 'POST', body: JSON.stringify(body) }),
  // 填写过程中先把内容存成草稿，草稿也能直接生成家长知情同意书
  applyDraft: (body) => request('applications', { method: 'POST', body: JSON.stringify({ ...body, draft: true }) }),
  saveDraft: (id, body) => request(`applications/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  submitDraft: (id, body) => request(`applications/${id}/submit`, { method: 'POST', body: JSON.stringify(body) }),
  withdraw: (id) => request(`applications/${id}/withdraw`, { method: 'POST' }),
  revoke: (id, reason) => request(`applications/${id}/revoke`, { method: 'POST', body: JSON.stringify({ reason }) }),
  deleteApplication: (id) => request(`applications/${id}`, { method: 'DELETE' }),
  applications: (opts = {}) => request(`applications?${new URLSearchParams(opts)}`),
  application: (id) => request(`applications/${id}`),
  review: (id, body) => request(`applications/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  setConsent: (id, body) => request(`applications/${id}/consent`, { method: 'PUT', body: JSON.stringify(body) }),
  consent: (id) => request(`consent/${id}`),
  verify: (certNo) => request(`verify?certNo=${encodeURIComponent(certNo)}`),
  verifyTag: (uid) => request(`verify?uid=${encodeURIComponent(uid)}`),
  perms: () => request('perms'),
  accounts: () => request('accounts'),
  deleteAccount: (id) => request(`accounts/${id}`, { method: 'DELETE' }),
  // 重置密码：不传 password 即重置为本人学号 / 工号（默认密码）
  resetPassword: (id, password = '') => request(`accounts/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }),
  // 管理员团队（多管理员 + 权限分配）
  admins: () => request('admins'),
  createAdmin: (body) => request('admins', { method: 'POST', body: JSON.stringify(body) }),
  updateAdmin: (sid, patch) => request(`admins/${sid}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteAdmin: (sid) => request(`admins/${sid}`, { method: 'DELETE' }),
  // NFC 卡号绑定（M1 卡写不进 NDEF 时的兜底）
  tags: (opts = {}) => request(`tags?${new URLSearchParams(opts)}`),
  bindTag: (body) => request('tags', { method: 'POST', body: JSON.stringify(body) }),
  unbindTag: (id) => request(`tags/${id}`, { method: 'DELETE' }),
  table: (name, opts = {}) => request(`${name}?${new URLSearchParams(opts)}`),
  createRow: (name, row) => request(name, { method: 'POST', body: JSON.stringify(row) }),
  updateRow: (name, id, patch) => request(`${name}/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteRow: (name, id) => request(`${name}/${id}`, { method: 'DELETE' }),
}
