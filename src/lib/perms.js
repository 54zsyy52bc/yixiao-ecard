// 前端权限字典与判定（与 functions/api/perms.js 保持同一套键）
// 管理员权限由超管在「管理员团队」里勾选；教师为固定三项；学生无管理权限。

export const ALL_PERMS = '*'
export const SUPER_ADMIN = 'admin'

export const PERM_DEFS = [
  { k: 'review', l: '申请审批', d: '审批 / 驳回学生申报，撤销已出证凭证，代签知情同意' },
  { k: 'activities', l: '活动管理', d: '新建、编辑、暂停与删除活动' },
  { k: 'nfc', l: 'NFC 写卡', d: '把凭证写入标签、登记 M1 卡号、读取标签' },
  { k: 'accounts', l: '账号管理', d: '查看全部账号、重置学生密码、删除用户' },
  { k: 'roster', l: '名册维护', d: '学生 / 教职工 / 班级 / 课程维护与批量导入' },
  { k: 'admins', l: '管理员管理', d: '新增管理员并分配权限、停用或移除管理员' },
]
export const PERM_KEYS = PERM_DEFS.map(p => p.k)
export const PERM_LABEL = Object.fromEntries(PERM_DEFS.map(p => [p.k, p.l]))
export const TEACHER_PERMS = ['review', 'activities', 'nfc']

export function splitPerms(raw) {
  if (Array.isArray(raw)) raw = raw.join(',')
  const s = String(raw == null ? '' : raw).trim()
  if (!s) return []
  if (s === ALL_PERMS) return [ALL_PERMS]
  const out = []
  for (const p of s.split(/[,\s]+/)) {
    const k = p.trim()
    if (!k) continue
    if (k === ALL_PERMS) return [ALL_PERMS]
    if (PERM_KEYS.includes(k) && !out.includes(k)) out.push(k)
  }
  return out
}

export function hasPerm(user, key) {
  if (!user) return false
  const list = splitPerms(user.perms)
  if (list.includes(ALL_PERMS)) return true
  if (list.length) return list.includes(key)
  // 兜底：老 token / 老数据没有 perms 字段时按角色推断，界面不至于整片空白
  if (user.role === 'teacher') return TEACHER_PERMS.includes(key)
  return false
}

export const isSuperAdmin = (user) => !!user && user.role === 'admin' && user.studentId === SUPER_ADMIN

export function permText(raw) {
  const list = splitPerms(raw)
  if (list.includes(ALL_PERMS)) return '全部权限'
  if (!list.length) return '无管理权限'
  return list.map(k => PERM_LABEL[k] || k).join(' / ')
}

export const PERM_TONE = {
  review: 'info', activities: 'warn', nfc: 'teal',
  accounts: 'bad', roster: 'indigo', admins: 'slate',
}
