import React, { useEffect, useState } from 'react'
import { CalendarDays, ClipboardList, CheckCircle2, Clock3, Users, ArrowRight, ShieldCheck } from 'lucide-react'
import { api } from '../api.js'
import { hasPerm, splitPerms } from '../lib/perms.js'

export function Dashboard({ user, go, notify }) {
  const [acts, setActs] = useState([])
  const [apps, setApps] = useState([])
  const [accounts, setAccounts] = useState([])
  const canReview = user.role === 'student' || hasPerm(user, 'review')
  const canAccounts = hasPerm(user, 'accounts')
  useEffect(() => {
    api.activities().then(setActs).catch(() => {})
    if (user.role === 'student') api.myApplications().then(setApps).catch(() => {})
    else if (canReview) api.applications().then(setApps).catch(() => {})
    if (canAccounts) api.accounts().then(setAccounts).catch(() => {})
  }, [])

  const open = acts.filter(a => a.viewStatus === 'open').length
  const pending = apps.filter(a => a.status === 'pending').length
  const approved = apps.filter(a => a.status === 'approved').length

  const stats = [
    { label: '开放活动', n: open, icon: CalendarDays, cls: 'c-blue', to: 'activities' },
    { label: user.role === 'student' ? '我的申请' : '待审批', n: user.role === 'student' ? apps.length : pending, icon: ClipboardList, cls: 'c-indigo', to: user.role === 'student' ? 'mine' : 'review' },
    { label: '已通过', n: approved, icon: CheckCircle2, cls: 'c-teal', to: user.role === 'student' ? 'mine' : 'review' },
  ]
  if (canAccounts) stats.push({ label: '校内账号', n: accounts.length, icon: Users, cls: 'c-amber', to: 'accounts' })
  else if (canReview) stats.push({ label: '待处理', n: pending, icon: Clock3, cls: 'c-amber', to: 'review' })

  const myPerms = splitPerms(user.perms)
  const permLine = user.role === 'student' ? ''
    : myPerms.includes('*') ? '全部权限'
      : myPerms.map(k => ({ review: '审批', activities: '活动', nfc: '写卡', accounts: '账号', roster: '名册', admins: '管理员' }[k] || k)).join(' · ')

  return (
    <>
      <div className="page-head">
        <div>
          <h1>你好，{user.name}</h1>
          <p>这里是{user.role === 'student' ? '你的电子设备入校概览' : '学校电子设备入校管理总览'}。</p>
        </div>
        {permLine && (
          <span className="badge info" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <ShieldCheck size={13} /> 我的权限：{permLine}
          </span>
        )}
      </div>
      <div className="tiles">
        {stats.map(s => (
          <button className={`tile ${s.cls}`} key={s.label} onClick={() => go(s.to)}>
            <span className="tile-ic"><s.icon size={18} /></span>
            <span className="tile-n">{s.n}</span>
            <span className="tile-t">{s.label}</span>
          </button>
        ))}
      </div>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h3 style={{ fontSize: 16 }}>最新活动</h3>
          <button className="btn btn-ghost btn-sm" onClick={() => go('activities')}>查看全部 <ArrowRight size={14} /></button>
        </div>
        {acts.length === 0 ? <div className="empty">暂无活动</div> : (
          <div className="table-wrap"><table>
            <thead><tr><th>活动名称</th><th>学科 / 教师</th><th>地点</th><th>时间</th><th>状态</th></tr></thead>
            <tbody>{acts.slice(0, 6).map(a => <tr key={a.id}>
              <td data-label="活动名称"><b>{a.title}</b></td>
              <td data-label="学科 / 教师">{a.subject} · {a.teacher}</td>
              <td data-label="地点">{a.location || '—'}</td>
              <td data-label="时间">{a.dateText}</td>
              <td data-label="状态"><span className={`badge ${a.viewStatus === 'open' ? 'ok' : 'grey'}`}>{a.statusText}</span></td>
            </tr>)}</tbody>
          </table></div>
        )}
      </div>
    </>
  )
}
