import React, { useEffect, useState } from 'react'
import { Download, Smartphone, CheckCircle2, Share2, MoreVertical } from 'lucide-react'
import { onInstallAvailable, promptInstall, isStandalone, isIOS, isAndroid } from '../lib/pwa.js'

/**
 * 安装到桌面 / 添加到主屏幕 的统一下载卡片
 * - 支持 beforeinstallprompt：直接弹系统安装框
 * - iOS Safari：给出「分享 → 添加到主屏幕」图示步骤
 * - 已安装：显示状态，不再打扰
 */
export function InstallCard({ notify, compact = false }) {
  const [installed, setInstalled] = useState(isStandalone())
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (isStandalone()) return
    return onInstallAvailable(ev => setReady(!!ev))
  }, [])

  const install = async () => {
    const r = await promptInstall()
    if (r === 'accepted') { setInstalled(true); notify?.('已开始安装，完成后可从桌面直接打开') }
    else if (r === 'unavailable') notify?.('请用浏览器菜单中的「添加到主屏幕」完成安装', true)
  }

  if (installed) {
    if (compact) return <span className="badge ok">已在桌面</span>
    return (
      <div className="install-card done">
        <span className="ic"><CheckCircle2 size={20} /></span>
        <div className="tx"><b>已安装到桌面</b><span>当前以独立窗口运行，可离线打开已缓存的页面。</span></div>
      </div>
    )
  }

  if (compact) {
    return (
      <button className="btn btn-ghost btn-sm" onClick={install} disabled={!ready && !isIOS()}>
        <Download size={14} /> 安装
      </button>
    )
  }

  const ios = isIOS()
  const android = isAndroid()

  return (
    <div className="install-card">
      <span className="ic"><Smartphone size={20} /></span>
      <div className="tx">
        <b>把「易校 e 卡通」装到桌面</b>
        <span>
          {ready
            ? '像 App 一样全屏打开，支持离线查看已访问页面。'
            : ios
              ? 'iPhone / iPad：点 Safari 底部的分享按钮 → 添加到主屏幕。'
              : android
                ? 'Android：点浏览器右上角菜单 → 添加到主屏幕。'
                : '在 Chrome / Edge 地址栏右侧点「安装」图标，或使用浏览器菜单安装。'}
        </span>
        {!ready && (ios || android) && (
          <span className="install-steps">
            {ios ? <><Share2 size={13} /> 分享</> : <><MoreVertical size={13} /> 菜单</>}
            <i>→</i><span>添加到主屏幕</span>
          </span>
        )}
      </div>
      {ready && <button className="btn" onClick={install}><Download size={15} /> 安装</button>}
    </div>
  )
}
