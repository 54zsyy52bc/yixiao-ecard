// ===== 易校 e 卡通 · 后端公共工具 =====
// 安全设计：无默认密钥、PBKDF2 加盐哈希、HMAC JWT、角色权限校验

const enc = new TextEncoder()
const dec = new TextDecoder()

// ---------- 配置：强制注入，杜绝默认口令 ----------
export function getConfig(env) {
  const missing = []
  for (const key of ['JWT_SECRET']) {
    if (!env[key]) missing.push(key)
  }
  if (missing.length) {
    throw new Error(`服务端密钥未配置：${missing.join(', ')}，请用 wrangler pages secret put 设置`)
  }
  return {
    JWT_SECRET: env.JWT_SECRET,
    JWT_TTL: parseInt(env.JWT_TTL || '86400000', 10),
    // 教师/管理员兜底口令：未配置则不允许用口令兜底，必须走白名单
    TEACHER_CODE: env.TEACHER_CODE || null,
    ADMIN_CODE: env.ADMIN_CODE || null,
    VERIFY_BASE: env.VERIFY_BASE || '',
  }
}

// ---------- 响应 ----------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
}
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS },
  })
}
export function ok(data) { return json({ ok: true, data: data ?? null }) }
export function fail(message, status = 400, code = 'ERR') {
  return json({ ok: false, error: message, code }, status)
}
export function preflight() { return new Response(null, { status: 204, headers: CORS }) }

export class ApiError extends Error {
  constructor(message, status = 400, code = 'ERR') {
    super(message); this.status = status; this.code = code
  }
}

// ---------- base64url ----------
function b64url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  const bin = atob(s)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// ---------- 密码哈希：PBKDF2-SHA256, 10万次, 随机盐 ----------
// 注意：Cloudflare Workers 的 WebCrypto 限制 PBKDF2 迭代次数 <= 100000
const PBKDF2_ITER = 100000
export async function hashPassword(plain) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITER, hash: 'SHA-256' }, key, 256
  )
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('')
  const hashHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('')
  return `pbkdf2$${PBKDF2_ITER}$${saltHex}$${hashHex}`
}

export async function verifyPassword(stored, plain) {
  const s = String(stored || '')
  if (typeof plain !== 'string' || !plain) return false
  if (s.startsWith('pbkdf2$')) {
    const [, iter, saltHex, hashHex] = s.split('$')
    if (!iter || !saltHex || !hashHex) return false
    const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)))
    const key = await crypto.subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: parseInt(iter, 10), hash: 'SHA-256' }, key, 256
    )
    const got = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('')
    return got === hashHex
  }
  // 兼容旧数据：sha256:<摘要>（无盐），校验后建议用户改密码
  if (s.startsWith('sha256:')) {
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(plain))
    const b64 = b64url(digest).replace(/-/g, '').replace(/_/g, '').slice(0, 43)
    return s === `sha256:${b64}`
  }
  return false // 明文密码一律拒绝
}

// ---------- JWT（HMAC-SHA256，带过期与角色）----------
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}
export async function signToken(payload, cfg) {
  const header = { alg: 'HS256', typ: 'JWT' }
  const body = { ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor((Date.now() + cfg.JWT_TTL) / 1000) }
  const data = `${b64url(enc.encode(JSON.stringify(header)))}.${b64url(enc.encode(JSON.stringify(body)))}`
  const key = await hmacKey(cfg.JWT_SECRET)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return `${data}.${b64url(sig)}`
}
export async function verifyToken(token, cfg) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const data = `${parts[0]}.${parts[1]}`
  try {
    const key = await hmacKey(cfg.JWT_SECRET)
    const valid = await crypto.subtle.verify('HMAC', key, fromB64url(parts[2]), enc.encode(data))
    if (!valid) return null
    const payload = JSON.parse(dec.decode(fromB64url(parts[1])))
    if (payload.exp && payload.exp * 1000 < Date.now()) return null
    return payload
  } catch { return null }
}
export async function authFrom(request, cfg) {
  const h = request.headers.get('Authorization') || ''
  if (!h.startsWith('Bearer ')) return null
  return verifyToken(h.slice(7), cfg)
}

// ---------- 角色权限 ----------
export function requireRole(user, ...roles) {
  if (!user) throw new ApiError('请先登录', 401, 'NO_AUTH')
  if (!roles.includes(user.role)) throw new ApiError('无权限执行此操作', 403, 'FORBIDDEN')
}

// ---------- 通用小工具 ----------
export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`
}
export function genCertNo() {
  const d = new Date()
  const p = (n) => n < 10 ? `0${n}` : `${n}`
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  for (let i = 0; i < 4; i++) s += charset[bytes[i] % charset.length]
  return `DZ${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${s}`
}
export function parseJSON(str, fallback) {
  if (str == null) return fallback
  if (typeof str !== 'string') return str
  try { return JSON.parse(str) } catch { return fallback }
}
export function normalizeDevices(list) {
  if (!Array.isArray(list)) return []
  return list.filter(d => d && (d.type || d.brand || d.model || d.sn || d.proof)).slice(0, 5).map(d => ({
    type: String(d.type || '').trim() || '其他',
    brand: String(d.brand || '').trim(),
    model: String(d.model || '').trim(),
    sn: String(d.sn || '').trim(),
    proof: String(d.proof || '').trim(),
  }))
}
