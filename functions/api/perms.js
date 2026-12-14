// ===== 权限键与判定 =====
// 管理员不再是「一刀切」角色：每个管理员在 admins 表里带一份权限清单（perms）。
// '*' 表示超级管理员（内置 admin），不可被降权或删除。
import { ApiError } from './utils.js'

export const SUPER_ADMIN = 'admin'
export const ALL_PERMS = '*'

// 权限项：k = 存库的键，l = 中文名，d = 说明（前端勾选时展示）
export const PERM_DEFS = [
  { k: 'review', l: '申请审批', d: '审批 / 驳回学生申报，撤销已出证凭证，代签知情同意' },
  { k: 'activities', l: '活动管理', d: '新建、编辑、暂停与删除活动' },
  { k: 'nfc', l: 'NFC 写卡', d: '把凭证写入标签、登记 M1 卡号、读取标签' },
  { k: 'accounts', l: '账号管理', d: '查看校内全部账号、重置学生密码、删除用户' },
  { k: 'roster', l: '名册维护', d: '学生 / 教职工 / 班级 / 课程维护与批量导入' },
  { k: 'admins', l: '管理员管理', d: '新增管理员并分配权限、停用或移除管理员' },
]
export const PERM_KEYS = PERM_DEFS.map(p => p.k)
export const PERM_LABEL = Object.fromEntries(PERM_DEFS.map(p => [p.k, p.l]))

// 教师天然拥有的权限（教师端：审批 / 活动 / 写卡）
export const TEACHER_PERMS = ['review', 'activities', 'nfc']

/** "review,nfc" / ['review'] / "*" → 规范化数组 */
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

/** 只保留合法权限键，用于写库 */
export function normPerms(raw) {
  return splitPerms(raw)
}

export function permText(raw) {
  const list = splitPerms(raw)
  if (list.includes(ALL_PERMS)) return '全部权限'
  if (!list.length) return '无管理权限'
  return list.map(k => PERM_LABEL[k] || k).join(' / ')
}

export function hasPerm(user, key) {
  const list = splitPerms(user?.perms)
  return list.includes(ALL_PERMS) || list.includes(key)
}

export function canAny(user, keys = []) {
  return keys.some(k => hasPerm(user, k))
}

export function requirePerm(user, ...keys) {
  if (!user) throw new ApiError('请先登录', 401, 'NO_AUTH')
  if (!canAny(user, keys)) {
    const names = keys.map(k => PERM_LABEL[k] || k).join(' / ')
    throw new ApiError(`无「${names}」权限，请联系超级管理员分配`, 403, 'FORBIDDEN')
  }
}

/**
 * 解析一个登录用户的最终权限（以数据库为准，权限改动立即生效，无需重新登录）
 * - 学生：无管理权限
 * - 教师：固定三项（审批 / 活动 / 写卡）
 * - 管理员：admins.perms；被停用则立即失效
 */
export async function resolvePerms(store, user) {
  if (!user) return []
  if (user.role === 'student') return []
  if (user.role === 'teacher') return TEACHER_PERMS.slice()
  if (user.studentId === SUPER_ADMIN) return [ALL_PERMS]
  const row = await store.getAdmin(user.studentId)
  // 老数据（迁移前由白名单自动建的管理员）没有权限记录：给全部权限，避免把自己锁在门外
  if (!row) return [ALL_PERMS]
  if (Number(row.enabled) === 0) return []
  return splitPerms(row.perms)
}
