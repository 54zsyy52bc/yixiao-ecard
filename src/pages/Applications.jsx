import React, { useEffect, useRef, useState } from 'react'
import {
  ClipboardList, Search, CheckCircle2, XCircle, Eye, FileText, PenLine, Camera,
  Undo2, Trash2, Ban, Loader2,
} from 'lucide-react'
import QRCode from 'qrcode'
import { api } from '../api.js'

const STATUS_BADGE = {
  draft: 'grey', pending: 'warn', approved: 'ok',
  rejected: 'bad', withdrawn: 'grey', revoked: 'bad',
}
const statusBadge = (a) => STATUS_BADGE[a.status] || 'warn'
const titleOf = (a) => a.activityTitle || a.reason || '自助申报'

export function MyApplications({ notify, applyPage }) {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState(null)
  const load = () => api.myApplications().then(setList).catch(e => notify(e.message, true))
  useEffect(() => { load().finally(() => setLoading(false)) }, [])

  const withdraw = async (a) => {
    if (!window.confirm(`撤回「${titleOf(a)}」？\n\n撤回后老师不会再审批这条申请，你可以修改后重新提交。`)) return
    try { await api.withdraw(a.id); notify('已撤回，申请回到你手里'); setDetail(null); load() }
    catch (e) { notify(e.message, true) }
  }
  const removeApp = async (a) => {
    if (!window.confirm(`删除「${titleOf(a)}」这条记录？\n\n删除后不可恢复。`)) return
    try { await api.deleteApplication(a.id); notify('记录已删除'); setDetail(null); load() }
    catch (e) { notify(e.message, true) }
  }

  if (loading) return <div className="center"><span className="spin" /> 加载中…</div>
  return (
    <>
      <div className="page-head"><div><h1>我的申请</h1><p>查看设备入校申报的审批进度与电子凭证；待审批前可自行撤回。</p></div>
        <button className="btn btn-sm" onClick={applyPage}>新建申报</button></div>
      {list.length === 0 ? <div className="card empty"><ClipboardList size={32} style={{ marginBottom: 12 }} /><div>还没有申请记录</div></div> : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap"><table>
            <thead><tr><th>申请类型</th><th>活动 / 理由</th><th>设备</th><th>同意书</th><th>提交时间</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>{list.map(a => <tr key={a.id}>
              <td data-label="申请类型"><b>{a.typeText}</b></td>
              <td data-label="活动 / 理由">{titleOf(a)}</td>
              <td data-label="设备">{a.deviceCount} 件<div style={{ color: 'var(--muted)', fontSize: 11 }}>{a.deviceText}</div></td>
              <td data-label="同意书"><span className={`badge ${!a.consentRequired ? 'grey' : a.consentAgreed ? 'ok' : 'warn'}`}>{a.consentText || (a.consentRequired ? '待签署' : '无需')}</span></td>
              <td data-label="提交时间">{a.status === 'draft' ? '未提交' : a.createdText}</td>
              <td data-label="状态">
                <span className={`badge ${statusBadge(a)}`}>{a.statusText}</span>
                {a.isRevoked && <div className="status-note bad">撤销原因：{a.revokeReason || '未填写'}</div>}
              </td>
              <td data-label="操作"><div className="actions">
                <button className="icon-btn" onClick={() => setDetail(a)} title="详情"><Eye size={15} /></button>
                <a className="icon-btn" href={`/consent/${a.id}`} target="_blank" rel="noreferrer" title="家长知情同意书"><FileText size={15} /></a>
                {a.canWithdraw && <button className="icon-btn" onClick={() => withdraw(a)} title="撤回申请"><Undo2 size={15} /></button>}
                {a.canDelete && <button className="icon-btn danger" onClick={() => removeApp(a)} title="删除记录"><Trash2 size={15} /></button>}
              </div></td>
            </tr>)}</tbody>
          </table></div>
        </div>
      )}
      {detail && (
        <AppDetail
          app={detail}
          role="student"
          notify={notify}
          onClose={() => setDetail(null)}
          onRefresh={load}
          onWithdraw={() => withdraw(detail)}
          onDelete={() => removeApp(detail)}
        />
      )}
    </>
  )
}

export function ApplicationReview({ notify, user }) {
  const [list, setList] = useState([])
  const [filter, setFilter] = useState('pending')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState(null)
  const [revokeMode, setRevokeMode] = useState(false)
  const isAdmin = user?.role === 'admin'
  const load = () => api.applications(filter ? { status: filter } : {}).then(setList).catch(e => notify(e.message, true))
  useEffect(() => { load() }, [filter])
  const shown = list.filter(a => !q || (a.name || '').includes(q) || (a.studentId || '').includes(q))

  const review = async (id, status) => {
    try {
      await api.review(id, { status, reviewNote: status === 'approved' ? '审核通过' : '审核驳回' })
      notify(status === 'approved' ? '已通过' : '已驳回')
      load(); setDetail(null)
    } catch (e) { notify(e.message, true) }
  }
  const removeApp = async (a) => {
    if (!window.confirm(`确定删除「${a.name} · ${titleOf(a)}」这条申报记录吗？\n\n删除后不可恢复；已出证的记录建议用「撤销凭证」保留痕迹。`)) return
    try { await api.deleteApplication(a.id); notify('记录已删除'); setDetail(null); load() }
    catch (e) { notify(e.message, true) }
  }
  const openRevoke = (a) => { setRevokeMode(true); setDetail(a) }

  return (
    <>
      <div className="page-head"><div><h1>申请审批</h1><p>审核学生提交的设备入校申请；通过后生成电子凭证，已出证的可以撤销并记录原因。</p></div></div>
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar" style={{ padding: '16px 18px 0' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['pending', '待审批'], ['approved', '已通过'], ['rejected', '已驳回'], ['revoked', '已撤销'], ['', '全部']].map(([k, l]) => (
              <button key={k} className={`btn btn-sm ${filter === k ? '' : 'btn-ghost'}`} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
          <div style={{ position: 'relative', marginLeft: 'auto' }}><Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索姓名 / 学号" style={{ paddingLeft: 34 }} /></div>
        </div>
        {shown.length === 0 ? <div className="empty">暂无申请</div> : <div className="table-wrap"><table>
          <thead><tr><th>申请人</th><th>类型</th><th>设备</th><th>家长同意</th><th>提交时间</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>{shown.map(a => <tr key={a.id}>
            <td data-label="申请人"><b>{a.name}</b><div style={{ color: 'var(--muted)', fontSize: 11 }}>{a.className} · {a.studentId}</div></td>
            <td data-label="类型">{a.typeText}</td>
            <td data-label="设备">{a.deviceCount} 件{a.hasSpecial && <div style={{ marginTop: 2 }}><span className="badge warn"><Camera size={10} /> 特种设备</span></div>}</td>
            <td data-label="家长同意">{a.consentRequired ? <span className={`badge ${a.consentAgreed ? 'ok' : 'bad'}`}>{a.consentAgreed ? '已签署' : '未签署'}</span> : <span className="badge grey">无需</span>}</td>
            <td data-label="提交时间">{a.submittedText || a.createdText}</td>
            <td data-label="状态">
              <span className={`badge ${statusBadge(a)}`}>{a.statusText}</span>
              {a.isRevoked && <div className="status-note bad">{a.revokeReason || '已撤销'}</div>}
            </td>
            <td data-label="操作"><div className="actions">
              <button className="icon-btn" onClick={() => { setRevokeMode(false); setDetail(a) }} title="详情"><Eye size={15} /></button>
              {a.status === 'pending' && <>
                <button className="icon-btn" style={{ color: 'var(--ok)' }} onClick={() => review(a.id, 'approved')} title="通过"><CheckCircle2 size={15} /></button>
                <button className="icon-btn" style={{ color: 'var(--bad)' }} onClick={() => review(a.id, 'rejected')} title="驳回"><XCircle size={15} /></button>
              </>}
              {a.status === 'approved' && <button className="icon-btn" style={{ color: 'var(--bad)' }} onClick={() => openRevoke(a)} title="撤销凭证"><Ban size={15} /></button>}
              {isAdmin && <button className="icon-btn danger" onClick={() => removeApp(a)} title="删除记录"><Trash2 size={15} /></button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      </div>
      {detail && (
        <AppDetail
          app={detail}
          role={user?.role}
          notify={notify}
          canReview
          canSign
          initialRevoke={revokeMode}
          onClose={() => { setDetail(null); setRevokeMode(false) }}
          onRefresh={load}
          onReview={review}
          onDelete={() => removeApp(detail)}
        />
      )}
    </>
  )
}

function AppDetail({ app, role, onClose, onReview, notify, canSign, initialRevoke, onRefresh, onWithdraw, onDelete }) {
  const [qr, setQr] = useState('')
  const [signing, setSigning] = useState(false)
  const [revoking, setRevoking] = useState(!!initialRevoke)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const revokeRef = useRef(null)
  const isAdmin = role === 'admin'
  const isStudent = role === 'student'

  // 撤销区在详情底部，展开后滚到可见位置，避免要手动往下找
  useEffect(() => {
    if (!revoking) return
    const t = setTimeout(() => revokeRef.current && revokeRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' }), 60)
    return () => clearTimeout(t)
  }, [revoking])

  const sign = async () => {
    setSigning(true)
    try {
      await api.setConsent(app.id, { agreed: true, method: '纸质同意书签署' })
      notify?.('已标记家长已签署')
      onRefresh?.(); onClose()
    } catch (e) { notify?.(e.message, true) }
    finally { setSigning(false) }
  }

  const revoke = async () => {
    if (reason.trim().length < 2) return notify?.('请填写撤销原因（至少 2 个字）', true)
    setBusy(true)
    try {
      await api.revoke(app.id, reason.trim())
      notify?.('凭证已撤销，门岗核验将显示无效')
      onRefresh?.(); onClose()
    } catch (e) { notify?.(e.message, true) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (app.certNo && app.status === 'approved') {
      QRCode.toDataURL(`${location.origin}/verify/${app.certNo}`, { width: 260, margin: 1 }).then(setQr).catch(() => {})
    }
  }, [app.certNo, app.status])

  const rows = [
    ['申请人', app.name], ['学号', app.studentId], ['班级', app.className], ['联系电话', app.phone],
    ['申报类型', app.typeText], ['关联活动', app.activityTitle || '—'], ['携带设备', app.deviceText],
    ['设备数量', `${app.deviceCount} 件`],
    ['家长知情同意', app.consentRequired ? (app.consentAgreed ? `已签署 · ${app.parentText}` : '待签署') : '无需'],
    ...(app.consentAgreed && app.consentSignedText ? [['签署时间', app.consentSignedText]] : []),
    ...(app.hasSpecial ? [['特种设备凭证', app.specialText || '未填写']] : []),
    ['申报理由', app.reason || '—'], ['提交时间', app.submittedText || app.createdText], ['有效期至', app.expireText],
    ['审批状态', app.statusText],
    ...(app.isRevoked ? [['撤销时间', app.revokedText || '—'], ['撤销原因', app.revokeReason || '—']] : []),
    ['电子凭证号', app.certNo || '—'],
  ]

  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal">
        <div className="modal-head"><h3>申报详情</h3><button className="icon-btn" onClick={onClose}>×</button></div>
        {rows.map(([k, v]) => <div className="detail-row" key={k}><span className="k">{k}</span><span className="v">{v}</span></div>)}

        {qr && <div style={{ textAlign: 'center', marginTop: 20 }}>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>入校电子凭证二维码</p>
          <img src={qr} alt="凭证二维码" style={{ width: 200, height: 200 }} />
          <p style={{ fontSize: 16, fontWeight: 700, letterSpacing: 2, marginTop: 8 }}>{app.certNo}</p>
        </div>}

        {revoking && (
          <div className="revoke-box" ref={revokeRef}>
            <label>撤销原因（会显示给学生、同意书与门岗核验页）</label>
            <textarea autoFocus value={reason} onChange={e => setReason(e.target.value)} placeholder="如：设备信息与实际不符 / 活动已取消 / 违反使用规定" />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-danger btn-sm" onClick={revoke} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Ban size={14} />} 确认撤销凭证</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setRevoking(false)}>取消</button>
            </div>
            <p className="hint">撤销后凭证立即失效，但记录与原因会保留，可随时查证。</p>
          </div>
        )}

        <div className="detail-actions">
          <a className="btn btn-ghost" href={`/consent/${app.id}`} target="_blank" rel="noreferrer"><FileText size={15} /> 家长知情同意书</a>
          {canSign && app.consentRequired && !app.consentAgreed && ['pending', 'approved'].includes(app.status) && (
            <button className="btn btn-ghost" onClick={sign} disabled={signing}><PenLine size={15} /> {signing ? '处理中…' : '标记家长已签署'}</button>
          )}
          {!isStudent && app.status === 'approved' && !revoking && (
            <button className="btn btn-danger" onClick={() => setRevoking(true)}><Ban size={15} /> 撤销凭证</button>
          )}
        </div>

        {onReview && app.status === 'pending' && <div className="detail-actions">
          <button className="btn" onClick={() => onReview(app.id, 'approved')}><CheckCircle2 size={15} /> 通过</button>
          <button className="btn btn-danger" onClick={() => onReview(app.id, 'rejected')}><XCircle size={15} /> 驳回</button>
        </div>}

        {onWithdraw && app.canWithdraw && <div className="detail-actions">
          <button className="btn btn-ghost" onClick={onWithdraw}><Undo2 size={15} /> 撤回申请</button>
        </div>}

        {(isAdmin || (isStudent && app.canDelete)) && onDelete && (
          <div className="detail-actions">
            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--bad)' }} onClick={onDelete}><Trash2 size={14} /> 删除这条记录</button>
          </div>
        )}
      </div>
    </div>
  )
}
