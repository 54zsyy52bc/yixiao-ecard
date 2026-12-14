// v2.3.0 验收：初始密码=学号、管理员重置、教师活动权限
const BASE = process.env.BASE || 'https://yixiao-ecard.pages.dev'
const TAG = 'V23'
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
const login = async (studentId, password, role = 'student', code = '') =>
  call('POST', '/auth/login', '', { studentId, password, role, code })

const admin = await login('admin', '8649344274', 'admin')
okp(admin.status === 200, '管理员登录', admin.error || '')
const AT = admin.data.token

// 清理历史残留
const accs0 = await call('GET', '/accounts', AT)
for (const u of (accs0.data || []).filter(x => String(x.studentId || '').startsWith(TAG))) {
  await call('DELETE', `/accounts/${u.id}`, AT)
}
const acts0 = await call('GET', '/activities')
for (const a of (acts0.data || []).filter(x => String(x.title || '').startsWith(TAG))) {
  await call('DELETE', `/activities/${a.id}`, AT)
}
const stf0 = await call('GET', '/staff?pageSize=200', AT)
for (const s of (stf0.data?.rows || []).filter(x => String(x.teacherId || '').startsWith(TAG))) {
  await call('DELETE', `/staff/${s.id}`, AT)
}

// ---------- 1. 批量导入学生即建档，初始密码=学号 ----------
const students = [
  { studentId: `${TAG}01`, name: `${TAG}甲`, gender: '男', className: '测试班' },
  { studentId: `${TAG}02`, name: `${TAG}乙`, gender: '女', className: '测试班' },
]
const imp = await call('POST', '/batch', AT, { table: 'students', rows: students, mode: 'skip' })
okp(imp.status === 200 && imp.data.accounts === 2, '导入学生即创建账号', JSON.stringify(imp.data || imp.error))

const acc1 = await call('GET', '/accounts', AT)
const s1 = (acc1.data || []).find(a => a.studentId === `${TAG}01`)
okp(!!s1 && s1.hasAccount === true, '账号列表含新学生', `${s1?.role}`)
okp(!!s1 && s1.defaultPassword === true, '标记为初始密码状态', `defaultPassword=${s1?.defaultPassword}`)

// ---------- 2. 用学号登录 ----------
const l1 = await login(`${TAG}01`, `${TAG}01`)
okp(l1.status === 200 && !!l1.data.token, '初始密码（学号）登录成功', l1.error || '')
const ST1 = l1.data.token, S1ID = l1.data.user.id

const l1bad = await login(`${TAG}01`, 'wrong-password')
okp(l1bad.status === 401 && l1bad.code === 'BAD_PWD' && String(l1bad.error || '').includes('学号'), '错误密码被拒且提示初始密码为学号', l1bad.error)

// ---------- 3. 学生自行改密后初始密码失效 ----------
const ch = await call('POST', '/auth/change-password', ST1, { oldPassword: `${TAG}01`, newPassword: 'stu123456' })
okp(ch.status === 200, '用初始密码改密成功', ch.error || '')
const l2 = await login(`${TAG}01`, 'stu123456')
okp(l2.status === 200, '新密码可登录', l2.error || '')
const l3 = await login(`${TAG}01`, `${TAG}01`)
okp(l3.status === 401, '改密后学号不再可登录', `http=${l3.status}`)

const acc2 = await call('GET', '/accounts', AT)
const s1b = (acc2.data || []).find(a => a.studentId === `${TAG}01`)
okp(s1b?.defaultPassword === false, '列表显示已自定义密码', `defaultPassword=${s1b?.defaultPassword}`)

// ---------- 4. 管理员重置为学号 ----------
const rs = await call('POST', `/accounts/${s1.id}/reset-password`, AT, {})
okp(rs.status === 200 && rs.data.defaultPassword === true, '重置为学号', rs.data?.message || rs.error)
const l4 = await login(`${TAG}01`, `${TAG}01`)
okp(l4.status === 200, '重置后可用学号登录', l4.error || '')
const l5 = await login(`${TAG}01`, 'stu123456')
okp(l5.status === 401, '重置后旧密码失效', `http=${l5.status}`)

// ---------- 5. 重置为自定义密码 ----------
const rc0 = await call('POST', `/accounts/${s1.id}/reset-password`, AT, { password: '123' })
okp(rc0.status === 400, '自定义密码过短被拒', `http=${rc0.status}`)
const rc = await call('POST', `/accounts/${s1.id}/reset-password`, AT, { password: 'temp654321' })
okp(rc.status === 200 && rc.data.defaultPassword === false, '重置为自定义密码', rc.data?.message || rc.error)
okp((await login(`${TAG}01`, 'temp654321')).status === 200, '自定义密码可登录')

// ---------- 6. 教师端活动权限 ----------
await call('POST', '/batch', AT, {
  table: 'staff', rows: [{ teacherId: `${TAG}T1`, name: `${TAG}老师`, gender: '女', subject: '摄影', title: '教师', whitelist: 1 }], mode: 'skip',
})
const tl = await login(`${TAG}T1`, 'teach123456', 'teacher')
okp(tl.status === 200, '教师登录', tl.error || '')
const TT = tl.data.token

const now = Date.now()
const ca = await call('POST', '/activities', TT, {
  title: `${TAG} 教师建活动`, subject: '摄影', teacher: `${TAG}老师`, location: '体育馆',
  startAt: now, endAt: now + 2 * 86400000, deadlineAt: now + 2 * 86400000, quota: 10,
  deviceTypes: '手机、相机', consentRequired: 1, summary: '教师权限验收', joined: 0, status: 'open',
})
okp(ca.status === 200 && !!ca.data.id, '教师可创建活动', ca.error || `id=${ca.data?.id}`)
const ACT = ca.data.id

const pa = await call('PUT', `/activities/${ACT}`, TT, { status: 'paused' })
okp(pa.status === 200 && pa.data.status === 'paused', '教师可暂停报名', `status=${pa.data?.status}`)
const afterPause = (await call('GET', `/activities/${ACT}`)).data
okp(afterPause.paused === true && afterPause.enabled === false && afterPause.statusText === '已暂停', '暂停后不可报名', `${afterPause.statusText} enabled=${afterPause.enabled}`)

const ra = await call('PUT', `/activities/${ACT}`, TT, { status: 'open' })
okp(ra.status === 200 && (await call('GET', `/activities/${ACT}`)).data.enabled === true, '教师可恢复报名')

// 教师不能越权改其它表
const badStud = await call('POST', '/students', TT, { studentId: `${TAG}99`, name: '越权' })
okp(badStud.status === 403, '教师不能新增学生名册', `http=${badStud.status}`)
const badStaff = await call('DELETE', `/staff/${(await call('GET', '/staff?pageSize=200', AT)).data.rows.find(r => r.teacherId === `${TAG}T1`).id}`, TT)
okp(badStaff.status === 403, '教师不能删除教职工', `http=${badStaff.status}`)
const badAcc = await call('GET', '/accounts', TT)
okp(badAcc.status === 403, '教师不能读账号管理', `http=${badAcc.status}`)
const badReset = await call('POST', `/accounts/${s1.id}/reset-password`, TT, {})
okp(badReset.status === 403, '教师不能重置密码', `http=${badReset.status}`)

// 学生不能建活动
const stuAct = await call('POST', '/activities', ST1, { title: `${TAG} 学生越权` })
okp(stuAct.status === 403, '学生不能创建活动', `http=${stuAct.status}`)

// 未登录不能建活动
const anonAct = await call('POST', '/activities', '', { title: `${TAG} 匿名` })
okp(anonAct.status === 401 || anonAct.status === 403, '未登录不能创建活动', `http=${anonAct.status}`)

// 教师删除活动
const da = await call('DELETE', `/activities/${ACT}`, TT)
okp(da.status === 200, '教师可删除活动', `http=${da.status}`)

// 管理员仍可建 / 删
const ca2 = await call('POST', '/activities', AT, { title: `${TAG} 管理员活动`, startAt: now, deadlineAt: now + 86400000, quota: 5 })
okp(ca2.status === 200, '管理员创建活动不受影响', ca2.error || '')
okp((await call('DELETE', `/activities/${ca2.data.id}`, AT)).status === 200, '管理员删除活动不受影响')

// ---------- 清理 ----------
for (const a of ((await call('GET', '/activities')).data || []).filter(x => String(x.title).startsWith(TAG))) {
  await call('DELETE', `/activities/${a.id}`, AT)
}
for (const u of ((await call('GET', '/accounts', AT)).data || []).filter(x => String(x.studentId).startsWith(TAG))) {
  const apps = (await call('GET', '/applications?status=', AT)).data || []
  for (const a of apps.filter(x => x.ownerStudentId === u.studentId)) await call('DELETE', `/applications/${a.id}`, AT)
  await call('DELETE', `/accounts/${u.id}`, AT)
}
for (const s of ((await call('GET', '/staff?pageSize=200', AT)).data?.rows || []).filter(x => String(x.teacherId).startsWith(TAG))) {
  await call('DELETE', `/staff/${s.id}`, AT)
}
const left = ((await call('GET', '/accounts', AT)).data || []).filter(x => String(x.studentId).startsWith(TAG))
const leftAct = ((await call('GET', '/activities')).data || []).filter(x => String(x.title).startsWith(TAG))
okp(left.length === 0 && leftAct.length === 0, '测试数据清理干净', `账号${left.length} 活动${leftAct.length}`)

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
process.exit(fail ? 1 : 0)
