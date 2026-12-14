// Web NFC 封装：写卡 / 读卡 / 错误翻译
// 仅 Android Chrome（89+）且 HTTPS 环境可用；iOS 不支持 Web NFC。

export function nfcSupported() {
  return typeof window !== 'undefined' && 'NDEFReader' in window
}

export function certUrl(certNo) {
  const base = typeof location !== 'undefined' ? location.origin : ''
  return `${base}/verify/${String(certNo || '').toUpperCase()}`
}

export function extractCert(text) {
  const m = String(text || '').match(/DZ[A-Z0-9]{8,}/i)
  return m ? m[0].toUpperCase() : ''
}

/** 把 Web NFC 的异常翻译成能看懂的中文 */
export function nfcError(e) {
  const name = e?.name || ''
  const map = {
    NotAllowedError: '未获得 NFC 权限，或标签离开太快，请重试并在提示时允许使用 NFC',
    NotSupportedError: '当前设备或浏览器不支持 Web NFC（需 Android Chrome，且系统已开启 NFC）',
    NotReadableError: 'NFC 硬件不可用，请确认系统 NFC 开关已打开',
    NetworkError: '与标签的传输中断了，请把标签贴稳后再试一次',
    AbortError: '操作已取消',
    InvalidStateError: 'NFC 正忙，请稍候再试',
  }
  return map[name] || e?.message || 'NFC 操作失败'
}

function decodeRecord(record) {
  try {
    if (record.recordType === 'text') {
      const text = new TextDecoder(record.encoding || 'utf-8').decode(record.data)
      // 文本记录可能带语言码前缀（如 zh），读出来只用于展示，去掉开头的语言标记
      return text.replace(/^[a-z]{2}(?=[\u4e00-\u9fa5A-Za-z0-9])/, '')
    }
    if (record.recordType === 'url' || record.recordType === 'absolute-url') {
      return new TextDecoder().decode(record.data)
    }
    if (record.recordType === 'mime') return `[${record.mediaType || 'mime'}] ${record.data ? record.data.byteLength : 0} 字节`
    if (record.recordType === 'empty') return '（空记录）'
    return `[${record.recordType}]`
  } catch {
    return `[${record.recordType}]`
  }
}

export function parseMessage(message) {
  const records = Array.from(message?.records || []).map(r => ({ type: r.recordType, text: decodeRecord(r) }))
  const joined = records.map(r => r.text).join('\n')
  return { serialNumber: message?.serialNumber || '', records, certNo: extractCert(joined) }
}

/** 写入一组 NDEF 记录（需在用户手势中调用） */
export async function writeNfc(records) {
  if (!nfcSupported()) throw Object.assign(new Error('浏览器不支持 Web NFC'), { name: 'NotSupportedError' })
  const ndef = new window.NDEFReader()
  await ndef.write({ records })
}

// ---------- M1（Mifare Classic）兜底 ----------
// Web NFC 只能写 NDEF，M1 卡要先做扇区认证。浏览器拿不到 M1 的读写接口，
// 所以这里准备一套「默认密钥碰运气」的策略：先按 NDEF 直接写，写不进去就判定为 M1，
// 有原生壳（Android WebView / Capacitor 注入的 ECardNFC）时用默认密钥逐个试；
// 没有原生壳时退到「卡号绑定」——读卡器读到 UID，直接把 UID 绑到凭证上。
export const DEFAULT_M1_KEYS = [
  { type: 'A', key: 'FFFFFFFFFFFF', note: '出厂默认密钥 A（最常见）' },
  { type: 'B', key: 'FFFFFFFFFFFF', note: '出厂默认密钥 B' },
  { type: 'A', key: 'A0A1A2A3A4A5', note: '公共通用密钥 A' },
  { type: 'A', key: 'D3F7D3F7D3F7', note: '门禁卡常见密钥 A' },
  { type: 'A', key: '000000000000', note: '全零密钥 A' },
]

export function nativeNfcBridge() {
  const b = typeof window !== 'undefined' ? window.ECardNFC : null
  return b && typeof b.m1Write === 'function' ? b : null
}

/** 判断这个错误是不是「标签不是 NDEF / 是 M1」 */
export function isM1Error(e) {
  const name = e?.name || ''
  const msg = String(e?.message || '')
  if (name === 'NotSupportedError') return true
  return /no ndef|not ndef|ndef (support|format)|not formatted|unsupported tag|mifare/i.test(msg)
}

/**
 * 智能写卡：NDEF 直写 → 失败重试 → M1 判定 → 默认密钥尝试（需原生壳）
 * @returns {{ok:boolean, via:'ndef'|'m1'|'', kind:'m1'|'other'|'', message?:string, triedKeys?:Array, keyUsed?:string, uid?:string, attempts:number}}
 */
export async function writeNfcSmart(records, { retries = 1 } = {}) {
  let lastErr = null
  let attempts = 0
  for (let i = 0; i <= retries; i++) {
    attempts++
    try {
      await writeNfc(records)
      return { ok: true, via: 'ndef', kind: '', attempts }
    } catch (e) {
      lastErr = e
      if (isM1Error(e)) break          // M1 卡重试也没用，直接换策略
      if (i < retries) await new Promise(r => setTimeout(r, 320))
    }
  }

  const m1 = isM1Error(lastErr)
  const bridge = nativeNfcBridge()
  if (m1 && bridge) {
    // 原生壳：用默认密钥逐个试，哪个通就用哪个
    try {
      const text = (records.find(r => r.recordType === 'text') || {}).data || ''
      const url = (records.find(r => r.recordType === 'url') || {}).data || ''
      const res = await bridge.m1Write({ url, text, keys: DEFAULT_M1_KEYS.map(k => k.key) })
      if (res && res.ok) {
        return { ok: true, via: 'm1', kind: '', keyUsed: res.keyUsed || '', uid: res.uid || '', attempts: attempts + 1 }
      }
      return {
        ok: false, via: '', kind: 'm1', attempts: attempts + 1,
        message: res?.message || 'M1 卡写入失败：默认密钥都没通过认证，可能需要管理员提供专用密钥',
        triedKeys: DEFAULT_M1_KEYS, uid: res?.uid || '',
      }
    } catch (e) {
      return {
        ok: false, via: '', kind: 'm1', attempts: attempts + 1,
        message: e?.message || 'M1 卡写入失败', triedKeys: DEFAULT_M1_KEYS,
      }
    }
  }

  return {
    ok: false, via: '', kind: m1 ? 'm1' : 'other', attempts,
    message: m1 ? '这张卡不是 NDEF 格式（多半是 M1 / Mifare Classic 卡），浏览器无法直接写入。' : nfcError(lastErr),
    triedKeys: m1 ? DEFAULT_M1_KEYS : [], error: lastErr,
  }
}

/** 规范化卡号：去掉空格、冒号、连字符，统一大写 */
export function normalizeUid(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '')
}

/**
 * 单次读卡：开始扫描，读到第一张标签后自动停止
 * @returns {{ promise: Promise<{serialNumber:string, records:Array, certNo:string}>, stop: () => void }}
 */
export function readNfcOnce(timeout = 25000) {
  if (!nfcSupported()) throw Object.assign(new Error('浏览器不支持 Web NFC'), { name: 'NotSupportedError' })
  const ndef = new window.NDEFReader()
  const ctrl = new AbortController()
  let done = false
  const stop = () => {
    if (done) return
    done = true
    try { ctrl.abort() } catch {}
  }
  const timer = setTimeout(stop, timeout)

  const promise = new Promise((resolve, reject) => {
    ndef.onreading = (ev) => {
      clearTimeout(timer)
      const out = parseMessage(ev.message)
      stop()
      resolve(out)
    }
    ndef.onreadingerror = () => {
      clearTimeout(timer)
      stop()
      reject(new Error('无法读取该标签，可能不是 NDEF 格式，请更换标签'))
    }
    ctrl.signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(Object.assign(new Error('已取消读卡'), { name: 'AbortError' }))
    })
    ndef.scan({ signal: ctrl.signal }).catch(err => {
      clearTimeout(timer)
      stop()
      reject(err)
    })
  })
  // 避免 unhandledrejection：调用方仍可 await 原 promise
  promise.catch(() => {})
  return { promise, stop }
}

/** 生成写卡用的记录集合：URL 记录用于刷开核验页，文本记录供其他 App 读取 */
export function buildCardRecords({ certNo, name, studentId, className, activityTitle, expireAt }) {
  const url = certUrl(certNo)
  const lines = [
    '易校 e 卡通 · 电子凭证',
    `姓名：${name || '—'}`,
    `学号：${studentId || '—'}`,
    `班级：${className || '—'}`,
    activityTitle ? `活动：${activityTitle}` : '',
    `凭证号：${String(certNo).toUpperCase()}`,
    expireAt ? `有效期至：${new Date(expireAt).toLocaleDateString('zh-CN')}` : '',
    url,
  ].filter(Boolean)
  return [
    { recordType: 'url', data: url },
    { recordType: 'text', data: lines.join('\n'), lang: 'zh-CN' },
  ]
}
