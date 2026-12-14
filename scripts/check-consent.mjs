/**
 * 家长同意书 + 特种设备凭证 自检
 * 前置：npm run build && npx vite preview --port 4173
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const BASE = 'http://localhost:4173'
await fs.mkdir('shots/v3', { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const problems = []
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log(`${ok ? '✓' : '✗'} ${msg}`) }

const STU = { id: 'u_s', studentId: '20240115', name: '林清和', role: 'student', className: '初二(3)班', phone: '13800001111', title: '学生', createdAt: Date.now() - 1e9 }
const ADMIN = { id: 'u_admin', studentId: 'admin', name: '系统管理员', role: 'admin', title: '管理员', createdAt: Date.now() - 4e9 }

const activity = {
  id: 'a1', title: '秋季校园摄影采风', subject: '摄影', teacher: '王敏', location: '校园中心广场',
  summary: '记录秋日校园光影。', notice: '提前到场', startAt: Date.now() + 86400000, endAt: Date.now() + 90000000,
  deadlineAt: Date.now() + 72000000, deviceTypes: ['手机', '相机'], quota: 30, joined: 18,
  consentRequired: 1, viewStatus: 'open', statusText: '报名中', enabled: true,
  countdownText: '截止 12-14', dateText: '12-14 08:00', deviceText: '手机 / 相机', quotaText: '18 / 30',
}

const appDecorated = {
  id: 'app_1', name: '林清和', studentId: '20240115', className: '初二(3)班', phone: '13800001111',
  type: 'activity', typeText: '活动申请', activityTitle: '秋季校园摄影采风', status: 'pending', statusText: '待审批',
  reason: '', deviceCount: 2, deviceText: 'Apple iPhone 15、Sony A6700',
  devices: [
    { type: '手机', brand: 'Apple', model: 'iPhone 15', sn: 'F2LX9K3Q1', proof: '' },
    { type: '相机', brand: 'Sony', model: 'A6700', sn: 'S01-88231', proof: 'SY-2026-018' },
  ],
  consentRequired: true, consentAgreed: false, consentText: '待签署', parentText: '—',
  specialDept: '摄影部', hasSpecial: true, specialText: '摄影部凭证 SY-2026-018',
  createdText: '2026-12-13 15:40', expireText: '2026-12-18', certNo: '', reviewed: false,
}

const consentData = {
  id: 'app_1', name: '林清和', className: '初二(3)班', studentId: '20240115', phone: '13800001111',
  reason: '', devices: appDecorated.devices, activityTitle: '秋季校园摄影采风',
  enterAt: Date.now() + 86400000, leaveAt: Date.now() + 90000000, createdAt: Date.now(),
  consent: { required: true, agreed: false, parentName: '林建国', parentPhone: '13800001111' },
  certNo: '', status: 'pending', specialDept: '摄影部', consentRequired: true,
  activity: { title: '秋季校园摄影采风', teacher: '王敏', location: '校园中心广场', summary: '记录秋日校园光影。', notice: '' },
}

async function open(width, height, path = '/', user = STU) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', e => errs.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  const posts = []
  await page.route('**/api/**', route => {
    const u = new URL(route.request().url())
    const p = u.pathname.replace('/api/', '')
    const m = route.request().method()
    const j = d => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: d }) })
    if (p === 'auth/login') return j({ token: 't', user })
    if (p === 'auth/me') return j({ user })
    if (p === 'activities') return j([activity])
    if (p === 'applications/mine') return j([appDecorated])
    if (p === 'applications' && m === 'GET') return j([appDecorated])
    if (p === 'applications' && m === 'POST') { posts.push(JSON.parse(route.request().postData() || '{}')); return j({ ...appDecorated, id: 'app_new' }) }
    if (p.startsWith('applications/') && p.endsWith('/consent')) return j({ ...appDecorated, consentAgreed: true, consentText: '已签署' })
    if (p === 'consent/app_1') return j(consentData)
    if (p === 'accounts') return j([])
    if (p === 'students') return j({ rows: [], total: 0 })
    if (p === 'verify') return j({ valid: true, name: '林清和', className: '初二(3)班', studentId: '20240115', activityTitle: '秋季校园摄影采风', certNo: 'DZ20261214H7KA', devices: appDecorated.devices, consentRequired: true, consentAgreed: false, specialDept: '摄影部', expireAt: Date.now() + 86400000 })
    return j(null)
  })
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.login, .app, .consent-wrap, .public', { timeout: 20000 })
  return { ctx, page, errs, posts }
}

async function login(page) {
  await page.click('.role-tabs button:has-text("学生")')
  await page.fill('input[placeholder="请输入学号或工号"]', '20240115')
  await page.fill('input[placeholder="请输入密码"]', 'x')
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app')
  await sleep(600)
}

// 1) 申报表单：同意书 + 特种设备凭证
{
  const { ctx, page, errs, posts } = await open(1280, 900)
  await login(page)
  await page.click('.nav .tab:has-text("活动报名")')
  await sleep(500)
  await page.click('.act-card button:has-text("立即报名")')
  await sleep(500)
  check(await page.isVisible('.consent-box'), '活动要求签署 → 申报表单出现同意书面板')

  await page.selectOption('.dev-main select', '相机')
  await sleep(200)
  check(await page.isVisible('.dev-proof'), '选相机 → 出现摄影部凭证输入')
  await page.click('button:has-text("提交申报")')
  await sleep(400)
  const toast = await page.textContent('.toast').catch(() => '')
  check(toast.includes('摄影部'), `缺凭证被拦截：${toast}`)
  check(posts.length === 0, '缺凭证时未提交到后端')

  await page.fill('.dev-proof input', 'SY-2026-018')
  await page.fill('input[placeholder="品牌"]', 'Sony')
  await page.fill('input[placeholder="型号"]', 'A6700')
  await page.fill('input[placeholder="家长姓名"]', '林建国')
  await page.fill('input[placeholder="家长电话"]', '13800001111')
  await page.screenshot({ path: 'shots/v3/01-apply-consent.png' })
  await page.click('.consent-check input')
  await page.click('button:has-text("提交申报")')
  await sleep(800)
  check(posts.length === 1, '凭证 + 同意书齐全后提交成功')
  if (posts[0]) {
    const dev = (posts[0].devices || [])[0] || {}
    check(dev.proof === 'SY-2026-018', `提交体携带摄影部凭证：${dev.proof}`)
    check(posts[0].consent?.agreed === true && posts[0].consent?.required === true, '提交体标记同意书需签署且已同意')
  }
  check(errs.length === 0, `申报流程无报错${errs.length ? '：' + errs[0] : ''}`)
  await ctx.close()
}

// 2) 我的申请详情：生成同意书 / 状态
{
  const { ctx, page, errs } = await open(1280, 900)
  await login(page)
  await page.click('.nav .tab:has-text("我的申请")')
  await sleep(500)
  await page.click('.icon-btn[title="详情"]')
  await sleep(400)
  const txt = await page.textContent('.modal')
  check(txt.includes('待签署'), '详情显示「待签署」')
  check(txt.includes('摄影部凭证'), '详情显示特种设备凭证')
  const href = await page.getAttribute('a:has-text("生成同意书")', 'href')
  check(href === '/consent/app_1', `生成同意书链接：${href}`)
  await page.screenshot({ path: 'shots/v3/02-detail.png' })
  check(errs.length === 0, `详情无报错${errs.length ? '：' + errs[0] : ''}`)
  await ctx.close()
}

// 3) 同意书打印页
{
  const { ctx, page, errs } = await open(1280, 1000, '/consent/app_1')
  await page.waitForSelector('.consent-sheet', { timeout: 20000 })
  const t = await page.textContent('.consent-sheet')
  check(t.includes('家长知情同意书') && t.includes('摄影部') && t.includes('SY-2026-018'), '同意书内容含标题、摄影部与凭证号')
  await page.screenshot({ path: 'shots/v3/03-consent-desktop.png', fullPage: true })
  await page.emulateMedia({ media: 'print' })
  await sleep(300)
  const toolbarHidden = await page.isHidden('.consent-toolbar')
  check(toolbarHidden, '打印时工具栏隐藏')
  await page.screenshot({ path: 'shots/v3/04-consent-print.png', fullPage: true })
  await page.emulateMedia({ media: 'screen' })
  check(errs.length === 0, `同意书页无报错${errs.length ? '：' + errs[0] : ''}`)
  await ctx.close()
}

// 4) 手机端同意书
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname.replace('/api/', '')
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: p === 'consent/app_1' ? consentData : null }) })
  })
  await page.goto(BASE + '/consent/app_1', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.consent-sheet')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 1, `手机同意书无横向溢出（${overflow}px）`)
  await page.screenshot({ path: 'shots/v3/05-consent-mobile.png', fullPage: true })
  await ctx.close()
}

// 5) 活动管理：同意书开关
{
  const { ctx, page, errs } = await open(1440, 900, '/', ADMIN)
  await page.click('.role-tabs button:has-text("管理员")')
  await page.fill('input[placeholder="请输入学号或工号"]', 'admin')
  await page.fill('input[placeholder="请输入密码"]', 'x')
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app')
  await sleep(600)
  await page.click('.nav .tab:has-text("活动管理")')
  await sleep(500)
  await page.click('button:has-text("新建活动")')
  await page.waitForSelector('.modal')
  const modalTxt = await page.textContent('.modal')
  check(modalTxt.includes('可携带设备类型') && modalTxt.includes('要求家长签署知情同意书'), '活动表单含设备类型与同意书开关')
  await page.click('.modal .consent-toggle input')
  await page.click('.chip:has-text("相机")')
  const chipOn = await page.getAttribute('.chip:has-text("相机")', 'class')
  check(chipOn.includes('on'), '设备类型标签可选中')
  await page.screenshot({ path: 'shots/v3/06-activity-form.png' })
  check(errs.length === 0, `活动表单无报错${errs.length ? '：' + errs[0] : ''}`)
  await ctx.close()
}

await browser.close()
console.log('\n问题汇总：' + (problems.length ? '\n - ' + problems.join('\n - ') : '无'))
process.exit(problems.length ? 1 : 0)
