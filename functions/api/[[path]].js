// ===== 易校 e 卡通 · API 路由 =====
// 所有写操作需 Bearer JWT；角色权限分级；无默认口令

import {
  getConfig, json, ok, fail, preflight, ApiError,
  hashPassword, verifyPassword, signToken, authFrom, requireRole,
  uid, genCertNo, normalizeDevices,
} from './utils.js'
import {
  PERM_DEFS, PERM_KEYS, PERM_LABEL, TEACHER_PERMS, SUPER_ADMIN, ALL_PERMS,
  splitPerms, normPerms, permText, hasPerm, requirePerm, resolvePerms,
} from './perms.js'
import { createStore } from './store.js'
import { specialDeptOf, needsConsent } from './devices.js'

// 学生初始密码 = 本人学号：passwordHash 为空表示「仍在使用初始密码」，
// 这样批量导入名册时不必为每个账号跑 PBKDF2（Workers CPU 限额），登录时直接比对学号即可。
const isDefaultPassword = (u) => !String(u?.passwordHash || '').trim()
const checkPassword = async (u, plain) =>
  isDefaultPassword(u)
    ? String(plain || '') === String(u?.studentId || '')
    : verifyPassword(u.passwordHash, plain)
const DEFAULT_PWD_HINT = '初始密码为学生本人学号'

// 活动是否还能报名（暂停 / 关闭 / 截止后一律拒绝，避免绕过前端直接调接口）
function activityClosedReason(act) {
  if (!act) return ''
  if (act.status === 'paused') return '该活动已暂停报名'
  if (act.status === 'closed') return '该活动报名已关闭'
  if (act.deadlineAt && Date.now() > Number(act.deadlineAt)) return '该活动报名已截止'
  return ''
}

export async function onRequest(context) {
  const { request, env } = context
  if (request.method === 'OPTIONS') return preflight()
  try {
    const cfg = getConfig(env)
    const store = createStore(env.DB)
    const url = new URL(request.url)
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean)
    const path = parts.join('/')
    const method = request.method
    const user = await authFrom(request, cfg)
    // 权限以数据库为准（管理员权限被调整 / 停用后立即生效，无需等 token 过期）
    if (user) user.perms = await resolvePerms(store, user)

    // ---------- 公开：健康检查 ----------
    if (path === 'health' && method === 'GET') return ok({ status: 'ok', time: Date.now() })

    // ---------- 登录 ----------
    if (path === 'auth/login' && method === 'POST') {
      const b = await request.json().catch(() => ({}))
      const { studentId, password, role, code } = b
      if (!studentId || !password) throw new ApiError('请填写学号与密码', 400, 'BAD_PARAM')

      // 教师/管理员的兜底口令校验：未配置口令时只允许白名单/名册成员
      if (role === 'teacher' || role === 'admin') {
        const adminRow = role === 'admin' ? await store.getAdmin(studentId) : null
        // 被停用的管理员：即使口令正确也不放行
        if (adminRow && Number(adminRow.enabled) === 0) {
          throw new ApiError('该管理员账号已停用，请联系超级管理员开启', 403, 'ADMIN_DISABLED')
        }
        const whitelisted = role === 'teacher' ? await store.isTeacher(studentId) : !!adminRow
        const inRoster = role === 'teacher' ? !!(await store.findRow('staff', 'teacherId', studentId)) : whitelisted
        const configuredCode = role === 'teacher' ? cfg.TEACHER_CODE : cfg.ADMIN_CODE
        const codeOK = configuredCode && String(code || '') === configuredCode
        if (!whitelisted && !inRoster && !codeOK) {
          throw new ApiError(role === 'admin' ? '管理员口令不正确' : '教师口令不正确', 401, 'BAD_CODE')
        }
        // 口令兜底进来的新管理员：默认没有任何管理权限，等超管分配
        if (role === 'admin' && !adminRow && codeOK) {
          await store.addAdmin(studentId, '', b.name || '')
        }
      }

      let u = await store.getUserByStudentId(studentId)
      if (!u && (!role || role === 'student')) {
        const inRoster = await store.findRow('students', 'studentId', studentId)
        if (!inRoster) throw new ApiError('该学号不在学生名册中，请联系班主任或管理员录入后再登录', 403, 'NOT_IN_ROSTER')
      }
      if (u) {
        if (!(await checkPassword(u, password))) {
          throw new ApiError(isDefaultPassword(u) ? `密码不正确：${DEFAULT_PWD_HINT}，忘记密码请联系管理员重置` : '密码不正确', 401, 'BAD_PWD')
        }
        const patch = {}
        if (role === 'teacher' && u.role !== 'teacher') Object.assign(patch, { role: 'teacher', title: '教师' })
        if (role === 'admin' && u.role !== 'admin') Object.assign(patch, { role: 'admin', title: '管理员' })
        if (Object.keys(patch).length) u = await store.updateUser(u.id, patch)
      } else {
        let profile = { name: b.name || '同学', className: b.className || '', phone: b.phone || '' }
        if (role === 'teacher') {
          const r = await store.findRow('staff', 'teacherId', studentId)
          if (r) profile = { name: r.name || profile.name, className: r.subject || '', phone: r.phone || '' }
        } else if (role === 'student') {
          const r = await store.findRow('students', 'studentId', studentId)
          if (r) profile = { name: r.name || profile.name, className: r.className || '', phone: r.phone || '' }
        }
        const asStudent = (role || 'student') === 'student'
        // 学生 / 管理员的初始密码 = 本人学号（工号），不另存哈希；教师仍按首次输入的密码建档
        const asDefault = asStudent || role === 'admin'
        if (asDefault && String(password) !== String(studentId)) {
          throw new ApiError(
            role === 'admin' ? '管理员初始密码为本人工号，首次登录后请及时修改' : `${DEFAULT_PWD_HINT}，请用学号作为密码首次登录`,
            401, 'BAD_PWD',
          )
        }
        u = await store.createUser({
          studentId, role: role || 'student', ...profile,
          title: role === 'teacher' ? '教师' : role === 'admin' ? '管理员' : '学生',
          passwordHash: asDefault ? '' : await hashPassword(password),
        })
      }
      const perms = await resolvePerms(store, u)
      const token = await signToken({ uid: u.id, role: u.role, name: u.name, studentId: u.studentId, perms }, cfg)
      const { passwordHash, ...safe } = u
      return ok({ user: { ...safe, perms }, token })
    }

    if (path === 'auth/me' && method === 'GET') {
      if (!user) return ok({ user: null })
      const u = await store.getUserById(user.uid)
      if (!u) return ok({ user: null })
      const { passwordHash, ...safe } = u
      return ok({ user: { ...safe, perms: user.perms || [] } })
    }

    if (path === 'auth/change-password' && method === 'POST') {
      requireRole(user, 'student', 'teacher', 'admin')
      const b = await request.json().catch(() => ({}))
      const u = await store.getUserById(user.uid)
      if (!u || !(await checkPassword(u, b.oldPassword))) throw new ApiError('当前密码不正确', 401, 'BAD_PWD')
      if (typeof b.newPassword !== 'string' || b.newPassword.length < 6) throw new ApiError('新密码至少 6 位', 400)
      await store.updateUser(u.id, { passwordHash: await hashPassword(b.newPassword) })
      return ok({ changed: true })
    }

    // ---------- 个人中心：更新本人资料 ----------
    // 仅允许改姓名 / 电话；学生可改班级。学科、职称等由管理员在后台维护。
    if (path === 'auth/profile' && (method === 'PUT' || method === 'POST')) {
      requireRole(user, 'student', 'teacher', 'admin')
      const b = await request.json().catch(() => ({}))
      const patch = {}
      if (typeof b.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 20)
      if (typeof b.phone === 'string') patch.phone = b.phone.trim().slice(0, 20)
      if (typeof b.className === 'string' && user.role === 'student') patch.className = b.className.trim().slice(0, 30)
      if (!Object.keys(patch).length) throw new ApiError('没有需要更新的内容', 400, 'NOTHING_TO_UPDATE')

      const updated = await store.updateUser(user.uid, patch)
      if (!updated) throw new ApiError('账号不存在', 404)
      // 同步名册，保证后台列表与个人中心一致
      if (user.role === 'student') {
        const roster = await store.findRow('students', 'studentId', user.studentId)
        if (roster) await store.updateRow('students', roster.id, patch)
      } else if (user.role === 'teacher') {
        const roster = await store.findRow('staff', 'teacherId', user.studentId)
        if (roster) await store.updateRow('staff', roster.id, { name: patch.name ?? roster.name, phone: patch.phone ?? roster.phone })
      }
      const token = await signToken({ uid: updated.id, role: updated.role, name: updated.name, studentId: updated.studentId, perms: user.perms || [] }, cfg)
      const { passwordHash, ...safe } = updated
      return ok({ user: { ...safe, perms: user.perms || [] }, token })
    }

    // ---------- 管理员：批量导入名册 ----------
    if (path === 'batch' && method === 'POST') {
      requirePerm(user, 'roster')
      const b = await request.json().catch(() => ({}))
      const table = String(b.table || '')
      const conf = BATCH_TABLES[table]
      if (!conf) throw new ApiError('该表不支持批量导入', 400, 'BAD_TABLE')
      const rows = Array.isArray(b.rows) ? b.rows : []
      if (!rows.length) throw new ApiError('没有可导入的数据', 400, 'EMPTY')
      if (rows.length > 500) throw new ApiError('单次最多导入 500 行，请分批提交', 400, 'TOO_MANY')

      const mode = b.mode === 'update' ? 'update' : 'skip'
      const clean = (v, max = 60) => String(v == null ? '' : v).trim().slice(0, max)
      // 整批共用一个初始密码：只做一次 PBKDF2，避免超出 Workers CPU 限额
      const initPw = typeof b.initialPassword === 'string' && b.initialPassword.length >= 6 ? b.initialPassword : ''
      const initHash = table === 'students' && initPw ? await hashPassword(initPw) : ''

      let inserted = 0, updated = 0, skipped = 0, accounts = 0
      const failed = []
      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i] && typeof rows[i] === 'object' ? rows[i] : {}
        try {
          const row = {}
          for (const f of conf.fields) row[f] = clean(raw[f], f === 'remark' ? 200 : 60)
          if (conf.extra) Object.assign(row, conf.extra(raw))
          const key = row[conf.key]
          if (!key) { failed.push({ line: i + 1, reason: `${conf.keyLabel}为空` }); continue }
          if (key === 'admin') { skipped++; continue }

          const exist = await store.findRow(table, conf.key, key)
          if (exist) {
            if (mode === 'update') {
              await store.updateRow(table, exist.id, row)
              updated++
            } else skipped++
            continue
          }
          await store.insertRow(table, { id: uid(conf.prefix), createdAt: Date.now(), ...row })
          inserted++
          // 学生名册导入即建登录账号：默认密码为学号；显式指定统一初始密码时才另存哈希
          if (table === 'students') {
            const u = await store.getUserByStudentId(key)
            if (!u) {
              await store.createUser({
                studentId: key, role: 'student', name: row.name || '同学',
                className: row.className || '', phone: row.phone || '', title: '学生',
                passwordHash: initHash || '',
              })
              accounts++
            } else if (initHash) {
              await store.updateUser(u.id, { passwordHash: initHash })
            }
          }
        } catch (e) {
          failed.push({ line: i + 1, reason: e.message || '写入失败' })
        }
      }
      return ok({ total: rows.length, inserted, updated, skipped, failed, accounts })
    }

    // ---------- 公开：活动列表（登录后可看全部）----------
    if (path === 'activities' && method === 'GET') {
      const acts = await store.listActivities()
      return ok(acts.map(decorateAct))
    }
    if (parts[0] === 'activities' && parts.length === 2 && method === 'GET') {
      const a = await store.getActivity(parts[1])
      if (!a) throw new ApiError('活动不存在', 404)
      return ok(decorateAct(a))
    }

    // ---------- 学生：我的申请 ----------
    if (path === 'applications/mine' && method === 'GET') {
      requireRole(user, 'student', 'teacher', 'admin')
      const list = await store.listApplications({ ownerStudentId: user.studentId, includeDrafts: true })
      return ok(list.map(decorateApp))
    }

    if (path === 'applications' && method === 'POST') {
      requireRole(user, 'student')
      const b = await request.json().catch(() => ({}))
      // 填写过程中可以先存草稿：草稿同样能打开 /consent/<id> 生成同意书
      const draft = b.draft === true
      const actId = b.activityId || ''
      const act = actId ? await store.getActivity(actId) : null
      if (actId && !act) throw new ApiError('活动不存在', 404)
      const devices = normalizeDevices(b.devices)
      // 暂停 / 关闭 / 已截止的活动不再收新报名（草稿不受限，方便学生先填）
      const closedReason = draft ? '' : activityClosedReason(act)
      if (closedReason) throw new ApiError(closedReason, 400, 'ACT_CLOSED')
      // 特种设备（相机 / 摄像机 / 无人机）必须填写摄影部凭证号；草稿允许暂缺，提交时再校验
      const dept = specialDeptOf(devices)
      if (!draft && dept && !devices.some(d => d.proof)) {
        throw new ApiError(`${dept}设备需填写${dept}出具的器材凭证号`, 400, 'NEED_SPECIAL_PROOF')
      }
      const consent = b.consent && typeof b.consent === 'object' ? { ...b.consent } : {}
      // 活动可强制要求签署；含手机 / 相机的申报同样需要同意书
      consent.required = !!(act?.consentRequired === 1 || consent.required || needsConsent(devices))
      if (consent.agreed) consent.signedAt = Date.now()
      const now = Date.now()
      const app = await store.createApplication({
        ownerStudentId: user.studentId,
        type: b.type === 'activity' ? 'activity' : 'self',
        activityId: actId,
        activityTitle: act?.title || b.activityTitle || '',
        name: b.name || user.name || '',
        className: b.className || user.className || '',
        studentId: user.studentId,
        phone: b.phone || user.phone || '',
        devices,
        consent,
        reason: String(b.reason || '').slice(0, 500),
        enterAt: b.enterAt || act?.startAt || now,
        leaveAt: b.leaveAt || act?.endAt || now,
        status: draft ? 'draft' : 'pending',
        certNo: '',
        submitAt: draft ? 0 : now,
        joinedCounted: 0,
        expireAt: b.expireAt || act?.endAt || now,
      })
      if (act && !draft) {
        await store.bumpActivityJoined(act.id, 1)
        await store.updateApplication(app.id, { joinedCounted: 1 })
      }
      return ok(decorateApp({ ...app, joinedCounted: act && !draft ? 1 : 0 }))
    }

    // ---------- 教师/管理员：审批 ----------
    if (parts[0] === 'applications' && parts.length === 2 && method === 'GET') {
      requireRole(user, 'teacher', 'admin')
      requirePerm(user, 'review')
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('申请不存在', 404)
      return ok(decorateApp(a))
    }
    if (parts[0] === 'applications' && parts.length === 2 && method === 'PUT') {
      requireRole(user, 'student', 'teacher', 'admin')
      const b = await request.json().catch(() => ({}))
      const current = await store.getApplication(parts[1])
      if (!current) throw new ApiError('申请不存在', 404)

      // 学生：保存草稿内容（只改字段，不改状态；提交走 /submit）
      if (user.role === 'student') {
        if (current.ownerStudentId !== user.studentId) throw new ApiError('只能修改自己的申请', 403)
        if (current.status !== 'draft') throw new ApiError('申请已提交，如需修改请先撤回', 400, 'NOT_DRAFT')
        const actId = b.activityId !== undefined ? b.activityId : (current.activityId || '')
        const act = actId ? await store.getActivity(actId) : null
        if (actId && !act) throw new ApiError('活动不存在', 404)
        const updated = await store.updateApplication(parts[1], draftFields(b, act, current))
        return ok(decorateApp(updated))
      }

      requirePerm(user, 'review')
      const patch = {}
      if (b.status && ['pending', 'approved', 'rejected'].includes(b.status)) patch.status = b.status
      if (b.reviewNote !== undefined) patch.reviewNote = String(b.reviewNote).slice(0, 500)
      if (patch.status) { patch.reviewerName = user.name || '管理员'; patch.reviewAt = Date.now() }
      if (patch.status === 'approved') {
        const a = await store.getApplication(parts[1])
        if (!a) throw new ApiError('申请不存在', 404)
        const act = a.activityId ? await store.getActivity(a.activityId) : null
        const consent = a.consent || {}
        const needConsent = !!(consent.required || act?.consentRequired === 1 || needsConsent(a.devices || []))
        if (needConsent && !consent.agreed) {
          throw new ApiError('家长知情同意书尚未签署：请先生成同意书由家长签字，再标记“已签署”后通过', 400, 'NEED_CONSENT')
        }
        patch.certNo = a.certNo || genCertNo()
      }
      const updated = await store.updateApplication(parts[1], patch)
      if (!updated) throw new ApiError('申请不存在', 404)
      return ok(decorateApp(updated))
    }

    // ---------- 家长知情同意：签署状态登记（本人 / 教师 / 管理员）----------
    if (parts[0] === 'applications' && parts.length === 3 && parts[2] === 'consent' && method === 'PUT') {
      requireRole(user, 'student', 'teacher', 'admin')
      const id = parts[1]
      const a = await store.getApplication(id)
      if (!a) throw new ApiError('申请不存在', 404)
      if (user.role === 'student' && a.ownerStudentId !== user.studentId) throw new ApiError('只能修改自己的申请', 403)
      if (user.role !== 'student') requirePerm(user, 'review')
      const b = await request.json().catch(() => ({}))
      const act = a.activityId ? await store.getActivity(a.activityId) : null
      const consent = { ...(a.consent || {}) }
      if (typeof b.agreed === 'boolean') consent.agreed = b.agreed
      if (b.parentName !== undefined) consent.parentName = String(b.parentName || '').slice(0, 20)
      if (b.parentPhone !== undefined) consent.parentPhone = String(b.parentPhone || '').slice(0, 20)
      if (b.method !== undefined) consent.method = String(b.method || '').slice(0, 20)
      consent.required = !!(consent.required || act?.consentRequired === 1 || needsConsent(a.devices || []))
      if (consent.agreed) {
        consent.signedAt = consent.signedAt || Date.now()
        consent.signedBy = user.name || user.studentId
      } else {
        delete consent.signedAt
        delete consent.signedBy
      }
      const updated = await store.updateApplication(id, { consent })
      return ok(decorateApp(updated))
    }
    // ---------- 学生：草稿 → 待审批（提交）----------
    if (parts[0] === 'applications' && parts.length === 3 && parts[2] === 'submit' && method === 'POST') {
      requireRole(user, 'student')
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('申请不存在', 404)
      if (a.ownerStudentId !== user.studentId) throw new ApiError('只能提交自己的申请', 403)
      if (!['draft', 'withdrawn', 'rejected'].includes(a.status)) {
        throw new ApiError('当前状态不能提交，请刷新后重试', 400, 'BAD_STATUS')
      }
      const b = await request.json().catch(() => ({}))
      const actId = b.activityId !== undefined ? b.activityId : (a.activityId || '')
      const act = actId ? await store.getActivity(actId) : null
      if (actId && !act) throw new ApiError('活动不存在', 404)
      const closedReason = activityClosedReason(act)
      if (closedReason) throw new ApiError(`${closedReason}，暂时无法提交`, 400, 'ACT_CLOSED')
      const fields = draftFields(b, act, a)
      const dept = specialDeptOf(fields.devices)
      if (dept && !fields.devices.some(d => d.proof)) {
        throw new ApiError(`${dept}设备需填写${dept}出具的器材凭证号`, 400, 'NEED_SPECIAL_PROOF')
      }
      const wasCounted = Number(a.joinedCounted) === 1
      const updated = await store.updateApplication(parts[1], {
        ...fields,
        status: 'pending',
        submitAt: Date.now(),
        certNo: '',
        reviewNote: '',
        reviewerName: '',
        reviewAt: 0,
        withdrawAt: 0,
        joinedCounted: wasCounted ? 1 : (act ? 1 : 0),
      })
      if (act && !wasCounted) await store.bumpActivityJoined(act.id, 1)
      return ok(decorateApp(updated))
    }

    // ---------- 学生：撤回待审批申请 ----------
    if (parts[0] === 'applications' && parts.length === 3 && parts[2] === 'withdraw' && method === 'POST') {
      requireRole(user, 'student')
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('申请不存在', 404)
      if (a.ownerStudentId !== user.studentId) throw new ApiError('只能撤回自己的申请', 403)
      if (a.status !== 'pending') throw new ApiError('只有待审批的申请可以撤回', 400, 'NOT_PENDING')
      const counted = Number(a.joinedCounted) === 1
      const updated = await store.updateApplication(parts[1], {
        status: 'withdrawn',
        withdrawAt: Date.now(),
        joinedCounted: 0,
      })
      if (counted && a.activityId) await store.bumpActivityJoined(a.activityId, -1)
      return ok(decorateApp(updated))
    }

    // ---------- 教师 / 管理员：撤销已出证凭证（必须填写原因）----------
    if (parts[0] === 'applications' && parts.length === 3 && parts[2] === 'revoke' && method === 'POST') {
      requireRole(user, 'teacher', 'admin')
      requirePerm(user, 'review')
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('申请不存在', 404)
      if (a.status !== 'approved') throw new ApiError('只有已通过的凭证可以撤销', 400, 'NOT_APPROVED')
      const b = await request.json().catch(() => ({}))
      const reason = String(b.reason || '').trim()
      if (reason.length < 2) throw new ApiError('请填写撤销原因（至少 2 个字）', 400, 'NEED_REASON')
      const updated = await store.updateApplication(parts[1], {
        status: 'revoked',
        revokeReason: reason.slice(0, 200),
        revokedAt: Date.now(),
        revokedBy: user.name || user.studentId,
      })
      return ok(decorateApp(updated))
    }

    if (parts[0] === 'applications' && parts.length === 2 && method === 'DELETE') {
      requireRole(user, 'student', 'teacher', 'admin')
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('申请不存在', 404)
      const isOwner = a.ownerStudentId === user.studentId
      const ownerCanDelete = user.role === 'student' && isOwner && ['draft', 'withdrawn', 'rejected'].includes(a.status)
      if (!ownerCanDelete) requirePerm(user, 'review')
      if (Number(a.joinedCounted) === 1 && a.activityId) await store.bumpActivityJoined(a.activityId, -1)
      await store.deleteRow('applications', parts[1])
      // 凭证被删除时，绑定过的 M1 卡号一并解绑，避免门岗扫到“幽灵卡”
      if (a.certNo) await store.deleteTagsByCert(a.certNo)
      return ok({ deleted: true })
    }

    if (path === 'applications' && method === 'GET') {
      requireRole(user, 'teacher', 'admin')
      requirePerm(user, 'review')
      const q = url.searchParams
      const opts = {}
      if (q.get('status')) opts.status = q.get('status')
      if (q.get('activityId')) opts.activityId = q.get('activityId')
      if (q.get('ownerStudentId')) opts.ownerStudentId = q.get('ownerStudentId')
      const list = await store.listApplications(opts)
      return ok(list.map(decorateApp))
    }

    // ---------- 门岗：二维码核验（公开接口，凭凭证号 / NFC 卡号）----------
    if (path === 'verify' && method === 'GET') {
      const qs = url.searchParams
      let no = String(qs.get('certNo') || '').trim().toUpperCase()
      // M1 卡写不进 NDEF 时，改为「卡号绑定」：贴卡读到的 UID 直接查绑定关系
      const uidQ = String(qs.get('uid') || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '')
      const via = !no && uidQ ? 'nfc' : 'qr'
      if (!no && uidQ) {
        const tag = await store.getTagByUid(uidQ)
        if (!tag) return ok({ valid: false, reason: '该卡号尚未绑定凭证，请管理端登记后再用', uid: uidQ, via })
        no = tag.certNo
      }
      if (!no) throw new ApiError('缺少凭证号', 400)
      const a = await store.getAppByCertNo(no)
      if (!a) return ok({ valid: false, reason: '凭证不存在', via, uid: uidQ })
      const now = Date.now()
      const expired = !!(a.expireAt && a.expireAt <= now)
      const valid = a.status === 'approved' && !expired
      const INVALID_REASON = {
        draft: '申请仍是草稿，尚未提交审批',
        pending: '申请尚未通过审批',
        rejected: '申请已被驳回',
        withdrawn: '申请已由学生撤回',
        revoked: a.revokeReason ? `凭证已被撤销：${a.revokeReason}` : '凭证已被撤销',
      }
      return ok({
        valid,
        reason: valid ? '' : (expired ? '凭证已过期' : (INVALID_REASON[a.status] || '凭证无效')),
        revoked: a.status === 'revoked',
        revokeReason: a.revokeReason || '',
        revokedText: a.revokedAt ? new Date(a.revokedAt).toLocaleString('zh-CN') : '',
        certNo: a.certNo,
        name: a.name,
        className: a.className,
        studentId: a.studentId,
        activityTitle: a.activityTitle,
        devices: a.devices || [],
        consentRequired: !!(a.consent?.required || needsConsent(a.devices || [])),
        consentAgreed: !!a.consent?.agreed,
        specialDept: specialDeptOf(a.devices || []),
        expireAt: a.expireAt || 0,
        verifiedAt: now,
        via,
        uid: uidQ || '',
      })
    }

    // ---------- 公开：家长知情同意书数据（凭申请 id，供家长打印签署）----------
    if (parts[0] === 'consent' && parts.length === 2 && method === 'GET') {
      const a = await store.getApplication(parts[1])
      if (!a) throw new ApiError('同意书不存在或已被删除', 404)
      const act = a.activityId ? await store.getActivity(a.activityId) : null
      const devices = a.devices || []
      return ok({
        id: a.id,
        name: a.name,
        className: a.className,
        studentId: a.studentId,
        phone: a.phone,
        reason: a.reason || '',
        devices,
        activityTitle: a.activityTitle || '',
        enterAt: a.enterAt || 0,
        leaveAt: a.leaveAt || 0,
        createdAt: a.createdAt || 0,
        consent: a.consent || {},
        certNo: a.certNo || '',
        status: a.status,
        statusText: STATUS_TEXT[a.status] || '待审批',
        isDraft: a.status === 'draft',
        isRevoked: a.status === 'revoked',
        revokeReason: a.revokeReason || '',
        revokedAt: a.revokedAt || 0,
        specialDept: specialDeptOf(devices),
        consentRequired: !!(a.consent?.required || act?.consentRequired === 1 || needsConsent(devices)),
        activity: act ? { title: act.title, teacher: act.teacher, location: act.location, summary: act.summary, notice: act.notice } : null,
      })
    }

    // ---------- 管理员：账号总览 ----------
    if (path === 'accounts' && method === 'GET') {
      requirePerm(user, 'accounts')
      const list = await store.listAccounts()
      return ok(list)
    }

    // ---------- 管理员团队：多管理员 + 权限分配 ----------
    if (path === 'perms' && method === 'GET') {
      // 权限清单是「公开字典」：任何登录用户都能读到自己有哪些权限
      return ok({
        defs: PERM_DEFS, keys: PERM_KEYS, labels: PERM_LABEL,
        teacherPerms: TEACHER_PERMS, all: ALL_PERMS,
        mine: user ? (user.perms || []) : [],
      })
    }

    if (path === 'admins' && method === 'GET') {
      requirePerm(user, 'admins')
      const rows = await store.listAdmins()
      const out = []
      for (const r of rows) {
        const u = await store.getUserByStudentId(r.studentId)
        out.push({
          studentId: r.studentId,
          name: u?.name || r.name || '管理员',
          perms: splitPerms(r.perms),
          permText: permText(r.perms),
          enabled: Number(r.enabled) === 0 ? 0 : 1,
          isSuper: r.studentId === SUPER_ADMIN,
          hasAccount: !!u,
          defaultPassword: !!u && !String(u.passwordHash || '').trim(),
          createdAt: r.createdAt || u?.createdAt || 0,
        })
      }
      return ok(out)
    }

    if (path === 'admins' && method === 'POST') {
      requirePerm(user, 'admins')
      const b = await request.json().catch(() => ({}))
      const sid = String(b.studentId || '').trim()
      if (!/^[A-Za-z0-9_-]{2,32}$/.test(sid)) throw new ApiError('请填写有效工号（2~32 位字母、数字或下划线）', 400, 'BAD_SID')
      if (sid === SUPER_ADMIN) throw new ApiError('内置超级管理员已存在，请直接编辑其权限', 400, 'IS_SUPER')
      const exists = await store.getAdmin(sid)
      if (exists) throw new ApiError('该工号已经是管理员，可直接在列表里调整权限', 400, 'ADMIN_EXISTS')
      const perms = normPerms(b.perms)
      if (!perms.length) throw new ApiError('请至少勾选一项权限', 400, 'NO_PERMS')
      await store.upsertAdmin(sid, { perms: perms.join(','), enabled: b.enabled === 0 ? 0 : 1, name: String(b.name || '').slice(0, 20) })
      // 顺带把名册里的姓名带过来，账号列表不至于显示“管理员”
      const staff = await store.findRow('staff', 'teacherId', sid)
      const stu = staff ? null : await store.findRow('students', 'studentId', sid)
      const u = await store.getUserByStudentId(sid)
      if (u && !u.name && (staff || stu)) {
        await store.updateUser(u.id, { name: staff?.name || stu?.name || u.name })
      }
      return ok({ studentId: sid, perms, permText: permText(perms.join(',')) })
    }

    if (parts[0] === 'admins' && parts.length === 2 && (method === 'PUT' || method === 'PATCH')) {
      requirePerm(user, 'admins')
      const sid = parts[1]
      const row = await store.getAdmin(sid)
      if (!row) throw new ApiError('该管理员不存在', 404)
      if (sid === SUPER_ADMIN) throw new ApiError('内置超级管理员的权限不可修改', 400, 'IS_SUPER')
      const b = await request.json().catch(() => ({}))
      const patch = {}
      if (b.perms !== undefined) {
        const perms = normPerms(b.perms)
        if (!perms.length) throw new ApiError('请至少保留一项权限；如需彻底收回，请直接停用或移除该管理员', 400, 'NO_PERMS')
        patch.perms = perms.join(',')
      }
      if (b.enabled !== undefined) patch.enabled = Number(b.enabled) === 0 ? 0 : 1
      if (b.name !== undefined) patch.name = String(b.name || '').slice(0, 20)
      if (!Object.keys(patch).length) throw new ApiError('没有需要更新的内容', 400, 'NOTHING_TO_UPDATE')
      // 不允许把自己停用，避免把最后一个在用的管理员锁在门外
      if (patch.enabled === 0 && sid === user.studentId) throw new ApiError('不能停用自己的账号', 400, 'SELF_DISABLE')
      await store.upsertAdmin(sid, {
        perms: patch.perms !== undefined ? patch.perms : row.perms,
        enabled: patch.enabled !== undefined ? patch.enabled : row.enabled,
        name: patch.name !== undefined ? patch.name : row.name,
        createdAt: row.createdAt || Date.now(),
      })
      return ok({ studentId: sid, ...patch })
    }

    if (parts[0] === 'admins' && parts.length === 2 && method === 'DELETE') {
      requirePerm(user, 'admins')
      const sid = parts[1]
      if (sid === SUPER_ADMIN) throw new ApiError('不能删除内置超级管理员', 400, 'IS_SUPER')
      if (sid === user.studentId) throw new ApiError('不能移除自己', 400, 'SELF_DELETE')
      const row = await store.getAdmin(sid)
      if (!row) throw new ApiError('该管理员不存在', 404)
      await store.removeAdmin(sid)
      // 只收管理权限，不删账号本身（账号仍在「账号管理」里）
      const u = await store.getUserByStudentId(sid)
      if (u && u.role === 'admin') await store.updateUser(u.id, { role: 'teacher', title: '教师' })
      return ok({ removed: true, studentId: sid })
    }

    // ---------- NFC 标签绑定（M1 卡写不进 NDEF 时的兜底）----------
    if (path === 'tags' && method === 'GET') {
      requirePerm(user, 'nfc', 'review')
      const tags = await store.listTags({ certNo: url.searchParams.get('certNo') || '', uid: (url.searchParams.get('uid') || '').toUpperCase() })
      // 带上凭证的主人信息，核验台一眼能看出“这张卡是谁的”
      const out = []
      for (const t of tags) {
        const app = await store.getAppByCertNo(t.certNo)
        out.push({
          ...t,
          name: app?.name || '',
          className: app?.className || '',
          studentId: app?.studentId || '',
          status: app?.status || '',
          valid: app?.status === 'approved',
        })
      }
      return ok(out)
    }

    if (path === 'tags' && method === 'POST') {
      requirePerm(user, 'nfc')
      const b = await request.json().catch(() => ({}))
      const uidHex = String(b.uid || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '')
      if (uidHex.length < 4 || uidHex.length > 20) throw new ApiError('卡号应为 4~20 位十六进制（如 1A2B3C4D）', 400, 'BAD_UID')
      const certNo = String(b.certNo || '').trim().toUpperCase()
      if (!certNo) throw new ApiError('请选择要绑定的凭证', 400, 'BAD_CERT')
      const app = await store.getAppByCertNo(certNo)
      if (!app) throw new ApiError('凭证不存在，请核对凭证号', 404)
      if (app.status !== 'approved') throw new ApiError('只能绑定已通过的凭证', 400, 'NOT_APPROVED')
      const tag = await store.upsertTag({
        uid: uidHex, certNo, kind: b.kind === 'ndef' ? 'ndef' : 'm1',
        note: b.note, createdBy: user.name || user.studentId,
      })
      return ok({ ...tag, name: app.name, className: app.className })
    }

    if (parts[0] === 'tags' && parts.length === 2 && method === 'DELETE') {
      requirePerm(user, 'nfc')
      const done = await store.deleteTag(parts[1])
      if (!done) throw new ApiError('该卡号绑定不存在', 404)
      return ok({ deleted: true })
    }

    // ---------- 管理员：删除用户（含清理关联白名单）----------
    // ---------- 管理员：重置学生 / 教师密码（默认重置为学号）----------
    if (parts[0] === 'accounts' && parts.length === 3 && parts[2] === 'reset-password' && method === 'POST') {
      requirePerm(user, 'accounts')
      const b = await request.json().catch(() => ({}))
      const targetId = parts[1]
      let sid = ''
      let target = await store.getUserById(targetId)
      if (target) sid = target.studentId
      else {
        // 兼容传名册 id / 管理员列表 id（adm_<工号>）
        const rosterStudent = await store.getRow('students', targetId)
        const rosterStaff = rosterStudent ? null : await store.getRow('staff', targetId)
        const adminSid = targetId.startsWith('adm_') ? targetId.slice(4) : ''
        sid = rosterStudent?.studentId || rosterStaff?.teacherId || adminSid || ''
        if (!sid) throw new ApiError('用户不存在', 404)
      }
      const isAdminTarget = !!(await store.getAdmin(sid))
      // 只有具备管理员管理权限的人，才能重置其他管理员的密码
      if (isAdminTarget && !hasPerm(user, 'admins') && sid !== user.studentId) {
        throw new ApiError('管理员密码需要「管理员管理」权限才能重置', 403, 'FORBIDDEN')
      }
      const custom = String(b.password || '').trim()
      if (custom && custom.length < 6) throw new ApiError('自定义密码至少 6 位', 400, 'BAD_PWD')
      const hash = custom ? await hashPassword(custom) : ''
      if (target) {
        await store.updateUser(target.id, { passwordHash: hash })
      } else {
        // 名册 / 管理员列表里有、但还没登录过的账号：直接按名册建档
        const rosterStudent = await store.getRow('students', targetId)
        const rosterStaff = rosterStudent ? null : await store.getRow('staff', targetId)
        target = await store.createUser({
          studentId: sid,
          role: rosterStaff ? 'teacher' : isAdminTarget ? 'admin' : 'student',
          name: rosterStudent?.name || rosterStaff?.name || '同学',
          className: rosterStudent?.className || rosterStaff?.subject || '',
          phone: rosterStudent?.phone || rosterStaff?.phone || '',
          title: rosterStaff ? '教师' : isAdminTarget ? '管理员' : '学生',
          passwordHash: hash,
        })
      }
      const label = target.role === 'teacher' ? '工号' : target.role === 'admin' ? '工号' : '学号'
      return ok({
        id: target.id, studentId: sid, defaultPassword: !custom,
        message: custom ? `已将「${target.name}」的密码重置为指定密码` : `已将「${target.name}」的密码重置为${label} ${sid}`,
      })
    }

    if (parts[0] === 'accounts' && parts.length === 2 && method === 'DELETE') {
      requirePerm(user, 'accounts')
      const targetId = parts[1]
      const target = await store.getUserById(targetId)
      if (!target) {
        // 传的是名册 id / 管理员白名单 id（还没建过登录账号，或只挂了白名单）
        const rosterStudent = await store.getRow('students', targetId)
        const rosterStaff = rosterStudent ? null : await store.getRow('staff', targetId)
        const adminSid = targetId.startsWith('adm_') ? targetId.slice(4) : ''
        if (!rosterStudent && !rosterStaff && !adminSid) throw new ApiError('用户不存在', 404)
        const sid = rosterStudent ? rosterStudent.studentId : rosterStaff ? rosterStaff.teacherId : adminSid
        if (sid === SUPER_ADMIN) throw new ApiError('不能删除系统管理员', 400)
        if (sid === user.studentId) throw new ApiError('不能删除自己', 400)
        if (adminSid && !hasPerm(user, 'admins')) throw new ApiError('删除管理员需要「管理员管理」权限', 403, 'FORBIDDEN')
        if (rosterStudent) await store.deleteRow('students', targetId)
        if (rosterStaff) await store.deleteRow('staff', targetId)
        if (adminSid) await store.removeAdmin(adminSid)
        // 名册条目对应的登录账号若已存在，一并删除，避免留下孤儿账号
        const orphan = await store.getUserByStudentId(sid)
        if (orphan) {
          if (orphan.role === 'teacher') await store.removeTeacher(orphan.studentId)
          await store.deleteUser(orphan.id)
          const all = await store.listApplications({ includeDrafts: true })
          for (const a of all) {
            if (a.ownerStudentId === sid || a.studentId === sid) await store.deleteRow('applications', a.id)
          }
        }
        return ok({ deleted: true, rosterOnly: true })
      }
      if (target.studentId === SUPER_ADMIN) throw new ApiError('不能删除系统管理员', 400)
      if (target.studentId === user.studentId) throw new ApiError('不能删除自己', 400)
      if (target.role === 'admin' && !hasPerm(user, 'admins')) throw new ApiError('删除管理员需要「管理员管理」权限', 403, 'FORBIDDEN')
      if (target.role === 'teacher') await store.removeTeacher(target.studentId)
      if (target.role === 'admin') await store.removeAdmin(target.studentId)
      await store.deleteUser(target.id)
      // 学生账号一并清掉名册条目与名下申请，避免留下孤儿数据
      if (target.role === 'student') {
        const roster = await store.findRow('students', 'studentId', target.studentId)
        if (roster) await store.deleteRow('students', roster.id)
        const all = await store.listApplications({ includeDrafts: true })
        for (const a of all) {
          if (a.ownerStudentId === target.studentId || a.studentId === target.studentId) {
            await store.deleteRow('applications', a.id)
          }
        }
      }
      return ok({ deleted: true })
    }

    // ---------- 管理员：通用表 CRUD ----------
    const ADMIN_TABLES = new Set(['students', 'staff', 'classes', 'courses', 'grades', 'activities', 'teachers'])
    const SEARCH_COLS = {
      students: ['studentId', 'name', 'className'],
      staff: ['teacherId', 'name', 'subject'],
      classes: ['name', 'grade', 'headTeacher'],
      courses: ['name', 'subject', 'teacherName'],
      grades: ['studentId', 'studentName', 'courseName'],
      activities: ['title', 'subject', 'teacher'],
      admins: ['studentId'],
      teachers: ['studentId'],
    }
    if (ADMIN_TABLES.has(parts[0])) {
      // 名册类表 → 'roster'；活动表 → 'activities'（教师天然拥有）
      const table = parts[0]
      requirePerm(user, table === 'activities' ? 'activities' : 'roster')
      if (parts.length === 1 && method === 'GET') {
        const kw = url.searchParams.get('keyword') || ''
        const page = url.searchParams.get('page') || '1'
        const pageSize = url.searchParams.get('pageSize') || '10'
        return ok(await store.listTable(table, { keyword: kw, searchCols: SEARCH_COLS[table], page, pageSize }))
      }
      if (parts.length === 1 && method === 'POST') {
        const b = await request.json().catch(() => ({}))
        if (table === 'activities') normalizeActivity(b)
        const row = { id: uid(table.slice(0, 3)), createdAt: Date.now(), ...b }
        await store.insertRow(table, row)
        if (table === 'teachers' && b.studentId) await store.addTeacher(b.studentId)
        return ok(row)
      }
      if (parts.length === 2 && method === 'PUT') {
        const b = await request.json().catch(() => ({}))
        delete b.id
        if (table === 'activities') normalizeActivity(b)
        const updated = await store.updateRow(table, parts[1], b)
        if (!updated) throw new ApiError('记录不存在', 404)
        return ok(updated)
      }
      if (parts.length === 2 && method === 'DELETE') {
        const row = await store.listTable(table, {}).then(r => r.rows.find(x => x.id === parts[1]))
        const deleted = await store.deleteRow(table, parts[1])
        if (!deleted) throw new ApiError('记录不存在', 404)
        if (table === 'teachers' && row?.studentId) await store.removeTeacher(row.studentId)
        return ok({ deleted: true })
      }
    }

    throw new ApiError('接口不存在', 404, 'NOT_FOUND')
  } catch (e) {
    if (e instanceof ApiError) return fail(e.message, e.status, e.code)
    return fail(e.message || '服务器内部错误', 500, 'SERVER_ERROR')
  }
}

// ---------- 批量导入的表定义（列白名单，杜绝任意字段写入）----------
const BATCH_TABLES = {
  students: {
    prefix: 'stu', key: 'studentId', keyLabel: '学号',
    fields: ['studentId', 'name', 'gender', 'className', 'phone'],
  },
  staff: {
    prefix: 'stf', key: 'teacherId', keyLabel: '工号',
    fields: ['teacherId', 'name', 'gender', 'subject', 'title', 'phone'],
    extra: (raw) => ({ whitelist: Number(raw.whitelist) === 1 || raw.whitelist === true ? 1 : 0 }),
  },
  classes: {
    prefix: 'cls', key: 'name', keyLabel: '班级名称',
    fields: ['name', 'grade', 'headTeacher', 'remark'],
  },
  courses: {
    prefix: 'crs', key: 'name', keyLabel: '课程名称',
    fields: ['name', 'subject', 'teacherId', 'teacherName', 'grade', 'semester'],
    extra: (raw) => ({ credit: raw.credit === '' || raw.credit == null ? null : Number(raw.credit) || 0 }),
  },
}

// ---------- 展示层装饰 ----------
const STATUS_TEXT = {
  draft: '草稿', pending: '待审批', approved: '已通过',
  rejected: '已驳回', withdrawn: '已撤回', revoked: '已撤销',
}
const STATUS_TONE = {
  draft: 'grey', pending: 'warn', approved: 'ok',
  rejected: 'bad', withdrawn: 'grey', revoked: 'bad',
}

function decorateApp(app) {
  const st = STATUS_TEXT[app.status] || '待审批'
  const devices = app.devices || []
  const consent = app.consent || {}
  const dept = specialDeptOf(devices)
  const consentRequired = !!(consent.required || app.consentRequired === 1 || needsConsent(devices))
  return {
    ...app,
    statusText: st,
    typeText: app.type === 'activity' ? '活动申请' : '自助申请',
    deviceCount: devices.length,
    deviceText: devices.length ? devices.map(d => [d.brand, d.model].filter(Boolean).join(' ') || d.type).join('、') : '未填写',
    consentRequired,
    consentAgreed: !!consent.agreed,
    consentText: !consentRequired ? '无需' : consent.agreed ? '已签署' : '待签署',
    consentSignedText: consent.signedAt ? new Date(consent.signedAt).toLocaleString('zh-CN') : '',
    parentText: consent.agreed ? [consent.parentName || '家长未填写', consent.parentPhone || ''].filter(Boolean).join(' · ') : '—',
    specialDept: dept,
    hasSpecial: !!dept,
    specialText: dept ? `${dept}凭证 ${devices.filter(d => d.proof).map(d => d.proof).join('、')}` : '',
    createdText: new Date(app.createdAt || Date.now()).toLocaleString('zh-CN'),
    expireText: app.expireAt ? new Date(app.expireAt).toLocaleDateString('zh-CN') : '—',
    reviewed: ['approved', 'rejected', 'revoked'].includes(app.status),
    statusTone: STATUS_TONE[app.status] || 'warn',
    isDraft: app.status === 'draft',
    isRevoked: app.status === 'revoked',
    canWithdraw: app.status === 'pending',
    canDelete: ['draft', 'withdrawn', 'rejected'].includes(app.status),
    revokeReason: app.revokeReason || '',
    revokedText: app.revokedAt ? new Date(app.revokedAt).toLocaleString('zh-CN') : '',
    submittedText: app.submitAt ? new Date(app.submitAt).toLocaleString('zh-CN') : '',
  }
}

// 草稿 / 提交时可写的字段（学生保存草稿、提交草稿共用）
function draftFields(b, act, a) {
  const devices = normalizeDevices(b.devices !== undefined ? b.devices : a.devices)
  const consentIn = b.consent && typeof b.consent === 'object' ? b.consent : {}
  const consent = { ...(a.consent || {}), ...consentIn }
  consent.required = !!(act?.consentRequired === 1 || consent.required || needsConsent(devices))
  if (consent.agreed) {
    consent.signedAt = consent.signedAt || Date.now()
    consent.signedBy = consent.signedBy || a.name || ''
  } else {
    delete consent.signedAt
    delete consent.signedBy
  }
  const now = Date.now()
  const pick = (v, fallback, max) => String(v === undefined || v === null || v === '' ? (fallback || '') : v).slice(0, max)
  return {
    type: b.type === 'self' ? 'self' : (b.type === 'activity' ? 'activity' : (a.type || 'self')),
    activityId: act ? act.id : (b.activityId !== undefined ? String(b.activityId || '') : (a.activityId || '')),
    activityTitle: act?.title || pick(b.activityTitle, a.activityTitle, 60),
    name: pick(b.name, a.name, 20),
    className: pick(b.className, a.className, 30),
    phone: pick(b.phone, a.phone, 20),
    devices,
    consent,
    reason: String(b.reason !== undefined ? b.reason : a.reason || '').slice(0, 500),
    enterAt: Number(b.enterAt || a.enterAt || act?.startAt || now),
    leaveAt: Number(b.leaveAt || a.leaveAt || act?.endAt || now),
    expireAt: Number(b.expireAt || a.expireAt || act?.endAt || now),
  }
}

// 活动表单：兼容「手机,相机」这种文本输入与 0/1 开关
function normalizeActivity(b) {
  if (typeof b.deviceTypes === 'string') {
    b.deviceTypes = b.deviceTypes.split(/[，,、/;；\s]+/).map(s => s.trim()).filter(Boolean).slice(0, 10)
  } else if (Array.isArray(b.deviceTypes)) {
    b.deviceTypes = b.deviceTypes.map(s => String(s).trim()).filter(Boolean).slice(0, 10)
  }
  if (b.consentRequired !== undefined) b.consentRequired = Number(b.consentRequired) ? 1 : 0
  for (const k of ['startAt', 'endAt', 'deadlineAt', 'quota', 'joined']) {
    if (b[k] !== undefined && b[k] !== '') b[k] = Number(b[k]) || 0
  }
  return b
}
function decorateAct(act) {
  const now = Date.now()
  const quota = Number(act.quota || 0), joined = Number(act.joined || 0)
  const paused = act.status === 'paused'
  const closed = act.status === 'closed' || paused || (act.deadlineAt && now > act.deadlineAt)
  return {
    ...act,
    viewStatus: closed ? 'closed' : 'open',
    paused,
    statusText: paused ? '已暂停' : closed ? '已截止' : (quota && joined >= quota) ? '已满员' : '报名中',
    enabled: !closed && !(quota && joined >= quota),
    countdownText: paused ? '报名已暂停' : closed ? '报名已截止' : act.deadlineAt ? `截止 ${new Date(act.deadlineAt).toLocaleString('zh-CN')}` : '长期开放',
    dateText: act.startAt ? new Date(act.startAt).toLocaleString('zh-CN') : '待定',
    deviceText: (act.deviceTypes || []).join(' / ') || '无需设备',
    quotaText: quota ? `${joined} / ${quota}` : `${joined} 人已报名`,
    consentRequired: act.consentRequired === 1,
    consentText: act.consentRequired === 1 ? '需家长知情同意' : '无需家长同意',
    hasSpecial: (act.deviceTypes || []).some(t => specialDeptOf([{ type: t }])),
  }
}
