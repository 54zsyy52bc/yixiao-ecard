// PWA 安装能力：捕获 beforeinstallprompt、判断 iOS / 已安装状态

let deferred = null
const listeners = new Set()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    listeners.forEach(fn => { try { fn(e) } catch {} })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach(fn => { try { fn(null) } catch {} })
  })
}

export function onInstallAvailable(fn) {
  listeners.add(fn)
  if (deferred) { try { fn(deferred) } catch {} }
  return () => listeners.delete(fn)
}

export function canInstall() {
  return !!deferred
}

/** 触发安装弹窗，返回 'accepted' | 'dismissed' | 'unavailable' */
export async function promptInstall() {
  if (!deferred) return 'unavailable'
  const evt = deferred
  deferred = null
  try {
    evt.prompt()
    const choice = await evt.userChoice
    return choice?.outcome || 'dismissed'
  } catch {
    return 'unavailable'
  }
}

export function isStandalone() {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    window.navigator.standalone === true
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isAndroid() {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
}

/** 注册 Service Worker（仅生产构建，避免开发时缓存干扰） */
export function registerSW() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  if (!import.meta.env.PROD) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
