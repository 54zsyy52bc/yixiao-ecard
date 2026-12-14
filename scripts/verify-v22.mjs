// v2.2.0 全流程验收：草稿生成同意书 → 提交 → 撤回 → 审批 → 撤销（原因）→ 删除
const BASE = process.env.BASE || 'https://yixiao-ecard.pages.dev'
const PW_ADMIN = process.env.ADMIN_PW || '8649344274'
const TAG = 'T22'
let pass = 0, fail = 0
const okp = (c, msg, extra = '') => { if (c) { pass++; console.log('  ✓', msg, extra) } else { fail++; console.log('  ✗', msg, extra) } }

async function call(method, path, token, body) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data: data.data, error: data.error, code: data.code }
}

const login = await call('POST', '/auth/login', '', { studentId: 'admin', password: PW_ADMIN, role: 'admin' })
if (login.status !== 200) { console.log('管理员登录失败', login); process.exit(1) }
const AT = login.data.token
console.log('== 管理员登录 ok')

// 清理上次遗留
const acts = await call('GET', '/activities')
for (const a of (acts.data || []).filter(x => String(x.title || '').startsWith(TAG))) {
  await call('DELETE', `/activities/${a.id}`, AT)
}
const accs = await call('GET', '/accounts')
for (const u of (accs.data || []).filter(x => String(x.studentId || '').startsWith(TAG))) {
  await call('DELETE', `/accounts/${u.id}`, AT)
}

const now = Date.now()
const act = await call('POST', '/activities', AT, {
  title: `${TAG} 状态流验收`, subject: '摄影', teacher: '验收教师', location: '测试场地',
  startAt: now, endAt: now + 3 * 86400000, deadlineAt: now + 3 * 86400000, quota: 10,
  deviceTypes: '手机、相机', consentRequired: 1, summary: '自动验收，结束即删',
})
okp(act.status === 200, '创建活动', act.error || act.data?.title)
const ACT = act.data.id

const batch = await call('POST', '/batch', AT, {
  table: 'students', rows: [{ studentId: `${TAG}01`, name: `${TAG}测试生`, gender: '男', className: '测试班' }],
  mode: 'skip', initialPassword: 'test123456',
})
okp(batch.status === 200, '导入测试学生', JSON.stringify(batch.data || batch.error))

const stu = await call('POST', '/auth/login', '', { studentId: `${TAG}01`, password: 'test123456', role: 'student' })
okp(stu.status === 200, '学生登录', stu.error)
const ST = stu.data.token
const SID = stu.data.user.id

// 1. 填写时生成草稿
const draft = await call('POST', '/applications', ST, {
  draft: true, type: 'activity', activityId: ACT, name: `${TAG}测试生`, className: '测试班',
  phone: '13000000022', devices: [{ type: '手机', brand: 'Apple', model: 'iPhone 13', sn: `${TAG}SN` }],
  reason: '填写中先出同意书', consent: { agreed: false },
})
okp(draft.status === 200 && draft.data.status === 'draft', '填写时生成草稿', `status=${draft.data?.status} consentRequired=${draft.data?.consentRequired}`)
const APP = draft.data.id

const actAfterDraft = await call('GET', `/activities/${ACT}`)
okp(Number(actAfterDraft.data?.joined || 0) === 0, '草稿不占用报名名额', `joined=${actAfterDraft.data?.joined}`)

// 2. 草稿的同意书可公开打开
const consent = await call('GET', `/consent/${APP}`)
okp(consent.status === 200 && consent.data.isDraft === true, '草稿可生成同意书（公开）', `编号=${consent.data?.id||''}`)

// 3. 草稿可继续修改
const upd = await call('PUT', `/applications/${APP}`, ST, { reason: '改一下理由', name: `${TAG}测试生` })
okp(upd.status === 200 && upd.data.reason === '改一下理由', '草稿可继续修改', upd.error)

// 4. 草稿提交
const sub = await call('POST', `/applications/${APP}/submit`, ST, {})
okp(sub.status === 200 && sub.data.status === 'pending', '草稿提交为待审批', `${sub.data?.status} ${sub.error || ''}`)
const actAfterSubmit = await call('GET', `/activities/${ACT}`)
okp(Number(actAfterSubmit.data?.joined || 0) === 1, '提交后名额 +1', `joined=${actAfterSubmit.data?.joined}`)

// 5. 未签署不能通过
const ap1 = await call('PUT', `/applications/${APP}`, AT, { status: 'approved' })
okp(ap1.status === 400 && ap1.code === 'NEED_CONSENT', '未签署审批被拒', ap1.code)

// 6. 登记签署 → 通过出证
const sign = await call('PUT', `/applications/${APP}/consent`, AT, { agreed: true, parentName: '家长甲', parentPhone: '13000000023', method: '纸质' })
okp(sign.status === 200 && sign.data.consentAgreed, '标记家长已签署', sign.error)
const ap2 = await call('PUT', `/applications/${APP}`, AT, { status: 'approved', reviewNote: '验收通过' })
okp(ap2.status === 200 && !!ap2.data.certNo, '通过并出证', `certNo=${ap2.data?.certNo}`)
const CERT = ap2.data.certNo

// 7. 核验通过
const v1 = await call('GET', `/verify?certNo=${CERT}`)
okp(v1.data?.valid === true, '核验通过', `consentAgreed=${v1.data?.consentAgreed}`)

// 8. 学生不能删除已出证记录
const delApproved = await call('DELETE', `/applications/${APP}`, ST)
okp(delApproved.status === 403, '学生不能删除已出证记录', `http=${delApproved.status}`)

// 9. 撤销必须填原因
const rev0 = await call('POST', `/applications/${APP}/revoke`, AT, { reason: '' })
okp(rev0.status === 400 && rev0.code === 'NEED_REASON', '撤销必须填原因', rev0.code)
const rev = await call('POST', `/applications/${APP}/revoke`, AT, { reason: '设备与申报型号不符' })
okp(rev.status === 200 && rev.data.status === 'revoked', '撤销凭证成功', `${rev.data?.status} 原因=${rev.data?.revokeReason}`)

// 10. 撤销后核验失效并给出原因
const v2 = await call('GET', `/verify?certNo=${CERT}`)
okp(v2.data?.valid === false && String(v2.data?.reason || '').includes('撤销'), '撤销后核验失效', v2.data?.reason)

// 11. 撤销后学生仍不能删除（保留痕迹）
const delRevoked = await call('DELETE', `/applications/${APP}`, ST)
okp(delRevoked.status === 403, '撤销记录学生不可删（保留审计）', `http=${delRevoked.status}`)

// 12. 第二条：提交后自行撤回
const d2 = await call('POST', '/applications', ST, {
  draft: true, type: 'activity', activityId: ACT, name: `${TAG}测试生`, className: '测试班',
  phone: '13000000022', devices: [{ type: '手机', brand: 'Xiaomi', model: '13', sn: `${TAG}SN2` }],
  reason: '撤回测试', consent: { agreed: false },
})
const APP2 = d2.data.id
const sub2 = await call('POST', `/applications/${APP2}/submit`, ST, {})
okp(sub2.status === 200 && sub2.data.status === 'pending', '第二条提交成功', sub2.data?.status)
const joined2 = (await call('GET', `/activities/${ACT}`)).data.joined
okp(Number(joined2) === 2, '第二份提交后名额 +1', `joined=${joined2}`)

const wd = await call('POST', `/applications/${APP2}/withdraw`, ST)
okp(wd.status === 200 && wd.data.status === 'withdrawn', '学生自主撤回', `${wd.data?.status} ${wd.error || ''}`)
const joined3 = (await call('GET', `/activities/${ACT}`)).data.joined
okp(Number(joined3) === 1, '撤回后名额回退', `joined=${joined3}`)

// 13. 撤回后可重新提交
const sub3 = await call('POST', `/applications/${APP2}/submit`, ST, {})
okp(sub3.status === 200 && sub3.data.status === 'pending', '撤回后可重新提交', sub3.data?.status)
const joined4 = (await call('GET', `/activities/${ACT}`)).data.joined
okp(Number(joined4) === 2, '重新提交名额 +1（不重复计数）', `joined=${joined4}`)

// 14. 撤回/驳回/草稿状态学生可删除：先撤回再删
await call('POST', `/applications/${APP2}/withdraw`, ST)
const del2 = await call('DELETE', `/applications/${APP2}`, ST)
okp(del2.status === 200, '学生可删除已撤回记录', `http=${del2.status}`)

// 15. 管理员删除任意记录与活动
const delAdmin = await call('DELETE', `/applications/${APP}`, AT)
okp(delAdmin.status === 200, '管理员删除撤销记录', `http=${delAdmin.status}`)
const delAct = await call('DELETE', `/activities/${ACT}`, AT)
okp(delAct.status === 200, '管理员删除活动', `http=${delAct.status}`)

// 16. 清理账号
const delStu = await call('DELETE', `/accounts/${SID}`, AT)
okp(delStu.status === 200, '删除测试学生', `http=${delStu.status}`)

const left = await call('GET', '/applications?status=')
const rest = (left.data || []).filter(a => a.name?.includes(TAG) || a.activityTitle?.includes(TAG))
okp(rest.length === 0, '无测试数据残留', `残留=${rest.length}`)

console.log(`\n通过 ${pass} 项，失败 ${fail} 项`)
process.exit(fail ? 1 : 0)
