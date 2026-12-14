// 多管理员 / 细粒度权限 / M1 卡号绑定 —— 线上接口验收
// 用 curl 子进程发请求（走系统代理），Node 只做编排与断言
import { execFileSync } from 'node:child_process'

const BASE = process.env.ECARD_BASE || 'https://yixiao-ecard.pages.dev'
const ADMIN_PW = process.env.ADMIN_PW || '8649344274'

function call(path, { method = 'GET', body, token } = {}) {
  const args = ['-s', '--max-time', '30', '-X', method, `${BASE}/api/${path}`]
  if (body) args.push('-H', 'Content-Type: application/json', '-d', JSON.stringify(body))
  if (token) args.push('-H', `Authorization: Bearer ${token}`)
  let out = ''
  try { out = execFileSync('curl', args, { encoding: 'utf8', timeout: 35000 }) }
  catch (e) { out = e.stdout?.toString() || '' }
  try { return JSON.parse(out) } catch { return { ok: false, error: `解析失败: ${out.slice(0, 160)}` } }
}

let pass = 0, fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`✓ ${name}`) }
  else { fail++; console.log(`✗ ${name}${detail ? ' — ' + detail : ''}`) }
}

const run = async () => {
  console.log(`=== 多管理员 / 权限 / M1 卡号验收 @ ${BASE} ===`)
  const admin = await call('auth/login', { method: 'POST', body: { studentId: 'admin', password: ADMIN_PW, role: 'admin' } })
  const at = admin.data?.token
  check('超管登录', !!at, admin.error)
  if (!at) process.exit(1)
  check('超管权限为 *', (admin.data?.user?.perms || []).includes('*'), JSON.stringify(admin.data?.user?.perms))

  const permsDict = await call('perms')
  check('权限字典可读', permsDict.ok && permsDict.data?.defs?.length === 6, permsDict.error || `mine=${JSON.stringify(permsDict.data?.mine)}`)

  const stamp = String(Date.now()).slice(-7)
  const aid = `TA${stamp}`
  console.log(`-- 测试管理员工号 ${aid}`)

  // 先清掉上一次中断留下的测试数据，保证可重复运行
  const oldAdmins = await call('admins', { token: at })
  for (const x of oldAdmins.data || []) {
    if (x.name === '代管老师' && /^TA\d+$/.test(x.studentId)) await call(`admins/${x.studentId}`, { method: 'DELETE', token: at })
  }
  const oldActs = await call('activities')
  for (const a of oldActs.data || []) {
    if (['权限调整后活动', 'M1 卡测试活动', '越权活动', '停用后活动'].includes(a.title)) await call(`activities/${a.id}`, { method: 'DELETE', token: at })
  }

  // ---------- 创建只带「审批 + 写卡」权限的管理员 ----------
  const made = await call('admins', { method: 'POST', token: at, body: { studentId: aid, name: '代管老师', perms: ['review', 'nfc'], enabled: 1 } })
  check('新增管理员（勾选审批+写卡）', made.ok, made.error)
  const list1 = await call('admins', { token: at })
  const rowA = (list1.data || []).find(x => x.studentId === aid)
  check('管理员列表含新成员且权限正确', !!rowA && rowA.perms.length === 2 && rowA.perms.includes('review') && rowA.perms.includes('nfc'), JSON.stringify(rowA?.perms))

  const bad = await call('admins', { method: 'POST', token: at, body: { studentId: aid, name: 'x', perms: ['review'] } })
  check('重复工号被拒', !bad.ok, bad.error)

  // ---------- 新管理员登录（初始密码 = 工号）----------
  const pwWrong = await call('auth/login', { method: 'POST', body: { studentId: aid, password: 'whatever123', role: 'admin' } })
  check('管理员首次登录须用本人工号', !pwWrong.ok, pwWrong.error)
  const loginA = await call('auth/login', { method: 'POST', body: { studentId: aid, password: aid, role: 'admin' } })
  const aTok = loginA.data?.token
  check('管理员用工号登录成功', !!aTok, loginA.error)

  // ---------- 权限边界 ----------
  const noAcc = await call('accounts', { token: aTok })
  check('无账号权限 → /accounts 403', !noAcc.ok && noAcc.code === 'FORBIDDEN', noAcc.error)
  const noAct = await call('activities', { method: 'POST', token: aTok, body: { title: '越权活动' } })
  check('无活动权限 → 建活动 403', !noAct.ok && noAct.code === 'FORBIDDEN', noAct.error)
  const noAdmins = await call('admins', { token: aTok })
  check('无管理员权限 → /admins 403', !noAdmins.ok && noAdmins.code === 'FORBIDDEN', noAdmins.error)
  const canReview = await call('applications', { token: aTok })
  check('有审批权限 → /applications 200', canReview.ok, canReview.error)

  // ---------- 权限调整立即生效（旧 token 不重登）----------
  const up = await call(`admins/${aid}`, { method: 'PUT', token: at, body: { perms: ['activities'] } })
  check('超管调整权限为仅活动', up.ok, up.error)
  const nowAct = await call('activities', { method: 'POST', token: aTok, body: { title: '权限调整后活动', subject: '信息技术', teacher: '代管老师', deviceTypes: ['手机'] } })
  check('调整后旧 token 立刻可建活动', nowAct.ok, nowAct.error)
  const actId = nowAct.data?.id
  const nowReview = await call('applications', { token: aTok })
  check('权限收回后立刻拒绝审批接口', !nowReview.ok && nowReview.code === 'FORBIDDEN', nowReview.error)

  // ---------- 停用 ----------
  const selfOff = await call(`admins/${aid}`, { method: 'PUT', token: at, body: { enabled: 0 } })
  check('超管停用该管理员', selfOff.ok, selfOff.error)
  const offUse = await call('activities', { method: 'POST', token: aTok, body: { title: '停用后活动' } })
  check('停用后旧 token 立即失效', !offUse.ok && offUse.code === 'FORBIDDEN', offUse.error)
  const offLogin = await call('auth/login', { method: 'POST', body: { studentId: aid, password: aid, role: 'admin' } })
  check('停用后无法登录', !offLogin.ok && offLogin.code === 'ADMIN_DISABLED', offLogin.error)

  const superEdit = await call('admins/admin', { method: 'PUT', token: at, body: { perms: ['review'] } })
  check('超管自身权限不可改', !superEdit.ok, superEdit.error)
  const superDel = await call('admins/admin', { method: 'DELETE', token: at })
  check('超管不可删除', !superDel.ok, superDel.error)
  const selfDel = await call(`admins/${aid}`, { method: 'DELETE', token: aTok })
  check('停用账号也不能自删', !selfDel.ok, selfDel.error)

  // ---------- 一张卡绑一张凭证（M1 兜底）----------
  const sid = `S${stamp}`
  const stu = await call('students', { method: 'POST', token: at, body: { studentId: sid, name: '卡测试', gender: '男', className: '高一(2)班' } })
  check('建学生', stu.ok, stu.error)
  const loginS = await call('auth/login', { method: 'POST', body: { studentId: sid, password: sid, role: 'student' } })
  const sTok = loginS.data?.token
  check('学生用工号（学号）登录', !!sTok, loginS.error)

  const act2 = await call('activities', { method: 'POST', token: at, body: { title: 'M1 卡测试活动', subject: '信息技术', teacher: '系统管理员', deviceTypes: ['手机'], startAt: Date.now() + 86400000, endAt: Date.now() + 172800000 } })
  const act2Id = act2.data?.id
  const app = await call('applications', { method: 'POST', token: sTok, body: {
    type: 'activity', activityId: act2Id, name: '卡测试', className: '高一(2)班',
    devices: [{ type: '手机', brand: '华为', model: 'P40', sn: 'SNM1' }], reason: 'M1 卡测试',
    consent: { agreed: true, parentName: '卡家长', parentPhone: '13900000000', method: '纸质签署' },
  } })
  const appId = app.data?.id
  check('学生提交申报', !!appId, app.error)
  const rv = await call(`applications/${appId}`, { method: 'PUT', token: at, body: { status: 'approved' } })
  const certNo = rv.data?.certNo
  check('审批出证', rv.data?.status === 'approved' && !!certNo, rv.error)

  const badUid = await call('tags', { method: 'POST', token: at, body: { uid: 'ZZ', certNo } })
  check('非法卡号被拒', !badUid.ok && badUid.code === 'BAD_UID', badUid.error)
  const bind = await call('tags', { method: 'POST', token: at, body: { uid: '1a2b3c4d', certNo: certNo.toLowerCase(), note: 'M1 白卡' } })
  check('卡号绑定成功（自动大写/规范化）', bind.ok && bind.data?.uid === '1A2B3C4D', bind.error)
  const bindDup = await call('tags', { method: 'POST', token: at, body: { uid: '1A2B3C4D', certNo } })
  check('同一卡号重复绑定不报错（覆盖）', bindDup.ok, bindDup.error)
  const byUid = await call('verify?uid=1A:2B:3C:4D')
  check('按 UID 核验通过（含分隔符）', byUid.data?.valid === true && byUid.data?.via === 'nfc', JSON.stringify(byUid.data))
  const unknownUid = await call('verify?uid=FFFFFFFF')
  check('未绑定的卡号明确提示', unknownUid.data?.valid === false && /尚未绑定/.test(unknownUid.data?.reason || ''), JSON.stringify(unknownUid.data))

  const tagList = await call('tags', { token: at })
  const t1 = (tagList.data || []).find(t => t.uid === '1A2B3C4D')
  check('卡号列表带持卡人信息', !!t1 && t1.name === '卡测试' && t1.valid === true, JSON.stringify(t1))
  const stuTags = await call('tags', { token: sTok })
  check('学生无权查看卡号表', !stuTags.ok, stuTags.error)

  // ---------- 撤销凭证后按卡号核验应失效 ----------
  await call(`applications/${appId}/revoke`, { method: 'POST', token: at, body: { reason: '测试撤销' } })
  const revoked = await call('verify?uid=1A2B3C4D')
  check('凭证撤销后按卡号核验不通过', revoked.data?.valid === false && /撤销/.test(revoked.data?.reason || ''), JSON.stringify(revoked.data))

  const unbind = await call(`tags/${t1.id}`, { method: 'DELETE', token: at })
  check('解绑卡号', unbind.ok, unbind.error)

  // ---------- 清理 ----------
  console.log('-- 清理测试数据')
  if (appId) await call(`applications/${appId}`, { method: 'DELETE', token: at })
  if (act2Id) await call(`activities/${act2Id}`, { method: 'DELETE', token: at })
  if (actId) await call(`activities/${actId}`, { method: 'DELETE', token: at })
  const stuAdmin = await call('accounts', { token: at })
  const sRow = (stuAdmin.data || []).find(x => x.studentId === sid)
  if (sRow) await call(`accounts/${sRow.id}`, { method: 'DELETE', token: at })
  const delA = await call(`admins/${aid}`, { method: 'DELETE', token: at })
  check('移除测试管理员', delA.ok, delA.error)
  const uRow = (await call('accounts', { token: at })).data?.find(x => x.studentId === sid)
  check('学生账号已清理', !uRow)

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
  process.exit(fail ? 1 : 0)
}

run().catch(e => { console.error('测试异常', e); process.exit(1) })
