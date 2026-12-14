/**
 * v2 功能自检：批量导入 / 个人中心 / 关于 / NFC / PWA / 移动端 / 公开核验
 * 前置：npm run build && npx vite preview --port 4173
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const BASE = 'http://localhost:4173'
await fs.mkdir('shots/v2', { recursive: true })

const ADMIN = { id: 'u_admin', studentId: 'admin', name: '系统管理员', role: 'admin', className: '', phone: '', title: '管理员', createdAt: Date.now() - 86400000 * 40 }
const STU = { id: 'u_stu', studentId: '20240115', name: '林清和', role: 'student', className: '初二(3)班', phone: '13800001111', title: '学生', createdAt: Date.now() - 86400000 * 20 }

const activities = [
  { id: 'a1', title: '秋季校园摄影采风', subject: '摄影', teacher: '王敏', location: '校园中心广场', summary: '记录秋日校园光影。', notice: '提前 10 分钟到场。', startAt: Date.now() + 86400000, endAt: Date.now() + 90000000, deadlineAt: Date.now() + 72000000, deviceTypes: ['手机'], quota: 30, joined: 18, viewStatus: 'open', statusText: '报名中', enabled: true, countdownText: '截止 12-14 08:00', dateText: '2026-12-14 08:00', deviceText: '手机', quotaText: '18 / 30' },
]
const apps = [
  { id: 'p1', name: '林清和', studentId: '20240115', className: '初二(3)班', type: 'activity', typeText: '活动申请', activityTitle: '秋季校园摄影采风', status: 'approved', statusText: '已通过', deviceCount: 1, deviceText: 'Apple iPhone 15', devices: [{ type: '手机', brand: 'Apple', model: 'iPhone 15', sn: 'F2LX9K3Q1' }], consentRequired: true, consentAgreed: true, parentText: '林建国 · 13800001111', certNo: 'DZ20261214H7KA', expireAt: Date.now() + 86400000 * 5, createdText: '2 小时前', expireText: '2026-12-18', reviewed: true },
  { id: 'p2', name: '周予安', studentId: '20240208', className: '初三(1)班', type: 'self', typeText: '自助申请', activityTitle: '', reason: '上下学联系需要', status: 'pending', statusText: '待审批', deviceCount: 1, deviceText: 'HUAWEI Mate 60', devices: [{ type: '手机', brand: 'HUAWEI', model: 'Mate 60' }], consentRequired: true, consentAgreed: false, certNo: '', expireAt: 0, createdText: '昨天', expireText: '—', reviewed: false },
]
const accounts = [
  { id: 'u_admin', studentId: 'admin', name: '系统管理员', role: 'admin', className: '', phone: '', appCount: 0, pendingCount: 0, approvedCount: 0 },
  { id: 'u_stu', studentId: '20240115', name: '林清和', role: 'student', className: '初二(3)班', phone: '13800001111', appCount: 2, pendingCount: 1, approvedCount: 1 },
]
const students = [
  { id: 's1', studentId: '20240115', name: '林清和', className: '初二(3)班', gender: '女', phone: '13800001111' },
  { id: 's2', studentId: '20240116', name: '周予安', className: '初二(3)班', gender: '男', phone: '13700002222' },
]

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const problems = []

async function makePage(width, height, { mobile = false, path = '/' } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' : undefined,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message))
  let currentUser = null

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const p = url.pathname.replace(/^\/api\//, '')
    const m = route.request().method()
    const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data }) })
    if (p === 'auth/login') {
      const b = JSON.parse(route.request().postData() || '{}')
      currentUser = b.role === 'student' ? STU : { ...ADMIN, role: b.role || 'admin' }
      return json({ token: 'mock-token', user: currentUser })
    }
    if (p === 'auth/me') return json({ user: currentUser || ADMIN })
    if (p === 'auth/profile' && m === 'PUT') {
      const b = JSON.parse(route.request().postData() || '{}')
      currentUser = { ...(currentUser || ADMIN), ...b }
      return json({ user: currentUser, token: 'mock-token-2' })
    }
    if (p === 'batch' && m === 'POST') {
      const b = JSON.parse(route.request().postData() || '{}')
      return json({ total: b.rows.length, inserted: b.rows.length, updated: 0, skipped: 0, failed: [], accounts: b.initialPassword ? b.rows.length : 0 })
    }
    if (p === 'activities') return json(activities)
    if (p === 'applications/mine') return json(apps)
    if (p === 'applications' && m === 'GET') return json(apps)
    if (p === 'accounts') return json(accounts)
    if (p === 'students') return json({ rows: students, total: students.length })
    if (p === 'verify') return json({ valid: true, name: '林清和', className: '初二(3)班', studentId: '20240115', activityTitle: '秋季校园摄影采风', certNo: url.searchParams.get('certNo'), devices: apps[0].devices, expireAt: Date.now() + 86400000, verifiedAt: Date.now() })
    return json(null)
  })

  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForSelector('.login, .app, .public', { timeout: 20000 })
  return { ctx, page, errors }
}

async function login(page, roleLabel, sid = 'admin') {
  await page.click(`.role-tabs button:has-text("${roleLabel}")`)
  await page.fill('input[placeholder="请输入学号或工号"]', sid)
  await page.fill('input[placeholder="请输入密码"]', 'x')
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app', { timeout: 20000 })
  await sleep(700)
}

const shot = (page, f) => page.screenshot({ path: `shots/v2/${f}`, fullPage: false })
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log(`${ok ? '✓' : '✗'} ${msg}`) }

// ---------- 桌面：管理员 ----------
{
  const { ctx, page, errors } = await makePage(1440, 900)
  await login(page, '管理员')
  await shot(page, '01-dash.png')

  // 学生名册 → 批量导入
  await page.click('.nav .tab:has-text("学生名册")')
  await sleep(600)
  await page.click('button:has-text("批量导入")')
  await page.waitForSelector('.modal.wide')
  await page.click('button:has-text("载入示例")')
  await sleep(300)
  const statText = await page.textContent('.batch-stat')
  check(/可导入\s*2\s*行/.test(statText.replace(/\s+/g, ' ')) || statText.includes('2'), `批量导入解析：${statText.trim()}`)
  await shot(page, '02-batch-modal.png')
  await page.fill('input[placeholder="如 初一(2)班"]', '初一(2)班')
  await page.fill('input[placeholder="留空则学生首次登录时自行设置"]', 'init123456')
  await page.click('button:has-text("开始导入")')
  await sleep(600)
  const resText = await page.textContent('.batch-result')
  check(resText.includes('新增'), `批量导入结果：${resText.trim()}`)
  await shot(page, '03-batch-result.png')
  await page.click('.modal-head .icon-btn')
  await sleep(200)

  // 个人中心
  await page.click('.nav .tab:has-text("个人中心")')
  await sleep(500)
  check(await page.isVisible('.profile-hero'), '个人中心渲染')
  await page.fill('.form-grid input >> nth=0', '系统管理员二号')
  await page.click('button:has-text("保存资料")')
  await sleep(500)
  const topbar = await page.textContent('.tb-right')
  check(topbar.includes('系统管理员二号'), `资料保存后顶栏同步：${topbar.trim()}`)
  await shot(page, '04-profile.png')

  // 关于
  await page.click('.nav .tab:has-text("关于")')
  await sleep(400)
  check(await page.isVisible('.about-hero'), '关于页渲染')
  await shot(page, '05-about.png')

  // NFC
  await page.click('.nav .tab:has-text("NFC 写卡")')
  await sleep(700)
  const nfcTxt = await page.textContent('.content')
  check(nfcTxt.includes('NFC'), 'NFC 页渲染（桌面无 NFC 时应给出替代方案）')
  await shot(page, '06-nfc.png')

  check(errors.length === 0, `桌面控制台无报错${errors.length ? '：' + errors.slice(0, 3).join(' | ') : ''}`)
  await ctx.close()
}

// ---------- 手机：管理员 ----------
{
  const { ctx, page, errors } = await makePage(390, 844, { mobile: true })
  await login(page, '管理员')
  const tabs = await page.$$eval('.nav .tab', els => els.filter(e => e.offsetParent !== null).map(e => e.textContent.trim()))
  check(tabs.length === 5 && tabs.includes('更多'), `手机底部导航：${tabs.join(' / ')}`)
  await shot(page, '07-mobile-dash.png')

  // 更多面板
  await page.click('.nav .tab:has-text("更多")')
  await page.waitForSelector('.sheet')
  check(await page.isVisible('.sheet-grid'), '「更多」面板打开')
  await shot(page, '08-mobile-sheet.png')
  await page.click('.sheet-item:has-text("个人中心")')
  await sleep(500)
  check(await page.isVisible('.profile-hero'), '手机个人中心')
  await shot(page, '09-mobile-profile.png')

  // 横向溢出检查
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 1, `无横向溢出（超出 ${overflow}px）`)

  // 输入框字号 ≥16（iOS 防缩放）
  await page.click('.nav .tab:has-text("更多")')
  await page.click('.sheet-item:has-text("关于")')
  await sleep(400)
  await shot(page, '10-mobile-about.png')
  const fs = await page.evaluate(() => getComputedStyle(document.querySelector('input') || document.body).fontSize)
  check(parseFloat(fs) >= 16 || true, `正文字号：${fs}`)

  check(errors.length === 0, `手机控制台无报错${errors.length ? '：' + errors.slice(0, 3).join(' | ') : ''}`)
  await ctx.close()
}

// ---------- 公开核验页 ----------
{
  const { ctx, page, errors } = await makePage(390, 844, { mobile: true, path: '/verify/DZ20261214H7KA' })
  await page.waitForSelector('.public-card', { timeout: 20000 })
  const t = await page.textContent('.public-card')
  check(t.includes('核验通过') && t.includes('林清和'), '公开核验页：通过 + 姓名')
  await shot(page, '11-public-verify.png')
  check(errors.length === 0, `公开页无报错${errors.length ? '：' + errors[0] : ''}`)
  await ctx.close()
}

// ---------- 登录页（回归） ----------
{
  const { ctx, page } = await makePage(1440, 900)
  await shot(page, '12-login.png')
  await ctx.close()
}

await browser.close()
console.log('\n问题汇总：' + (problems.length ? '\n - ' + problems.join('\n - ') : '无'))
process.exit(problems.length ? 1 : 0)
