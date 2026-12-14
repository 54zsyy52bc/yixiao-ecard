import React, { useEffect, useRef, useState } from 'react'
import {
  Printer, ArrowLeft, Loader2, AlertTriangle, CheckCircle2, FileText,
  Share2, Download, Link2,
} from 'lucide-react'
import { api } from '../api.js'
import { isSpecialType } from '../lib/devices.js'
import logoMark from '../assets/ekt.png?inline'

const fmtTime = (v) => (v ? new Date(v).toLocaleString('zh-CN') : '—')
const fmtRange = (a, b) => {
  if (!a && !b) return '活动当日'
  const f = (v) => (v ? new Date(v).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')
  return `${f(a)} 至 ${f(b)}`
}
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)

// 导出用的独立样式：不依赖站点 CSS，下载后离线打开 / 打印都不跑版
const EXPORT_CSS = `
* { box-sizing: border-box; }
body { margin: 0; padding: 24px 16px; background: #f3f4f7; color: #141824;
  font-family: "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif; }
.consent-sheet { max-width: 820px; margin: 0 auto; padding: 44px 52px 40px; background: #fff;
  border: 1px solid #e3e6ec; font-size: 14px; line-height: 1.9; }
.cs-head { display: flex; align-items: center; gap: 16px; padding-bottom: 14px; margin-bottom: 12px; border-bottom: 2px solid #141824; }
.cs-head img { height: 46px; width: auto; flex: 0 0 auto; }
.cs-head h1 { margin: 0 0 4px; font-family: system-ui, "Noto Sans SC", sans-serif; font-size: 21px; font-weight: 700; letter-spacing: .02em; line-height: 1.4; }
.cs-head p { margin: 0; font-size: 11.5px; color: #5A6373; font-family: system-ui, "Noto Sans SC", sans-serif; }
.cs-serial { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: 11.5px; color: #5A6373; margin-bottom: 14px; font-family: system-ui, "Noto Sans SC", sans-serif; }
.cs-lead { margin: 0 0 8px; text-indent: 2em; }
.cs-h2 { margin: 18px 0 8px; font-family: system-ui, "Noto Sans SC", sans-serif; font-size: 14.5px; font-weight: 700; letter-spacing: .02em; }
.cs-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.cs-table th, .cs-table td { border: 1px solid #3B4452; padding: 6px 9px; text-align: left; vertical-align: middle; }
.cs-table th { background: #F4F5F7; font-weight: 600; width: 92px; white-space: nowrap; }
.cs-devices th { width: auto; white-space: normal; }
.cs-devices td, .cs-devices th { font-size: 12.5px; }
.cs-center { text-align: center; }
.cs-empty { text-align: center; color: #6B7484; }
.cs-terms { margin: 0; padding-left: 20px; font-size: 13px; }
.cs-terms li { margin-bottom: 3px; }
.cs-sign { margin-top: 22px; display: flex; flex-direction: column; gap: 16px; }
.cs-sign-row { display: flex; align-items: flex-end; gap: 22px; flex-wrap: wrap; font-size: 13px; }
.cs-sign-row i { display: inline-block; height: 20px; min-width: 96px; border-bottom: 1px solid #3B4452; vertical-align: bottom; }
.cs-sign-row i.short { min-width: 76px; }
.cs-sign-row i.date { min-width: 120px; }
.cs-sign-row i.wide { min-width: 200px; }
.cs-stamp { align-self: flex-end; margin-top: 4px; width: 108px; height: 108px; border: 1px dashed #9AA3B2; border-radius: 50%;
  display: grid; place-items: center; font-size: 12px; color: #6B7484; text-align: center; font-family: system-ui, "Noto Sans SC", sans-serif; }
.cs-foot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 22px; padding-top: 10px;
  border-top: 1px solid #C7CEDA; font-size: 11px; color: #5A6373; font-family: system-ui, "Noto Sans SC", sans-serif; }
.cs-foot span { display: inline-flex; align-items: center; gap: 4px; }
.cs-revoked { margin: 0 0 14px; padding: 10px 14px; border-left: 3px solid #b42318; background: #fef3f2; color: #912018; font-size: 12.5px; line-height: 1.7; }
@media (max-width: 720px) {
  body { padding: 12px 8px; }
  .consent-sheet { padding: 26px 18px 28px; font-size: 13px; }
  .cs-head img { height: 34px; }
  .cs-head h1 { font-size: 16px; }
  .cs-table { font-size: 12px; }
  .cs-table th, .cs-table td { padding: 5px 6px; }
  .cs-table th { width: 72px; }
  .cs-devices { display: block; overflow-x: auto; }
}
@media print {
  @page { size: A4; margin: 14mm; }
  body { padding: 0; background: #fff; }
  .consent-sheet { max-width: none; margin: 0; padding: 0; border: 0; font-size: 12pt; }
  .cs-head { break-inside: avoid; }
  .cs-table, .cs-terms, .cs-sign { break-inside: avoid; }
  .cs-stamp { border-color: #3B4452; color: #3B4452; }
}
`

export function ConsentForm({ id }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [tip, setTip] = useState('')
  const sheetRef = useRef(null)

  useEffect(() => {
    let alive = true
    api.consent(id).then(x => alive && setD(x)).catch(e => alive && setErr(e.message))
    return () => { alive = false }
  }, [id])

  if (err) {
    return (
      <div className="consent-wrap">
        <div className="consent-error">
          <AlertTriangle size={28} />
          <h2>无法生成同意书</h2>
          <p>{err}</p>
          <a className="btn btn-ghost" href="/">返回系统</a>
        </div>
      </div>
    )
  }
  if (!d) {
    return <div className="consent-wrap"><div className="consent-error"><Loader2 className="spin" size={26} /><p>正在生成同意书…</p></div></div>
  }

  const devices = d.devices || []
  const signed = !!d.consent?.agreed
  const pageUrl = typeof location !== 'undefined' ? `${location.origin}/consent/${id}` : ''
  // 还没出证时用短号占位，避免把内部 id 印在正式文件上
  const shortId = String(d.id || '').replace(/^app_/, '').slice(-6).toUpperCase()
  const serialNo = d.certNo || (d.isDraft ? `草稿 ${shortId}` : `待出证 ${shortId}`)
  const fileBase = `家长知情同意书-${safeName(d.name)}-${safeName(d.certNo || shortId)}`

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: '学生携带电子设备入校家长知情同意书',
          text: `${d.name || '学生'} · ${d.activityTitle || d.reason || '自助申报'}`,
          url: pageUrl,
        })
        return
      }
      await navigator.clipboard.writeText(pageUrl)
      setTip('同意书链接已复制，发给家长即可在手机上打开')
    } catch {
      setTip('分享失败，可直接复制地址栏链接发给家长')
    }
    setTimeout(() => setTip(''), 4000)
  }

  const download = () => {
    if (!sheetRef.current) return
    const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${fileBase}</title><style>${EXPORT_CSS}</style></head>
<body>${sheetRef.current.outerHTML}</body></html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileBase}.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    setTip('已下载 HTML 文件，双击用浏览器打开即可打印或另存为 PDF')
    setTimeout(() => setTip(''), 5000)
  }

  return (
    <div className="consent-wrap">
      <div className="consent-toolbar">
        <a className="btn btn-ghost btn-sm" href="/"><ArrowLeft size={14} /> 返回系统</a>
        <div className="ct-right">
          <span className={`badge ${signed ? 'ok' : 'warn'}`}>{signed ? '系统内已标记签署' : '待家长签字'}</span>
          {d.isDraft && <span className="badge grey">草稿 · 未提交</span>}
          {d.isRevoked && <span className="badge bad">凭证已撤销</span>}
          <button className="btn btn-ghost btn-sm" onClick={share}><Share2 size={14} /> 分享</button>
          <button className="btn btn-ghost btn-sm" onClick={download}><Download size={14} /> 下载</button>
          <button className="btn btn-sm" onClick={() => window.print()}><Printer size={14} /> 打印</button>
        </div>
      </div>
      {tip && <p className="consent-tools-tip"><Link2 size={13} /> {tip}</p>}

      <article className="consent-sheet" ref={sheetRef}>
        <header className="cs-head">
          <img src={logoMark} alt="ekt" />
          <div>
            <h1>学生携带电子设备入校家长知情同意书</h1>
            <p>易校 e 卡通 · 学生电子设备入校管理</p>
          </div>
        </header>

        <div className="cs-serial">
          <span>编号：{serialNo}</span>
          <span>生成时间：{fmtTime(Date.now())}</span>
        </div>

        {d.isRevoked && (
          <p className="cs-revoked">
            本同意书对应的电子凭证已于 {fmtTime(d.revokedAt)} 被撤销
            {d.revokeReason ? `：${d.revokeReason}` : ''}。此单据不再作为入校凭据，请勿继续使用。
          </p>
        )}

        <p className="cs-lead">
          尊敬的家长：<br />
          您的孩子申请在下列活动 / 时段内携带电子设备进入校园。为保障学生安全、维护正常教学秩序，现将有关情况告知如下，请您阅读后签署本同意书。
        </p>

        <h2 className="cs-h2">一、学生与监护人信息</h2>
        <table className="cs-table">
          <tbody>
            <tr><th>学生姓名</th><td>{d.name || '—'}</td><th>班级</th><td>{d.className || '—'}</td></tr>
            <tr><th>学号</th><td>{d.studentId || '—'}</td><th>联系电话</th><td>{d.phone || '—'}</td></tr>
            <tr><th>监护人姓名</th><td>{d.consent?.parentName || '____________'}</td><th>监护人电话</th><td>{d.consent?.parentPhone || '____________'}</td></tr>
          </tbody>
        </table>

        <h2 className="cs-h2">二、携带设备清单</h2>
        <table className="cs-table cs-devices">
          <thead>
            <tr><th style={{ width: '8%' }}>序号</th><th style={{ width: '20%' }}>设备类型</th><th>品牌 / 型号</th><th style={{ width: '22%' }}>序列号 / IMEI</th><th style={{ width: '20%' }}>特种设备凭证</th></tr>
          </thead>
          <tbody>
            {devices.length === 0 ? <tr><td colSpan={5} className="cs-empty">未登记设备</td></tr> : devices.map((x, i) => (
              <tr key={i}>
                <td className="cs-center">{i + 1}</td>
                <td>{x.type || '—'}</td>
                <td>{[x.brand, x.model].filter(Boolean).join(' ') || '—'}</td>
                <td>{x.sn || '—'}</td>
                <td>{x.proof || (isSpecialType(x.type) ? '待补' : '—')}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="cs-h2">三、使用场景</h2>
        <table className="cs-table">
          <tbody>
            <tr><th>活动 / 事由</th><td colSpan={3}>{d.activityTitle || d.reason || '自助申报'}</td></tr>
            <tr><th>使用时间</th><td colSpan={3}>{fmtRange(d.enterAt, d.leaveAt)}</td></tr>
            {d.activity?.location && <tr><th>活动地点</th><td colSpan={3}>{d.activity.location}</td></tr>}
            {d.activity?.teacher && <tr><th>负责教师</th><td colSpan={3}>{d.activity.teacher}</td></tr>}
          </tbody>
        </table>

        <h2 className="cs-h2">四、知情事项</h2>
        <ol className="cs-terms">
          <li>学校同意您的孩子在上述活动 / 时段内携带清单所列设备入校，设备仅限用于与学习、活动相关的事项。</li>
          <li>学生应遵守学校电子设备管理规定：课堂、考试、集会及学校明确禁止的时段内不得使用，不得拍摄他人或教学资料并外传。</li>
          <li>设备由学生本人妥善保管，学校不承担设备丢失、损坏的赔偿责任；如有违规使用，学校可暂扣设备并通知家长领回。</li>
          <li>
            相机、摄像机、无人机等特种设备，须先经摄影部审核并出具器材借用凭证，凭证号应如实填写在设备清单中；
            {d.specialDept ? `本次申请涉及${d.specialDept}凭证，未提供凭证的申请不予通过审批。` : '本次申请不涉及特种设备。'}
          </li>
          <li>家长应配合学校做好教育与监督。学生违反规定的，学校有权取消其携带资格，并按校纪处理。</li>
          <li>本同意书一式两份，家长与学校各执一份，自签署之日起生效，至本次活动结束或凭证有效期届满时失效。</li>
        </ol>

        <div className="cs-sign">
          <div className="cs-sign-row">
            <span>家长签字：<i /></span>
            <span>与学生关系：<i className="short" /></span>
            <span>日期：<i className="date" /></span>
          </div>
          <div className="cs-sign-row">
            <span>班主任意见：<i className="wide" /></span>
            <span>签字：<i className="short" /></span>
            <span>日期：<i className="date" /></span>
          </div>
          <div className="cs-stamp">学校（盖章）</div>
        </div>

        <footer className="cs-foot">
          <span>本同意书由易校 e 卡通系统自动生成 · 编号 {serialNo}</span>
          <span>{signed ? <><CheckCircle2 size={11} /> 系统记录：家长已于 {fmtTime(d.consent?.signedAt)} 同意</> : <><FileText size={11} /> 尚未签署，请打印后手写签字</>}</span>
        </footer>
      </article>

      <p className="consent-tip">
        提示：「打印」后可在打印对话框选择「另存为 PDF」；「下载」会保存一份可离线打开的 HTML，
        双击用浏览器打开同样能打印。同意书未提交前属草稿，提交后编号不变。
      </p>
    </div>
  )
}
