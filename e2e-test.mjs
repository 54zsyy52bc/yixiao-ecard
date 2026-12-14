// 端到端测试：通过 curl 子进程发请求（curl 走系统代理），Node 只做编排与断言
import { execFileSync } from 'node:child_process'

const BASE = 'https://yixiao-ecard.pages.dev'
const ADMIN_PW = '8649344274'

function call(path, { method = 'GET', body, token } = {}) {
  const args = ['-s', '--max-time', '30', '-X', method, `${BASE}/api/${path}`]
  if (body) args.push('-H', 'Content-Type: application/json', '-d', JSON.stringify(body))
  if (token) args.push('-H', `Authorization: Bearer ${token}`)
  let out = ''
  try { out = execFileSync('curl', args, { encoding: 'utf8', timeout: 35000 }) }
  catch (e) { out = e.stdout?.toString() || '' }
  try { return JSON.parse(out) } catch { return { ok: false, error: `解析失败: ${out.slice(0, 120)}` } }
}

const results = []
const check = (name, cond, detail = '') => {
  results.push({ name, pass: !!cond })
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`)
}

;(async () => {
  console.log('=== e 卡通端到端测试 ===')

  const admin = await call('auth/login', { method: 'POST', body: { studentId: 'admin', password: ADMIN_PW, role: 'admin' } })
  const at = admin.data?.token
  check('管理员登录', !!at, admin.error || `token ${at?.length || 0}`)
  if (!at) { console.log('管理员登录失败，终止'); process.exit(1) }

  const sid = 'T' + String(Date.now()).slice(-9)
  const stu = await call('students', { method: 'POST', token: at, body: { studentId: sid, name: '测试同学', gender: '男', className: '高一(1)班', phone: '13800000000' } })
  check('管理员新增学生', !!stu.ok && !!stu.data?.id, stu.error || `id ${stu.data?.id}`)
  const stuId = stu.data?.id

  const act = await call('activities', { method: 'POST', token: at, body: { title: '测试活动', subject: '信息技术', teacher: '系统管理员', location: '机房', deviceTypes: ['笔记本电脑'], quota: 10, deadlineAt: 1790000000000, startAt: 1790100000000 } })
  check('管理员创建活动', !!act.ok && !!act.data?.id, act.error || `id ${act.data?.id}`)
  const actId = act.data?.id

  const sl = await call('auth/login', { method: 'POST', body: { studentId: sid, password: 'student123', role: 'student' } })
  const st = sl.data?.token
  const stUid = sl.data?.user?.id
  check('学生登录并自动建号', !!st && sl.data?.user?.role === 'student', sl.error || `角色 ${sl.data?.user?.role}`)

  const app = await call('applications', { method: 'POST', token: st, body: {
    type: 'activity', activityId: actId, name: '测试同学', className: '高一(1)班', phone: '13800000000',
    devices: [{ type: '笔记本电脑', brand: '联想', model: 'T480', sn: 'SN123' }],
    consent: { required: true, agreed: true, parentName: '测试家长', parentPhone: '13900000000' }, reason: '端到端测试',
  } })
  check('学生提交设备申报', !!app.ok && !!app.data?.id, app.error || `状态 ${app.data?.status}`)
  const appId = app.data?.id

  const rv = await call(`applications/${appId}`, { method: 'PUT', token: at, body: { status: 'approved', reviewNote: '测试通过' } })
  const certNo = rv.data?.certNo
  check('管理员审批通过', rv.data?.status === 'approved' && !!certNo, rv.error || `凭证 ${certNo}`)

  const vf = await call(`verify?certNo=${encodeURIComponent(certNo || '')}`)
  check('二维码凭证核验', vf.data?.valid === true, vf.error || `valid=${vf.data?.valid} 姓名=${vf.data?.name}`)

  const vf2 = await call('verify?certNo=DZINVALID0000')
  check('无效凭证被拒绝', vf2.data?.valid === false, `reason=${vf2.data?.reason}`)

  const acc = await call('accounts', { token: at })
  check('账号总览', Array.isArray(acc.data), `共 ${acc.data?.length} 个账号`)

  const del = await call(`accounts/${stUid}`, { method: 'DELETE', token: at })
  check('管理员删除用户', del.data?.deleted === true, del.error || `deleted=${del.data?.deleted}`)

  const me = await call('auth/me', { token: st })
  check('删除后账号不可用', me.data?.user == null, `user=${JSON.stringify(me.data?.user)}`)

  if (actId) await call(`activities/${actId}`, { method: 'DELETE', token: at })
  if (stuId) await call(`students/${stuId}`, { method: 'DELETE', token: at })
  console.log('已清理测试数据')

  const passed = results.filter(r => r.pass).length
  console.log(`\n结果：${passed}/${results.length} 通过`)
  if (passed !== results.length) process.exit(1)
})().catch(e => { console.error('测试异常:', e); process.exit(1) })
