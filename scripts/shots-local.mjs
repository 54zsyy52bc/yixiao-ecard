/**
 * 本地预览 + 接口模拟截图，用于核对界面（不依赖线上网络）
 * 前置：npx vite preview --port 4173
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const BASE = 'http://localhost:4173'
await fs.mkdir('shots', { recursive: true })

const ADMIN = { id: 'u_admin', studentId: 'admin', name: '系统管理员', role: 'admin', className: '', phone: '', title: '管理员' }
const STU = { id: 'u_stu', studentId: '20240115', name: '林清和', role: 'student', className: '初二(3)班', phone: '13800001111', title: '学生' }

const activities = [
  { id: 'a1', title: '秋季校园摄影采风', subject: '摄影', teacher: '王敏', teacherTitle: '摄影社指导教师', location: '校园中心广场',
    summary: '记录秋日校园光影，参与者需自备拍摄设备，现场统一登记。', notice: '请提前 10 分钟到场签到。',
    startAt: Date.now() + 86400000, endAt: Date.now() + 86400000 + 14400000, deadlineAt: Date.now() + 72000000,
    deviceTypes: ['手机', '相机'], quota: 30, joined: 18,
    viewStatus: 'open', statusText: '报名中', tagClass: 'tag-ok', actionText: '立即报名',
    enabled: true, countdownText: '距截止 20 小时', dateText: '12-14 08:00-12:00', deadlineText: '12-14 07:00 截止',
    deviceText: '手机 / 相机', quotaText: '18 / 30', percent: 60, hasPhone: true, consentRequired: true, consentText: '需家长知情同意' },
  { id: 'a2', title: '物理组教具模型制作', subject: '物理', teacher: '陈立', teacherTitle: '物理教研组长', location: '实验楼 302',
    summary: '分组制作力学演示模型，允许携带平板查阅资料。',
    startAt: Date.now() + 3 * 86400000, endAt: Date.now() + 3 * 86400000 + 7200000, deadlineAt: Date.now() + 2 * 86400000,
    deviceTypes: ['平板'], quota: 24, joined: 24,
    viewStatus: 'closed', statusText: '已满员', tagClass: 'tag-warn', actionText: '名额已满',
    enabled: false, countdownText: '已停止报名', dateText: '12-16 14:00-16:00', deadlineText: '12-15 23:59 截止',
    deviceText: '平板', quotaText: '24 / 24', percent: 100, hasPhone: false, consentRequired: false, consentText: '无需家长同意' },
  { id: 'a3', title: '英语角 · 校园采访', subject: '英语', teacher: 'Linda', teacherTitle: '外教', location: '图书馆中庭',
    summary: '分组完成校园英文采访并剪辑成短视频。',
    startAt: Date.now() + 5 * 86400000, endAt: Date.now() + 5 * 86400000 + 5400000, deadlineAt: Date.now() + 4 * 86400000,
    deviceTypes: ['手机', '相机'], quota: 40, joined: 9,
    viewStatus: 'open', statusText: '报名中', tagClass: 'tag-ok', actionText: '立即报名',
    enabled: true, countdownText: '距截止 3 天', dateText: '12-18 15:30-17:00', deadlineText: '12-17 12:00 截止',
    deviceText: '手机 / 相机', quotaText: '9 / 40', percent: 23, hasPhone: true, consentRequired: true, consentText: '需家长知情同意' },
]

const apps = [
  { id: 'p1', name: '林清和', studentId: '20240115', className: '初二(3)班', type: 'activity', typeText: '活动申请',
    activityId: 'a1', activityTitle: '秋季校园摄影采风', reason: '', status: 'approved', statusText: '已通过',
    tagClass: 'tag-ok', typeClass: 'tag-brand', deviceCount: 2, deviceText: 'Apple iPhone 15、Sony A6700',
    devices: [{ type: '手机', brand: 'Apple', model: 'iPhone 15', sn: 'F2LX9K3Q1', proof: '' }, { type: '相机', brand: 'Sony', model: 'A6700', sn: 'S01-88231', proof: '' }],
    consentRequired: true, consentAgreed: true, consentText: '已签署', consentClass: 'tag-ok',
    parentText: '林建国 · 13800001111', certNo: 'DZ20261214H7KA', expireAt: Date.now() + 5 * 86400000,
    createdText: '2 小时前', createdFull: '2026-12-13 15:42', periodText: '12-14 08:00-12:00', nameInitial: '林',
    expireText: '2026-12-18', reviewText: '2026-12-13 16:10', reviewed: true, canReview: false, phone: '13800001111' },
  { id: 'p2', name: '周予安', studentId: '20240208', className: '初三(1)班', type: 'self', typeText: '自助申请',
    activityId: '', activityTitle: '', reason: '上下学途中与家长联系需要。', status: 'pending', statusText: '待审批',
    tagClass: 'tag-warn', typeClass: 'tag-grey', deviceCount: 1, deviceText: 'Huawei Mate 60',
    devices: [{ type: '手机', brand: 'Huawei', model: 'Mate 60', sn: 'HW-77120', proof: '' }],
    consentRequired: true, consentAgreed: false, consentText: '未签署', consentClass: 'tag-bad',
    parentText: '—', certNo: '', expireAt: 0, createdText: '昨天', createdFull: '2026-12-12 09:20',
    periodText: '12-13 07:30-17:30', nameInitial: '周', expireText: '—', reviewText: '', reviewed: false, canReview: true, phone: '13700002222' },
]

const accounts = [
  { id: 'u_admin', studentId: 'admin', name: '系统管理员', role: 'admin', className: '', phone: '', subject: '', appCount: 0, pendingCount: 0, approvedCount: 0 },
  { id: 'u_stu', studentId: '20240115', name: '林清和', role: 'student', className: '初二(3)班', phone: '13800001111', subject: '', appCount: 3, pendingCount: 1, approvedCount: 2 },
  { id: 'u_t', studentId: 'T1024', name: '王敏', role: 'teacher', className: '摄影', phone: '13900002222', subject: '摄影', appCount: 0, pendingCount: 0, approvedCount: 0 },
]

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function makePage(width, height, mobile = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  let currentUser = null
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const p = url.pathname.replace(/^\/api\//, '')
    const m = route.request().method()
    const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data }) })
    if (p === 'auth/login') {
      const body = JSON.parse(route.request().postData() || '{}')
      currentUser = body.role === 'student' ? STU : { ...ADMIN, role: body.role || 'admin' }
      return json({ token: 'mock-token-123', user: currentUser })
    }
    if (p === 'auth/me') return json({ user: currentUser || ADMIN })
    if (p === 'activities') return json(activities)
    if (p === 'applications/mine') return json([apps[0]])
    if (p === 'applications' && m === 'GET') return json(apps)
    if (p === 'accounts' && m === 'GET') return json(accounts)
    if (p === 'students') return json({ rows: [{ id: 's1', studentId: '20240115', name: '林清和', className: '初二(3)班', gender: '女', phone: '13800001111' }], total: 1 })
    if (p === 'verify') return json({ valid: true, name: '林清和', className: '初二(3)班', studentId: '20240115', activityTitle: '秋季校园摄影采风', certNo: url.searchParams.get('certNo') || 'DZ20261214H7KA', deviceCount: 2, devices: apps[0].devices, expireAt: Date.now() + 86400000 })
    return json(null)
  })
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForSelector('.login, .app', { timeout: 20000 })
  return { ctx, page }
}

async function login(page, sid, pw, roleLabel) {
  if (roleLabel) await page.click(`.role-tabs button:has-text("${roleLabel}")`)
  await page.fill('input[placeholder="请输入学号或工号"]', sid)
  await page.fill('input[placeholder="请输入密码"]', pw)
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app', { timeout: 20000 })
  await sleep(900)
}

const shot = (page, f) => page.screenshot({ path: `shots/${f}` })

// 登录页
{
  const { ctx, page } = await makePage(1440, 900)
  await shot(page, '01-login-desktop.png')
  await ctx.close()
}
// 管理员
{
  const { ctx, page } = await makePage(1440, 900)
  await login(page, 'admin', 'x', '管理员')
  await shot(page, '02-dashboard-desktop.png')
  for (const [label, file] of [['活动管理', '03-activities-desktop.png'], ['申请审批', '04-review-desktop.png'], ['账号管理', '05-accounts-desktop.png'], ['学生名册', '06-students-desktop.png']]) {
    await page.click(`.nav .tab:has-text("${label}")`)
    await sleep(800)
    await shot(page, file)
  }
  await ctx.close()
}
// 学生
{
  const { ctx, page } = await makePage(1440, 900)
  await login(page, '20240115', 'x', '学生')
  await shot(page, '07-dashboard-student.png')
  await page.click('.nav .tab:has-text("活动报名")')
  await sleep(800)
  await shot(page, '08-activities-student.png')
  await page.click('.nav .tab:has-text("我的申请")')
  await sleep(800)
  await shot(page, '09-mine-student.png')
  await page.click('.nav .tab:has-text("扫码核验")')
  await sleep(1000)
  await shot(page, '10-verify-student.png')
  await ctx.close()
}
// 平板
{
  const { ctx, page } = await makePage(834, 1000)
  await login(page, 'admin', 'x', '管理员')
  await shot(page, '11-dashboard-tablet.png')
  await ctx.close()
}
// 手机
{
  const { ctx, page } = await makePage(390, 844, true)
  await shot(page, '12-login-mobile.png')
  await login(page, 'admin', 'x', '管理员')
  await shot(page, '13-dashboard-mobile.png')
  await page.click('.nav .tab:has-text("活动管理")')
  await sleep(800)
  await shot(page, '14-activities-mobile.png')
  await ctx.close()
}

await browser.close()
console.log('本地截图完成')
