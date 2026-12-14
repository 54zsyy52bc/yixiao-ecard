// ===== D1 数据访问层 =====
// 表结构与现有 yixiao-ecard 数据库一致；JSON 列自动序列化/反序列化

import { uid, genCertNo, parseJSON } from './utils.js'
import { splitPerms, permText, SUPER_ADMIN } from './perms.js'

const JSON_COLS = {
  applications: new Set(['devices', 'consent']),
  activities: new Set(['deviceTypes']),
}

function norm(table, row) {
  if (!row) return row
  const cols = JSON_COLS[table] || new Set()
  for (const c of cols) {
    if (row[c] != null && typeof row[c] === 'string') row[c] = parseJSON(row[c], c === 'devices' ? [] : {})
  }
  return row
}

export function createStore(DB) {
  const run = (sql, params = []) => DB.prepare(sql).bind(...params).run()
  const all = async (sql, params = []) => (await DB.prepare(sql).bind(...params).all()).results || []
  const first = (sql, params = []) => DB.prepare(sql).bind(...params).first()

  // 通用插入（列名白名单由调用方控制，值全部参数绑定）
  async function insert(table, row) {
    const cols = Object.keys(row)
    const sql = `INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`
    await run(sql, cols.map(c => {
      const v = row[c] === undefined ? null : row[c]
      return JSON_COLS[table]?.has(c) ? JSON.stringify(v) : v
    }))
    return row
  }
  async function patch(table, id, data) {
    const cols = Object.keys(data)
    if (!cols.length) return get(table, id)
    const sql = `UPDATE ${table} SET ${cols.map(c => `${c}=?`).join(',')} WHERE id=?`
    await run(sql, [...cols.map(c => {
      const v = data[c] === undefined ? null : data[c]
      return JSON_COLS[table]?.has(c) ? JSON.stringify(v) : v
    }), id])
    return get(table, id)
  }
  const get = async (table, id) => norm(table, await first(`SELECT * FROM ${table} WHERE id=?`, [id]))
  const list = async (table, where = '', params = [], order = 'createdAt DESC') =>
    (await all(`SELECT * FROM ${table}${where} ORDER BY ${order}`, params)).map(r => norm(table, r))

  return {
    // ---- 通用单条读取（删除名册条目等场景）----
    getRow: (table, id) => get(table, id),

    // ---- 用户 ----
    getUserByStudentId: async (sid) => norm('users', await first('SELECT * FROM users WHERE studentId=?', [sid])),
    getUserById: (id) => get('users', id),
    createUser: async (u) => {
      const row = { id: u.id || uid('u'), createdAt: u.createdAt || Date.now(), ...u }
      await insert('users', row)
      return row
    },
    updateUser: (id, data) => patch('users', id, data),
    deleteUser: async (id) => {
      const r = await run('DELETE FROM users WHERE id=?', [id])
      return (r.meta?.changes || 0) > 0
    },
    isTeacher: async (sid) => !!(await first('SELECT studentId FROM teachers WHERE studentId=?', [sid])),
    // 管理员：白名单表已升级为「管理员团队」，带权限清单与停用开关
    isAdmin: async (sid) => !!(await first('SELECT studentId FROM admins WHERE studentId=? AND enabled<>0', [sid])),
    addTeacher: async (sid) => { if (!sid) return false; await run('INSERT OR REPLACE INTO teachers (studentId) VALUES (?)', [sid]); return true },
    removeTeacher: async (sid) => { await run('DELETE FROM teachers WHERE studentId=?', [sid]); return true },
    getAdmin: (sid) => first('SELECT * FROM admins WHERE studentId=?', [sid]),
    listAdmins: async () => all('SELECT * FROM admins ORDER BY createdAt ASC, studentId ASC'),
    // 新建 / 更新管理员：保留已有权限，避免 INSERT OR REPLACE 把权限清空
    upsertAdmin: async (sid, data = {}) => {
      if (!sid) return false
      const row = {
        perms: String(data.perms == null ? '' : data.perms),
        enabled: Number(data.enabled) === 0 ? 0 : 1,
        name: String(data.name == null ? '' : data.name),
        createdAt: Number(data.createdAt) || Date.now(),
      }
      await run(
        `INSERT INTO admins (studentId, perms, enabled, name, createdAt) VALUES (?,?,?,?,?)
         ON CONFLICT(studentId) DO UPDATE SET perms=excluded.perms, enabled=excluded.enabled, name=excluded.name`,
        [sid, row.perms, row.enabled, row.name, row.createdAt],
      )
      return true
    },
    addAdmin: async (sid, perms = '', name = '') => {
      if (!sid) return false
      // 已存在则保留原权限，只补建缺失记录
      await run('INSERT OR IGNORE INTO admins (studentId, perms, enabled, name, createdAt) VALUES (?,?,1,?,?)', [sid, perms, name, Date.now()])
      return true
    },
    removeAdmin: async (sid) => { await run('DELETE FROM admins WHERE studentId=?', [sid]); return true },

    // ---- 学生/教职工名册 ----
    findRow: (table, col, value) => first(`SELECT * FROM ${table} WHERE ${col}=? LIMIT 1`, [value]),

    // ---- 活动 ----
    listActivities: async () => (await all('SELECT * FROM activities ORDER BY startAt ASC')).map(r => norm('activities', r)),
    getActivity: (id) => get('activities', id),
    createActivity: async (a) => {
      const row = { id: uid('act'), joined: 0, status: 'open', createdAt: Date.now(), ...a, deviceTypes: a.deviceTypes || [] }
      await insert('activities', row)
      return row
    },
    updateActivity: (id, data) => patch('activities', id, data),
    // 报名人数增减（撤回、删除、草稿提交时用）
    bumpActivityJoined: async (id, delta) => {
      if (!id) return
      const a = await get('activities', id)
      if (!a) return
      await patch('activities', id, { joined: Math.max(0, Number(a.joined || 0) + Number(delta || 0)) })
    },
    deleteActivity: async (id) => (await run('DELETE FROM activities WHERE id=?', [id])).meta?.changes > 0,

    // ---- 申请 ----
    listApplications: async (opts = {}) => {
      const conds = [], params = []
      for (const k of ['ownerStudentId', 'status', 'activityId']) {
        if (opts[k]) { conds.push(`${k}=?`); params.push(opts[k]) }
      }
      // 教师/管理员的审批列表默认不显示学生草稿（草稿由学生本人在「我的申请」里管理）
      if (!opts.status && !opts.includeDrafts) conds.push("status<>'draft'")
      const where = conds.length ? ` WHERE ${conds.join(' AND ')}` : ''
      return list('applications', where, params)
    },
    getApplication: (id) => get('applications', id),
    getAppByCertNo: async (no) => norm('applications', await first('SELECT * FROM applications WHERE certNo=?', [no])),
    createApplication: async (a) => {
      const row = { id: uid('app'), createdAt: Date.now(), ...a, devices: a.devices || [], consent: a.consent || {} }
      await insert('applications', row)
      return row
    },
    updateApplication: (id, data) => patch('applications', id, data),

    // ---- 管理后台通用表 ----
    listTable: async (table, opts = {}) => {
      const kw = (opts.keyword || '').trim()
      const params = [], conds = []
      if (kw && Array.isArray(opts.searchCols) && opts.searchCols.length) {
        conds.push(`(${opts.searchCols.map(c => `${c} LIKE ?`).join(' OR ')})`)
        opts.searchCols.forEach(() => params.push(`%${kw}%`))
      }
      const where = conds.length ? ` WHERE ${conds.join(' AND ')}` : ''
      const total = (await first(`SELECT COUNT(*) AS c FROM ${table}${where}`, params))?.c || 0
      const pageSize = Math.max(1, Math.min(100, parseInt(opts.pageSize || '10', 10)))
      const page = Math.max(1, parseInt(opts.page || '1', 10))
      const rows = await all(`SELECT * FROM ${table}${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize])
      return { rows: rows.map(r => norm(table, r)), total }
    },
    insertRow: insert,
    updateRow: patch,
    deleteRow: async (table, id) => (await run(`DELETE FROM ${table} WHERE id=?`, [id])).meta?.changes > 0,

    // ---- 账号总览（拉平学生/教师/管理员 + 申报统计）----
    listAccounts: async () => {
      const [students, staff, admins, users, apps] = await Promise.all([
        all('SELECT * FROM students'),
        all('SELECT * FROM staff'),
        all('SELECT * FROM admins'),
        all('SELECT id,studentId,role,name,className,phone,title,createdAt,passwordHash FROM users'),
        all('SELECT studentId,status,createdAt FROM applications'),
      ])
      // 密码哈希不外发，只标记「是否仍是初始密码（= 学号）」
      const userMap = Object.fromEntries(users.map(u => [u.studentId, {
        id: u.id, name: u.name, phone: u.phone, createdAt: u.createdAt,
        hasAccount: true, defaultPassword: !String(u.passwordHash || '').trim(),
      }]))
      const stat = {}
      for (const a of apps) {
        const k = a.studentId
        if (!k) continue
        const s = stat[k] || (stat[k] = { n: 0, pending: 0, approved: 0, lastAt: 0 })
        s.n++
        if (a.status === 'pending') s.pending++
        if (a.status === 'approved') s.approved++
        if ((a.createdAt || 0) > s.lastAt) s.lastAt = a.createdAt || 0
      }
      const decorate = (o) => {
        const s = stat[o.studentId] || {}
        return { ...o, appCount: s.n || 0, pendingCount: s.pending || 0, approvedCount: s.approved || 0, lastAt: s.lastAt || 0 }
      }
      const out = []
      students.forEach(s => out.push(decorate({
        // id 优先指向登录账号，删除时才能连账号一起清掉；未登录过的学生回落名册 id
        id: (userMap[s.studentId] && userMap[s.studentId].id) || s.id,
        rosterId: s.id,
        studentId: s.studentId, name: s.name, role: 'student',
        gender: s.gender || '', className: s.className || '', phone: s.phone || '',
        subject: '', title: '学生', whitelist: 0, createdAt: s.createdAt || 0,
        hasAccount: !!(userMap[s.studentId] && userMap[s.studentId].hasAccount),
        defaultPassword: !!(userMap[s.studentId] && userMap[s.studentId].defaultPassword),
      })))
      staff.forEach(s => out.push(decorate({
        id: (userMap[s.teacherId] && userMap[s.teacherId].id) || s.id,
        rosterId: s.id,
        studentId: s.teacherId, name: s.name, role: 'teacher',
        gender: s.gender || '', className: s.subject || '', phone: s.phone || '',
        subject: s.subject || '', title: s.title || '', whitelist: Number(s.whitelist) === 1 ? 1 : 0, createdAt: s.createdAt || 0,
        hasAccount: !!(userMap[s.teacherId] && userMap[s.teacherId].hasAccount),
        defaultPassword: !!(userMap[s.teacherId] && userMap[s.teacherId].defaultPassword),
      })))
      admins.forEach(a => {
        const u = userMap[a.studentId] || {}
        const perms = splitPerms(a.perms)
        out.push(decorate({
          id: `adm_${a.studentId}`, studentId: a.studentId, name: u.name || a.name || '管理员', role: 'admin',
          gender: '', className: '', phone: u.phone || '', subject: '', title: '管理员', whitelist: 1, createdAt: u.createdAt || a.createdAt || 0,
          hasAccount: !!u.id, defaultPassword: false,
          perms, permText: permText(a.perms), enabled: Number(a.enabled) === 0 ? 0 : 1,
          isSuper: a.studentId === SUPER_ADMIN,
        }))
      })
      return out
    },

    // ---- NFC 标签（M1 / 非 NDEF 卡：写入失败后按卡号绑定）----
    listTags: async (opts = {}) => {
      const conds = [], params = []
      if (opts.certNo) { conds.push('certNo=?'); params.push(opts.certNo) }
      if (opts.uid) { conds.push('uid=?'); params.push(opts.uid) }
      const where = conds.length ? ` WHERE ${conds.join(' AND ')}` : ''
      return all(`SELECT * FROM tags${where} ORDER BY createdAt DESC`, params)
    },
    getTagByUid: async (uid) => first('SELECT * FROM tags WHERE uid=?', [uid]),
    upsertTag: async (t) => {
      const row = {
        id: t.id || uid('tag'),
        uid: String(t.uid || '').toUpperCase(),
        certNo: String(t.certNo || '').toUpperCase(),
        kind: t.kind || 'm1',
        note: String(t.note || '').slice(0, 120),
        createdBy: String(t.createdBy || '').slice(0, 40),
        createdAt: Date.now(),
      }
      // 一张卡只对应一条记录：换绑时覆盖原凭证
      await run(
        `INSERT INTO tags (id,uid,certNo,kind,note,createdBy,createdAt) VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(uid) DO UPDATE SET certNo=excluded.certNo, kind=excluded.kind, note=excluded.note,
           createdBy=excluded.createdBy, createdAt=excluded.createdAt`,
        [row.id, row.uid, row.certNo, row.kind, row.note, row.createdBy, row.createdAt],
      )
      return row
    },
    deleteTag: async (id) => (await run('DELETE FROM tags WHERE id=?', [id])).meta?.changes > 0,
    deleteTagsByCert: async (certNo) => run('DELETE FROM tags WHERE certNo=?', [String(certNo || '').toUpperCase()]),

    genCertNo,
  }
}
