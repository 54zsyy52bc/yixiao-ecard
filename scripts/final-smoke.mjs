import { chromium } from 'playwright-core'
const BASE = 'https://yixiao-ecard.pages.dev'
const ROOT = 'C:/Users/Administrator/WorkBuddy/2026-12-12-17-14-29/e-card'
const b = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', e => errs.push(e.message))
p.on('dialog', d => d.accept())
await p.goto(BASE, { waitUntil: 'networkidle' })
// 图标
const ico = await (await fetch(`${BASE}/favicon-32.png`)).status
console.log('favicon:', ico, '| ekt 登录页 logo:', await p.$eval('.login-logo', e => `${e.naturalWidth}x${e.naturalHeight}`))
await p.click('.role-tabs button:has-text("管理员")')
await p.fill('.login-panel input[placeholder="请输入学号或工号"]', 'admin')
await p.fill('.login-panel input[type=password]', '8649344274')
await p.click('.login-panel button[type=submit]')
await p.waitForSelector('.content')
// 关于页版本与日志
await p.click('.nav .tab:has-text("关于")')
await p.waitForSelector('.about')
const ver = await p.$eval('.about-badges .badge', e => e.textContent)
const log = await p.$$eval('.log-item h4, .log-item h3, .about h3', els => els.map(e => e.textContent).slice(0, 3)).catch(() => [])
console.log('关于页版本:', ver, '| 日志首条:', log[0] || '(结构不同)')
await p.screenshot({ path: `${ROOT}/shots/v22/10-about.png`, fullPage: true })
// 审批页筛选按钮包含已撤销
await p.click('.nav .tab:has-text("申请审批")')
await p.waitForSelector('table')
const filters = await p.$$eval('.toolbar button', els => els.map(e => e.textContent.trim()))
console.log('审批筛选:', filters.join(' / '))
console.log('撤销筛选可用:', await p.$('.toolbar button:has-text("已撤销")') !== null)
console.log('异常:', errs.length ? errs : '无')
await b.close()
