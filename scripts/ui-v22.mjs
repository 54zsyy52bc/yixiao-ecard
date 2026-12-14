// v2.2.0 界面验收：报名时生成同意书（分享/下载/打印）、撤回、撤销、删除、ekt 标识
import fs from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = 'https://yixiao-ecard.pages.dev'
const PW_ADMIN = '8649344274'
const TAG = 'U22'
const ROOT = 'C:/Users/Administrator/WorkBuddy/2026-12-12-17-14-29/e-card'
const DL = `${ROOT}/tmp-dl`
fs.mkdirSync(DL, { recursive: true })
let pass = 0, fail = 0
const okp = (c, m, x = '') => { c ? (pass++, console.log('  ✓', m, x)) : (fail++, console.log('  ✗', m, x)) }

async function call(method, path, token, body) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const d = await res.json().catch(() => ({}))
  return { status: res.status, data: d.data, error: d.error, code: d.code }
}

// ---- 准备数据 ----
const al = await call('POST', '/auth/login', '', { studentId: 'admin', password: PW_ADMIN, role: 'admin' })
const AT = al.data.token
const now = Date.now()
const act = await call('POST', '/activities', AT, {
  title: `${TAG} 界面验收活动`, subject: '摄影', teacher: '验收教师', location: '体育馆',
  startAt: now, endAt: now + 2 * 86400000, deadlineAt: now + 2 * 86400000, quota: 20,
  deviceTypes: '手机、相机', consentRequired: 1, summary: '界面验收用，结束即删',
})
const ACT = act.data.id
await call('POST', '/batch', AT, {
  table: 'students', rows: [{ studentId: `${TAG}01`, name: `${TAG}同学`, gender: '女', className: '高二(3)班' }],
  mode: 'skip', initialPassword: 'test123456',
})
console.log('== 测试数据就绪', ACT)

const b = await chromium.launch({ channel: 'msedge', headless: true })
const errs = []

// ---- 学生端 ----
const sctx = await b.newContext({ viewport: { width: 1360, height: 950 }, acceptDownloads: true })
const sp = await sctx.newPage()
sp.on('pageerror', e => errs.push('student pageerror: ' + e.message))
sp.on('dialog', d => d.accept())
await sp.goto(BASE, { waitUntil: 'networkidle' })
const logoOk = await sp.$eval('.login-hero', el => !!el).catch(() => false)
const logoImg = await sp.$eval('.login-logo', el => `${el.naturalWidth}x${el.naturalHeight}`).catch(() => '(无)')
okp(logoOk, '登录页渲染', `hero logo ${logoImg}`)

await sp.fill('.login-panel input[placeholder="请输入学号或工号"]', `${TAG}01`)
await sp.fill('.login-panel input[type=password]', 'test123456')
await sp.click('.login-panel button[type=submit]')
await sp.waitForSelector('.content', { timeout: 30000 })
const tbLogo = await sp.$eval('.tb-logo-on-surface', el => `${el.naturalWidth}x${el.naturalHeight}`).catch(() => '(无)')
okp(tbLogo !== '(无)' && tbLogo !== '0x0', '顶栏小图标换成 ekt 且加载成功', tbLogo)

// 报名
await sp.click('.nav .tab:has-text("活动报名")')
await sp.waitForSelector('.act-card')
await sp.click('.act-card button:has-text("立即报名")')
await sp.waitForSelector('.dev-row')
await sp.fill('input[placeholder="品牌"]', 'Apple')
await sp.fill('input[placeholder="型号"]', 'iPhone 13')
await sp.fill('input[placeholder="序列号 / IMEI"]', 'U22SN')
await sp.selectOption('.dev-row select', '手机')
await sp.fill('.dev-main input[placeholder="品牌"]', 'Apple')
okp(true, '进入报名表单并填写设备')

// 生成同意书（新窗口）
const [pop] = await Promise.all([
  sctx.waitForEvent('page', { timeout: 20000 }).catch(() => null),
  sp.click('button:has-text("生成家长知情同意书")'),
])
await sp.waitForSelector('.consent-ready', { timeout: 30000 })
okp(await sp.$('.consent-ready') !== null, '报名页出现「同意书已生成」面板')
okp(await sp.$('.form-hint-line') !== null, '提示草稿不进入审批')
await sp.screenshot({ path: `${ROOT}/shots/v22/01-apply-consent.png`, fullPage: true })

if (pop) {
  await pop.waitForLoadState('networkidle')
  await pop.waitForSelector('.consent-sheet')
  const badges = await pop.$$eval('.consent-toolbar .badge', els => els.map(e => e.textContent.trim()))
  okp(badges.some(t => t.includes('草稿')), '同意书标注为草稿', badges.join(' | '))
  const btns = await pop.$$eval('.consent-toolbar button', els => els.map(e => e.textContent.trim()))
  okp(['分享', '下载', '打印'].every(k => btns.some(t => t.includes(k))), '同意书工具栏含分享/下载/打印', btns.join(' / '))
  const [dl] = await Promise.all([
    pop.waitForEvent('download', { timeout: 20000 }).catch(() => null),
    pop.click('.consent-toolbar button:has-text("下载")'),
  ])
  if (dl) {
    const file = `${DL}/${dl.suggestedFilename()}`
    await dl.saveAs(file)
    const html = fs.readFileSync(file, 'utf8')
    okp(html.includes('家长知情同意书') && html.includes('data:image/png;base64'), '下载的 HTML 含正文与内联标识', dl.suggestedFilename())
  } else okp(false, '下载未触发')
  await pop.screenshot({ path: `${ROOT}/shots/v22/02-consent-draft.png`, fullPage: true })
  await pop.close()
} else okp(false, '同意书页面未弹出（可能被拦截）')

// 提交
await sp.click('button[type=submit]:has-text("提交")')
await sp.waitForSelector('.toast', { timeout: 20000 }).catch(() => {})
await sp.waitForTimeout(1200)
await sp.click('.nav .tab:has-text("我的申请")')
await sp.waitForSelector('table')
await sp.waitForTimeout(600)
const rowText = await sp.$eval('tbody tr', el => el.innerText.replace(/\s+/g, ' '))
okp(rowText.includes('待审批'), '我的申请显示待审批', rowText.slice(0, 60))
await sp.screenshot({ path: `${ROOT}/shots/v22/03-mine-pending.png`, fullPage: true })

// 撤回
await sp.click('tbody tr:first-child button[title="撤回申请"]')
await sp.waitForSelector('.toast', { timeout: 15000 }).catch(() => {})
await sp.waitForTimeout(1500)
const rowText2 = await sp.$eval('tbody tr', el => el.innerText.replace(/\s+/g, ' '))
okp(rowText2.includes('已撤回'), '撤回后状态为已撤回', rowText2.slice(0, 80))

// 删除已撤回记录
const delIcon = await sp.$('tbody tr button[title="删除记录"]')
okp(!!delIcon, '已撤回记录出现删除入口')
if (delIcon) {
  await delIcon.click()
  await sp.waitForTimeout(1500)
  const empty = await sp.$('.empty')
  okp(!!empty, '记录已删除（列表为空）', empty ? await empty.innerText() : '')
}

// ---- 教师端：撤销凭证 ----
// 先由学生走一遍通过流程的数据
const s2 = await call('POST', '/auth/login', '', { studentId: `${TAG}01`, password: 'test123456', role: 'student' })
const ST = s2.data.token
const app = await call('POST', '/applications', ST, {
  type: 'activity', activityId: ACT, name: `${TAG}同学`, className: '高二(3)班', phone: '13000000033',
  devices: [{ type: '手机', brand: 'Huawei', model: 'Mate 60', sn: 'U22-SN' }], reason: '撤销验收',
  consent: { agreed: true, parentName: '家长乙', parentPhone: '13000000034' },
})
const APP = app.data.id
await call('PUT', `/applications/${APP}`, AT, { status: 'approved', reviewNote: '通过' })

const actx = await b.newContext({ viewport: { width: 1360, height: 950 } })
const ap = await actx.newPage()
ap.on('pageerror', e => errs.push('admin pageerror: ' + e.message))
ap.on('dialog', d => d.accept())
await ap.goto(BASE, { waitUntil: 'networkidle' })
await ap.click('.role-tabs button:has-text("管理员")')
await ap.fill('.login-panel input[placeholder="请输入学号或工号"]', 'admin')
await ap.fill('.login-panel input[type=password]', PW_ADMIN)
await ap.click('.login-panel button[type=submit]')
await ap.waitForSelector('.content', { timeout: 30000 })
await ap.click('.nav .tab:has-text("申请审批")')
await ap.waitForSelector('table')
await ap.click('.toolbar button:has-text("已通过")')
await ap.waitForTimeout(1200)
okp((await ap.$$('tbody tr')).length > 0, '审批页有已通过记录')
await ap.click('tbody tr:first-child button[title="撤销凭证"]')
await ap.waitForSelector('.revoke-box')
await ap.fill('.revoke-box textarea', '活动临时取消，凭证作废')
await ap.screenshot({ path: `${ROOT}/shots/v22/04-revoke-reason.png`, fullPage: true })
await ap.click('.revoke-box button:has-text("确认撤销凭证")')
await ap.waitForTimeout(1500)
await ap.click('.toolbar button:has-text("已撤销")')
await ap.waitForTimeout(1200)
const revokedText = await ap.$eval('tbody tr', el => el.innerText.replace(/\s+/g, ' ')).catch(() => '')
okp(revokedText.includes('已撤销') && revokedText.includes('活动临时取消'), '撤销后列表显示原因', revokedText.slice(0, 90))
await ap.screenshot({ path: `${ROOT}/shots/v22/05-revoked-list.png`, fullPage: true })

// 活动管理：删除入口
await ap.click('.nav .tab:has-text("活动管理")')
await ap.waitForSelector('.act-card')
const delBtn = await ap.$('.act-card button[title="删除活动"]')
okp(!!delBtn, '活动卡片有删除入口')
await ap.screenshot({ path: `${ROOT}/shots/v22/06-activities.png`, fullPage: true })

// 移动端同意书
const m = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
const mp = await m.newPage()
await mp.goto(`${BASE}/consent/${APP}`, { waitUntil: 'networkidle' })
await mp.waitForSelector('.consent-sheet')
okp(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) === false, '移动端同意书无横向溢出')
okp(await mp.$('.cs-revoked') !== null, '撤销后同意书出现红字提示')
await mp.screenshot({ path: `${ROOT}/shots/v22/07-consent-mobile-revoked.png`, fullPage: true })

// 清理
await call('DELETE', `/activities/${ACT}`, AT)
const accs = await call('GET', '/accounts')
for (const u of (accs.data || []).filter(x => String(x.studentId || '').startsWith(TAG))) {
  const apps = await call('GET', '/applications?status=')
  for (const a of (apps.data || []).filter(x => x.ownerStudentId === u.studentId)) await call('DELETE', `/applications/${a.id}`, AT)
  await call('DELETE', `/accounts/${u.id}`, AT)
}
console.log('页面异常:', errs.length ? errs.slice(0, 5) : '无')
console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
await b.close()
process.exit(fail ? 1 : 0)
