import fs from 'node:fs'
import { chromium } from 'playwright-core'
const BASE = 'https://yixiao-ecard.pages.dev'
const ROOT = 'C:/Users/Administrator/WorkBuddy/2026-12-12-17-14-29/e-card'
const AT = (await (await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ studentId: 'admin', password: '8649344274', role: 'admin' }) })).json()).data.token
const api = async (m, p, b) => {
  const r = await fetch(`${BASE}/api${p}`, { method: m, headers: { Authorization: `Bearer ${AT}`, ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined })
  return (await r.json().catch(() => ({}))).data
}
// 找一个已通过的记录用于撤销 UI 复验；没有就造一条
let apps = await api('GET', '/applications?status=approved')
let target = apps.find(a => a.name === 'U22同学')
if (!target) {
  console.log('跳过：无已通过记录（U22 已清理）')
}
const b = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } })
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
await p.click('.toolbar button:has-text("已撤销")')
await p.waitForTimeout(1000)
const t = await p.$$eval('tbody tr', els => els.map(e => e.innerText.replace(/\s+/g, ' ')))
console.log('已撤销列表:', t.length ? t[0].slice(0, 90) : '(空)')
await p.screenshot({ path: `${ROOT}/shots/v22/08-revoked-filter.png`, fullPage: true })

// 详情里展开撤销框（找不到已通过记录时跳过）
if (target) {
  await p.click('.toolbar button:has-text("已通过")')
  await p.waitForTimeout(900)
  await p.click('tbody tr:first-child button[title="撤销凭证"]')
  await p.waitForSelector('.revoke-box')
  await p.waitForTimeout(900)
  const boxVisible = await p.evaluate(() => {
    const el = document.querySelector('.revoke-box')
    const r = el.getBoundingClientRect()
    return r.bottom <= window.innerHeight + 2 && r.top >= 0
  })
  console.log('撤销框完整可见:', boxVisible)
  await p.screenshot({ path: `${ROOT}/shots/v22/09-revoke-scroll.png` })
}
console.log('异常:', errs.length ? errs : '无')
await b.close()
