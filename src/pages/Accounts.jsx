import React, { useEffect, useState } from 'react'
import {
  Search, Trash2, Users, UserCheck, GraduationCap, Shield, AlertTriangle,
  KeyRound, Loader2, Check, Info, UserCog,
} from 'lucide-react'
import { api } from '../api.js'
import { hasPerm, splitPerms, PERM_LABEL } from '../lib/perms.js'

const ROLE = { student: { l: '学生', c: 'info' }, teacher: { l: '教师', c: 'warn' }, admin: { l: '管理员', c: 'bad' } }
const PERM_TONE = { review: 'info', activities: 'warn', nfc: 'teal', accounts: 'bad', roster: 'indigo', admins: 'slate' }

export function Accounts({ notify, user, go }) {
  const [list, setList] = useState([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [target, setTarget] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetBusy, setResetBusy] = useState(false)
  const canManageAdmins = hasPerm(user, 'admins')
  const load = () => api.accounts().then(setList).catch(e => notify(e.message, true))
  useEffect(() => { load() }, [])
  const shown = list.filter(a => (!filter || a.role === filter) && (!q || (a.name || '').includes(q) || (a.studentId || '').includes(q)))
  const count = (role) => list.filter(a => a.role === role).length
  const defaultCount = list.filter(a => a.defaultPassword).length

  const doDelete = async () => {
    if (!target) return
    setBusy(true)
    try { await api.deleteAccount(target.id); notify(`已删除用户「${target.name}」`); setTarget(null); load() }
    catch (e) { notify(e.message, true) }
    finally { setBusy(false) }
  }

  const openReset = (a) => { setResetTarget(a); setCustom('') }
  const idLabel = (a) => (a?.role === 'teacher' || a?.role === 'admin' ? '工号' : '学号')

  const doReset = async (pw = '') => {
    if (!resetTarget) return
    if (pw && pw.trim().length < 6) return notify('自定义密码至少 6 位', true)
    setResetBusy(true)
    try {
      const r = await api.resetPassword(resetTarget.id, pw.trim())
      notify(r.message || '密码已重置')
      setResetTarget(null)
      setCustom('')
      load()
    } catch (e) { notify(e.message, true) }
    finally { setResetBusy(false) }
  }

  return (
    <>
      <div className="page-head"><div><h1>账号管理</h1><p>查看校内全部账号，重置忘记的密码，或删除不再使用的用户及其权限。</p></div></div>
      <div className="tiles">
        {[
          { l: '全部账号', n: list.length, i: Users, c: 'c-blue' },
          { l: '学生', n: count('student'), i: GraduationCap, c: 'c-indigo' },
          { l: '教师', n: count('teacher'), i: UserCheck, c: 'c-amber' },
          { l: '管理员', n: count('admin'), i: Shield, c: 'c-red' },
          { l: '初始密码', n: defaultCount, i: KeyRound, c: 'c-slate' },
        ].map(t => (
          <div className={`tile ${t.c}`} key={t.l}>
            <span className="tile-ic"><t.i size={18} /></span>
            <span className="tile-n">{t.n}</span>
            <span className="tile-t">{t.l}</span>
          </div>
        ))}
      </div>
      <div className="pwd-note">
        <Info size={14} />
        <span>学生账号的初始密码就是<strong>本人学号</strong>；学生忘记密码时，点右侧钥匙图标即可重置回学号，或临时指定一个新密码。</span>
      </div>
      {canManageAdmins && (
        <div className="pwd-note admin-note">
          <UserCog size={14} />
          <span>管理员密码初始为<strong>本人工号</strong>。需要增减管理员或分配权限，请到「管理员团队」。</span>
          <button className="btn btn-sm" onClick={() => go?.('admins')}>管理员团队</button>
        </div>
      )}
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar" style={{ padding: '16px 18px 0' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['', '全部'], ['student', '学生'], ['teacher', '教师'], ['admin', '管理员']].map(([k, l]) => (
              <button key={k} className={`btn btn-sm ${filter === k ? '' : 'btn-ghost'}`} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
          <div style={{ position: 'relative', marginLeft: 'auto' }}><Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索姓名 / 学号" style={{ paddingLeft: 34 }} /></div>
        </div>
        {shown.length === 0 ? <div className="empty">暂无账号</div> : <div className="table-wrap"><table>
          <thead><tr><th>姓名</th><th>学号/工号</th><th>角色</th><th>班级 / 学科</th><th>密码</th><th>申报</th><th>操作</th></tr></thead>
          <tbody>{shown.map(a => <tr key={a.id}>
            <td data-label="姓名"><b>{a.name}</b></td>
            <td data-label="学号/工号">{a.studentId}</td>
            <td data-label="角色">
              <span className={`badge ${ROLE[a.role]?.c || 'grey'}`}>{ROLE[a.role]?.l || a.role}</span>
              {a.role === 'admin' && (
                <div className="acct-perms">
                  {a.isSuper
                    ? <span className="badge warn">全部权限</span>
                    : splitPerms(a.perms).length
                      ? splitPerms(a.perms).map(k => <span key={k} className={`badge ${PERM_TONE[k] || 'grey'}`}>{PERM_LABEL[k] || k}</span>)
                      : <span className="badge grey">无管理权限</span>}
                  {a.enabled === 0 && <span className="badge grey">已停用</span>}
                </div>
              )}
            </td>
            <td data-label="班级 / 学科">{a.className || a.subject || '—'}</td>
            <td data-label="密码">
              {a.role === 'admin'
                ? a.defaultPassword
                  ? <span className="badge warn" title="当前密码即本人工号">初始（工号）</span>
                  : a.hasAccount ? <span className="badge ok">已自定义</span> : <span className="badge grey">未建档</span>
                : a.defaultPassword
                  ? <span className="badge warn" title="当前密码即本人学号">初始（学号）</span>
                  : a.hasAccount
                    ? <span className="badge ok">已自定义</span>
                    : <span className="badge grey" title="还没登录过，首次登录即自动建档">未建档</span>}
            </td>
            <td data-label="申报">{a.appCount} 条<div style={{ color: 'var(--muted)', fontSize: 11 }}>待审 {a.pendingCount} · 通过 {a.approvedCount}</div></td>
            <td data-label="操作">
              <div className="row-actions">
                <button
                  className="icon-btn"
                  disabled={a.isSuper}
                  onClick={() => openReset(a)}
                  title={a.isSuper ? '内置超管密码不可在此重置' : `重置密码（${idLabel(a)}）`}
                ><KeyRound size={15} /></button>
                <button
                  className="icon-btn danger"
                  disabled={a.isSuper || (a.role === 'admin' && !canManageAdmins)}
                  onClick={() => setTarget(a)}
                  title={a.isSuper ? '不能删除内置超管' : a.role === 'admin' && !canManageAdmins ? '删除管理员需要「管理员管理」权限' : '删除用户'}
                ><Trash2 size={15} /></button>
              </div>
            </td>
          </tr>)}</tbody>
        </table></div>}
      </div>
      {target && <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) setTarget(null) }}>
        <div className="modal" style={{ maxWidth: 440 }}>
          <div className="modal-head"><h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--bad)' }}><AlertTriangle size={20} /> 确认删除用户</h3><button className="icon-btn" onClick={() => setTarget(null)}>×</button></div>
          <p style={{ lineHeight: 1.9 }}>确定删除用户 <b>「{target.name}」（{target.studentId}）</b> 吗？</p>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10 }}>将同时移除该用户的登录账号与教师/管理员权限。此操作不可撤销。</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            <button className="btn btn-danger" onClick={doDelete} disabled={busy}>{busy ? '删除中…' : '确认删除'}</button>
            <button className="btn btn-ghost" onClick={() => setTarget(null)}>取消</button>
          </div>
        </div>
      </div>}
      {resetTarget && <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) setResetTarget(null) }}>
        <div className="modal" style={{ maxWidth: 460 }}>
          <div className="modal-head">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><KeyRound size={19} /> 重置密码</h3>
            <button className="icon-btn" onClick={() => setResetTarget(null)}>×</button>
          </div>
          <p style={{ lineHeight: 1.9, marginTop: 0 }}>
            <b>「{resetTarget.name}」</b>（{resetTarget.studentId}）<br />
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>
              {resetTarget.hasAccount ? '重置后旧密码立即失效，请把新密码告诉本人。' : '该账号还没建立登录信息，重置会一并建档。'}
            </span>
          </p>

          <div className="pwd-reset-default">
            <div>
              <b>重置为{idLabel(resetTarget)}</b>
              <span>新密码即 <code>{resetTarget.studentId}</code>，本人登录后可自行修改。</span>
            </div>
            <button className="btn btn-sm" disabled={resetBusy} onClick={() => doReset('')}>
              {resetBusy ? <Loader2 size={14} className="spin" /> : <Check size={14} />} 重置为{idLabel(resetTarget)}
            </button>
          </div>

          <div className="pwd-reset-custom">
            <label>或临时指定一个新密码（至少 6 位）</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                value={custom}
                onChange={e => setCustom(e.target.value)}
                placeholder="如 ecard2026"
                style={{ flex: '1 1 180px' }}
                autoComplete="off"
              />
              <button className="btn btn-ghost" disabled={resetBusy || custom.trim().length < 6} onClick={() => doReset(custom)}>
                设为该密码
              </button>
            </div>
          </div>

          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setResetTarget(null)}>取消</button>
          </div>
        </div>
      </div>}
    </>
  )
}
