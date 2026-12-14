import { chromium } from 'playwright-core'
const BASE = 'https://yixiao-ecard.pages.dev'
const ROOT = 'C:/Users/Administrator/WorkBuddy/2026-12-12-17-14-29/e-card'
const AT = (await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId: 'admin', password: '8649344274', role: 'admin' }) })).json()).data.token
const api = async (m, p, b) => {
  const r = await fetch(`${BASE}/api${p}`, { method: m, headers: { Authorization: `Bearer ${AT}`, ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined })
  return (await r.json().catch(() => ({}))).data
}

// 1) 清理上一轮 U22 残留
const allApps = await api('GET', '/applications?status=')
for (const a of allApps.filter(x => String(x.studentId).startsWith('U22'))) {
  console.log('delete app', a.id, (await api('DELETE', `/applications/${a.id}`)) ? 'ok' : 'fail')
}
const accs = await api('GET', '/accounts')
for (const u of accs.filter(x => String(x.studentId).startsWith('U22'))) {
  await api('DELETE', `/accounts/${u.id}`); console.log('delete student', u.studentId)
}

// 2) 造一条已通过记录验证撤销框
const now = Date.now()
const act = await api('POST', '/activities', { title: 'T23 撤销框验收', subject: '摄影', teacher: '验收', location: '教室', startAt: now, endAt: now + 86400000, deadlineAt: now + 86400000, quota: 5, deviceTypes: '手机', consentRequired: 1 })
await api('POST', '/batch', { table: 'students', rows: [{ studentId: 'T2301', name: 'T23同学', gender: '男', className: '测试班' }], mode: 'skip', initialPassword: 'test123456' })
const st = (await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId: 'T2301', password: 'test123456', role: 'student' }) })).json()).data
const app = await (await fetch(`${BASE}/api/applications`, { method: 'POST', headers: { Authorization: `Bearer ${st.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'activity', activityId: act.id, name: 'T23同学', className: '测试班', phone: '13000000055', devices: [{ type: '手机', brand: 'Apple', model: '12' }], consent: { agreed: true, parentName: '家长', parentPhone: '13000000056' } }) })).json()
const APP = app.data.id
await api('PUT', `/applications/${APP}`, { status: 'approved', reviewNote: '验收' })
console.log('测试记录', APP, act.id)

const b = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(e.message))
p.on('dialog', d => d.accept())
await p.goto(BASE, { waitUntil: 'networkidle' })
await p.click('.role-tabs button:has-text("管理员")')
await p.fill('.login-panel input[placeholder="请输入学号或工号"]', 'admin')
await p.fill('.login-panel input[type=password]', '8649344274')
await p.click('.login-panel button[type=submit]')
await p.waitForSelector('.content')
await p.click('.nav .tab:has-text("申请审批")')
await p.waitForSelector('table')
await p.click('.toolbar button:has-text("已通过")')
await p.waitForTimeout(900)
await p.click('tbody tr:first-child button[title="撤销凭证"]')
await p.waitForSelector('.revoke-box')
await p.waitForTimeout(1000)
const info = await p.evaluate(() => {
  const box = document.querySelector('.revoke-box')
  const r = box.getBoundingClientRect()
  const btn = box.querySelector('.btn-danger').getBoundingClientRect()
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, btnBottom: Math.round(btn.bottom), visible: r.top >= 0 && btn.bottom <= window.innerHeight + 2 }
})
console.log('撤销框位置', info)
await p.screenshot({ path: `${ROOT}/shots/v22/09-revoke-scroll.png` })

// 3) 清理
await api('DELETE', `/applications/${APP}`)
const a2 = await api('GET', '/accounts')
for (const u of a2.filter(x => String(x.studentId).startsWith('T23'))) {
  const apps = await api('GET', '/applications?status=')
  for (const x of apps.filter(y => y.ownerStudentId === u.studentId)) await api('DELETE', `/applications/${x.id}`)
  await api('DELETE', `/accounts/${u.id}`)
}
await api('DELETE', `/activities/${act.id}`)
const left = (await api('GET', '/applications?status=')).map(a => `${a.name}/${a.studentId}/${a.status}`)
console.log('剩余申请', left)
console.log('异常:', errs.length ? errs : '无')
await b.close()
