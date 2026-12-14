import { chromium } from 'playwright-core'
const BASE = 'https://yixiao-ecard.pages.dev'
const ROOT = 'C:/Users/Administrator/WorkBuddy/2026-12-12-17-14-29/e-card'
const TAG = 'U23'
let pass = 0, fail = 0
const okp = (c, m, x = '') => { c ? (pass++, console.log('  ✓', m, x)) : (fail++, console.log('  ✗', m, x)) }

const call = async (method, path, token, body) => {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const r = await fetch(`${BASE}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  return { status: r.status, data: d.data, error: d.error, code: d.code }
}

const AT = (await call('POST', '/auth/login', '', { studentId: 'admin', password: '8649344274', role: 'admin' })).data.token

// 先清理上次残留
for (const u of ((await call('GET', '/accounts', AT)).data || []).filter(x => String(x.studentId).startsWith(TAG))) {
  for (const a of ((await call('GET', '/applications?status=', AT)).data || []).filter(x => x.ownerStudentId === u.studentId)) {
    await call('DELETE', `/applications/${a.id}`, AT)
  }
  await call('DELETE', `/accounts/${u.id}`, AT)
}
for (const s of ((await call('GET', '/staff?pageSize=200', AT)).data?.rows || []).filter(x => String(x.teacherId).startsWith(TAG))) {
  await call('DELETE', `/staff/${s.id}`, AT)
}
for (const a of ((await call('GET', '/activities')).data || []).filter(x => String(x.title).startsWith(TAG))) {
  await call('DELETE', `/activities/${a.id}`, AT)
}

// 准备：一个学生、一个教师
await call('POST', '/batch', AT, { table: 'students', rows: [{ studentId: `${TAG}01`, name: `${TAG}同学`, gender: '男', className: '测试班' }], mode: 'skip' })
await call('POST', '/batch', AT, { table: 'staff', rows: [{ teacherId: `${TAG}T1`, name: `${TAG}老师`, gender: '女', subject: '摄影', title: '教师', whitelist: 1 }], mode: 'skip' })
const tl = await call('POST', '/auth/login', '', { studentId: `${TAG}T1`, password: 'teach123456', role: 'teacher' })
okp(tl.status === 200, '教师账号就绪', tl.error || '')

const b = await chromium.launch({ channel: 'msedge', headless: true })
const errs = []

// ---------- 登录页：学生初始密码提示 ----------
const ctx0 = await b.newContext({ viewport: { width: 1360, height: 900 } })
const p0 = await ctx0.newPage()
p0.on('pageerror', e => errs.push('login: ' + e.message))
await p0.goto(BASE, { waitUntil: 'networkidle' })
const hint = await p0.$eval('.field-hint', e => e.textContent).catch(() => '')
okp(hint.includes('学号'), '登录页提示初始密码为学号', hint)
const ph = await p0.getAttribute('.login-panel input[type=password]', 'placeholder')
okp(ph === '初始密码为学号', '密码框占位文案', ph)
await p0.screenshot({ path: `${ROOT}/shots/v23/01-login-hint.png` })

// 学生用学号直接登录（新窗口）
const sctx = await b.newContext({ viewport: { width: 1360, height: 900 } })
const sp = await sctx.newPage()
sp.on('pageerror', e => errs.push('student: ' + e.message))
await sp.goto(BASE, { waitUntil: 'networkidle' })
await sp.fill('.login-panel input[placeholder="请输入学号或工号"]', `${TAG}01`)
await sp.fill('.login-panel input[type=password]', `${TAG}01`)
await sp.click('.login-panel button[type=submit]')
const sOk = await sp.waitForSelector('.content', { timeout: 20000 }).then(() => true).catch(() => false)
okp(sOk, '学生用学号可直接登录')

// ---------- 管理员：账号管理重置密码 ----------
const actx = await b.newContext({ viewport: { width: 1440, height: 950 } })
const ap = await actx.newPage()
ap.on('pageerror', e => errs.push('admin: ' + e.message))
ap.on('dialog', d => d.accept())
await ap.goto(BASE, { waitUntil: 'networkidle' })
await ap.click('.role-tabs button:has-text("管理员")')
await ap.fill('.login-panel input[placeholder="请输入学号或工号"]', 'admin')
await ap.fill('.login-panel input[type=password]', '8649344274')
await ap.click('.login-panel button[type=submit]')
await ap.waitForSelector('.content')
await ap.click('.nav .tab:has-text("账号管理")')
await ap.waitForSelector('.table-wrap table')
await ap.waitForTimeout(700)
const note = await ap.$eval('.pwd-note', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '')
okp(note.includes('初始密码'), '账号管理提示初始密码规则', note.slice(0, 40))
const tiles = await ap.$$eval('.tile-t', els => els.map(e => e.textContent))
okp(tiles.includes('初始密码'), '统计磁贴含「初始密码」', tiles.join('/'))
const pwBadges = await ap.$$eval('tbody tr', rows => rows.slice(0, 12).map(r => r.innerText.replace(/\s+/g, ' ')))
console.log('  名单示例:', pwBadges.slice(0, 3))
await ap.screenshot({ path: `${ROOT}/shots/v23/02-accounts.png`, fullPage: true })

// 找到测试学生行，重置
const row = ap.locator('tbody tr', { hasText: `${TAG}01` }).first()
okp(await row.count() > 0, '找到测试学生行')
await row.locator('button[title="重置密码"]').click()
await ap.waitForSelector('.pwd-reset-default')
await ap.screenshot({ path: `${ROOT}/shots/v23/03-reset-modal.png` })
const defTxt = await ap.$eval('.pwd-reset-default', e => e.textContent.replace(/\s+/g, ' '))
okp(defTxt.includes(`${TAG}01`), '弹窗展示重置后的学号密码', defTxt.slice(0, 50))
await ap.click('.pwd-reset-default button')
await ap.waitForTimeout(1500)
const toastTxt = await ap.$eval('.toast', e => e.textContent).catch(() => '')
okp(toastTxt.includes('重置'), '重置成功提示', toastTxt)
const rowTxt = await ap.locator('tbody tr', { hasText: `${TAG}01` }).first().innerText()
okp(rowTxt.includes('初始'), '列表状态变为初始密码', rowTxt.replace(/\s+/g, ' ').slice(0, 60))

// 自定义密码
await ap.locator('tbody tr', { hasText: `${TAG}01` }).first().locator('button[title="重置密码"]').click()
await ap.waitForSelector('.pwd-reset-custom input')
await ap.fill('.pwd-reset-custom input', 'temp123456')
await ap.click('.pwd-reset-custom button')
await ap.waitForTimeout(1500)
const rowTxt2 = await ap.locator('tbody tr', { hasText: `${TAG}01` }).first().innerText()
okp(rowTxt2.includes('已自定义'), '自定义密码后状态更新', rowTxt2.replace(/\s+/g, ' ').slice(0, 60))
await ap.screenshot({ path: `${ROOT}/shots/v23/04-accounts-after.png`, fullPage: true })

// ---------- 教师端：活动管理 ----------
const tctx = await b.newContext({ viewport: { width: 1440, height: 950 } })
const tp = await tctx.newPage()
tp.on('pageerror', e => errs.push('teacher: ' + e.message))
tp.on('dialog', d => d.accept())
await tp.goto(BASE, { waitUntil: 'networkidle' })
await tp.click('.role-tabs button:has-text("教师")')
await tp.fill('.login-panel input[placeholder="请输入学号或工号"]', `${TAG}T1`)
await tp.fill('.login-panel input[type=password]', 'teach123456')
await tp.click('.login-panel button[type=submit]')
await tp.waitForSelector('.content', { timeout: 20000 })
await tp.click('.nav .tab:has-text("活动管理")')
await tp.waitForTimeout(900)
const newBtn = await tp.$('.page-head button:has-text("新建活动")')
okp(!!newBtn, '教师可见「新建活动」')

await tp.click('button:has-text("新建活动")')
await tp.waitForSelector('.modal.wide')
const preTeacher = await tp.inputValue('.form-grid .field:nth-child(3) input')
okp(preTeacher === `${TAG}老师`, '新建表单默认填入本人为负责教师', preTeacher)
await tp.fill('.field.full input[required]', `${TAG} 教师界面活动`)
await tp.fill('.field.full textarea', '教师端活动创建验收')
await tp.screenshot({ path: `${ROOT}/shots/v23/05-teacher-new.png` })
await tp.click('.modal-actions button[type=submit]')
await tp.waitForTimeout(1800)
const card = tp.locator('.act-card', { hasText: `${TAG} 教师界面活动` })
okp(await card.count() > 0, '教师创建活动成功')
await tp.screenshot({ path: `${ROOT}/shots/v23/06-teacher-created.png`, fullPage: true })

// 暂停
await card.locator('button[title="暂停报名"]').click()
await tp.waitForTimeout(1500)
const badge = await card.locator('.badge', { hasText: '已暂停' }).count()
okp(badge > 0, '暂停后显示已暂停徽标')
const resumeBtn = await card.locator('button[title="恢复报名"]').count()
okp(resumeBtn > 0, '出现恢复报名按钮')
await tp.screenshot({ path: `${ROOT}/shots/v23/07-teacher-paused.png`, fullPage: true })

// 恢复
await card.locator('button[title="恢复报名"]').click()
await tp.waitForTimeout(1500)
okp(await card.locator('button[title="暂停报名"]').count() > 0, '恢复报名成功')

// 学生端：暂停的活动仍在列表但不可报名，接口也拒绝
await tp.locator('.act-card', { hasText: `${TAG} 教师界面活动` }).locator('button[title="暂停报名"]').click()
await tp.waitForTimeout(1200)
await sp.reload({ waitUntil: 'networkidle' })
await sp.click('.nav .tab:has-text("活动报名")')
await sp.waitForTimeout(1200)
const stuCard = sp.locator('.act-card', { hasText: `${TAG} 教师界面活动` })
okp(await stuCard.count() > 0, '暂停的活动仍在学生列表可见', `count=${await stuCard.count()}`)
okp(await stuCard.locator('.badge', { hasText: '已暂停' }).count() > 0, '学生端显示「已暂停」徽标')
okp(await stuCard.locator('button:has-text("立即报名")').isDisabled(), '学生端报名按钮禁用')
await sp.screenshot({ path: `${ROOT}/shots/v23/09-student-paused.png`, fullPage: true })

const sTok = (await call('POST', '/auth/login', '', { studentId: `${TAG}01`, password: 'temp123456', role: 'student' }))
const pausedAct = ((await call('GET', '/activities')).data || []).find(x => x.title === `${TAG} 教师界面活动`)
const applyPaused = await call('POST', '/applications', sTok.data.token, {
  type: 'activity', activityId: pausedAct.id, name: `${TAG}同学`, className: '测试班',
  phone: '13000000077', devices: [{ type: '手机', brand: 'Apple', model: '13' }],
})
okp(applyPaused.status === 400 && applyPaused.code === 'ACT_CLOSED', '接口拒绝向已暂停活动报名', `${applyPaused.status} ${applyPaused.error}`)

// 删除
await tp.locator('.act-card', { hasText: `${TAG} 教师界面活动` }).locator('button[title="删除活动"]').click()
await tp.waitForTimeout(1800)
const gone = await tp.locator('.act-card', { hasText: `${TAG} 教师界面活动` }).count()
okp(gone === 0, '教师删除活动成功')

// ---------- 移动端登录提示 ----------
const m = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
const mp = await m.newPage()
await mp.goto(BASE, { waitUntil: 'networkidle' })
await mp.waitForSelector('.field-hint')
okp(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '移动端登录页无横向溢出')
await mp.screenshot({ path: `${ROOT}/shots/v23/08-mobile-login.png`, fullPage: true })

// ---------- 清理 ----------
for (const u of ((await call('GET', '/accounts', AT)).data || []).filter(x => String(x.studentId).startsWith(TAG))) {
  for (const a of ((await call('GET', '/applications?status=', AT)).data || []).filter(x => x.ownerStudentId === u.studentId)) {
    await call('DELETE', `/applications/${a.id}`, AT)
  }
  await call('DELETE', `/accounts/${u.id}`, AT)
}
for (const s of ((await call('GET', '/staff?pageSize=200', AT)).data?.rows || []).filter(x => String(x.teacherId).startsWith(TAG))) {
  await call('DELETE', `/staff/${s.id}`, AT)
}
for (const a of ((await call('GET', '/activities')).data || []).filter(x => String(x.title).startsWith(TAG))) {
  await call('DELETE', `/activities/${a.id}`, AT)
}
console.log('页面异常:', errs.length ? errs.slice(0, 6) : '无')
console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
await b.close()
process.exit(fail ? 1 : 0)
