import React, { useEffect, useState } from 'react'
import {
  Save, Loader2, KeyRound, Info, Nfc, LogOut, ClipboardList, CheckCircle2,
  Clock3, CalendarDays, Phone, Hash, School, ChevronRight, UserRound,
} from 'lucide-react'
import { api, setSession, getToken } from '../api.js'
import { nfcSupported } from '../lib/nfc.js'
import { InstallCard } from '../components/InstallCard.jsx'

const ROLE_LABEL = { student: '学生', teacher: '教师', admin: '管理员' }
const AVATAR_TONE = ['c-blue', 'c-indigo', 'c-teal', 'c-cyan', 'c-magenta', 'c-slate']

function tone(seed) {
  const s = String(seed || '')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return AVATAR_TONE[h % AVATAR_TONE.length]
}

export function Profile({ user, notify, go, onLogout, onUserUpdate }) {
  const [form, setForm] = useState({ name: user.name || '', phone: user.phone || '', className: user.className || '' })
  const [busy, setBusy] = useState(false)
  const [stats, setStats] = useState(null)
  const isStudent = user.role === 'student'

  useEffect(() => {
    const load = isStudent ? api.myApplications() : api.applications()
    load.then(list => {
      setStats({
        all: list.length,
        pending: list.filter(a => a.status === 'pending').length,
        approved: list.filter(a => a.status === 'approved').length,
      })
    }).catch(() => {})
  }, [isStudent])

  const save = async (e) => {
    e.preventDefault()
    const patch = {}
    if (form.name.trim() !== (user.name || '')) patch.name = form.name.trim()
    if ((form.phone.trim() || '') !== (user.phone || '')) patch.phone = form.phone.trim()
    if (isStudent && (form.className.trim() || '') !== (user.className || '')) patch.className = form.className.trim()
    if (!Object.keys(patch).length) return notify('资料没有变化')
    setBusy(true)
    try {
      const d = await api.updateProfile(patch)
      setSession(d.token || getToken(), d.user)
      onUserUpdate?.(d.user)
      notify('资料已保存')
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }

  const actions = [
    { k: 'password', l: '修改密码', d: '定期更换，密码以加盐哈希存储', i: KeyRound, to: 'password' },
    ...(nfcSupported() && user.role !== 'student'
      ? [{ k: 'nfc', l: 'NFC 写卡', d: '把电子凭证写入 NFC 标签', i: Nfc, to: 'nfc' }]
      : []),
    { k: 'about', l: '关于易校 e 卡通', d: '版本信息、隐私说明与更新日志', i: Info, to: 'about' },
  ]

  return (
    <div className="profile">
      <div className="page-head"><div><h1>个人中心</h1><p>查看与维护你的账号资料、安全设置与应用偏好。</p></div></div>

      <div className={`profile-hero ${tone(user.studentId)}`}>
        <div className="avatar">{String(user.name || '·').slice(0, 1)}</div>
        <div className="ph-meta">
          <div className="ph-name">{user.name || '未命名用户'}</div>
          <div className="ph-sub">
            <span className={`badge ${user.role === 'admin' ? 'bad' : user.role === 'teacher' ? 'warn' : 'info'}`}>{ROLE_LABEL[user.role] || user.role}</span>
            <span>{user.className || '—'}</span>
            <span className="dot">·</span>
            <span>{(isStudent ? '学号 ' : '工号 ') + (user.studentId || '—')}</span>
          </div>
        </div>
      </div>

      <div className="mini-stats">
        {[
          { l: isStudent ? '我的申请' : '全部申请', n: stats?.all ?? '—', i: ClipboardList, c: 'c-blue', to: isStudent ? 'mine' : 'review' },
          { l: '待处理', n: stats?.pending ?? '—', i: Clock3, c: 'c-amber', to: isStudent ? 'mine' : 'review' },
          { l: '已通过', n: stats?.approved ?? '—', i: CheckCircle2, c: 'c-teal', to: isStudent ? 'mine' : 'review' },
        ].map(s => (
          <button className="mini-stat" key={s.l} onClick={() => go(s.to)}>
            <span className={`ms-ic ${s.c}`}><s.i size={16} /></span>
            <span className="ms-n">{s.n}</span>
            <span className="ms-l">{s.l}</span>
          </button>
        ))}
      </div>

      <div className="profile-grid">
        <section className="card">
          <div className="card-head"><h3><UserRound size={16} /> 基本资料</h3></div>
          <form onSubmit={save}>
            <div className="form-grid">
              <div className="field"><label>姓名</label>
                <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="请输入真实姓名" maxLength={20} /></div>
              <div className="field"><label>{isStudent ? '学号' : '工号'}</label>
                <input value={user.studentId || ''} disabled /></div>
              {isStudent && <div className="field"><label>班级</label>
                <input value={form.className} onChange={e => setForm({ ...form, className: e.target.value })} placeholder="如 初二(3)班" maxLength={30} /></div>}
              <div className="field"><label>联系电话</label>
                <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="用于审批联系" inputMode="tel" maxLength={20} /></div>
            </div>
            <p className="hint" style={{ marginTop: 12 }}>学科、职称等信息由管理员在后台维护；修改后同步到班级名册。</p>
            <button className="btn" type="submit" disabled={busy} style={{ marginTop: 16 }}>
              {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />} 保存资料
            </button>
          </form>
        </section>

        <div>
          <section className="card">
            <div className="card-head"><h3>账号信息</h3></div>
            <div className="detail-row"><span className="k"><Hash size={13} /> 账号</span><span className="v">{user.studentId || '—'}</span></div>
            <div className="detail-row"><span className="k"><School size={13} /> {isStudent ? '班级' : '学科'}</span><span className="v">{user.className || '—'}</span></div>
            <div className="detail-row"><span className="k"><Phone size={13} /> 电话</span><span className="v">{user.phone || '未填写'}</span></div>
            <div className="detail-row"><span className="k"><CalendarDays size={13} /> 加入时间</span><span className="v">{user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '—'}</span></div>
          </section>

          <section className="card" style={{ padding: 0 }}>
            {actions.map(a => (
              <button className="link-row" key={a.k} onClick={() => go(a.to)}>
                <span className="lr-ic"><a.i size={17} /></span>
                <span className="lr-tx"><b>{a.l}</b><span>{a.d}</span></span>
                <ChevronRight size={16} className="lr-arrow" />
              </button>
            ))}
            <button className="link-row danger" onClick={onLogout}>
              <span className="lr-ic"><LogOut size={17} /></span>
              <span className="lr-tx"><b>退出登录</b><span>下次使用需重新输入账号密码</span></span>
              <ChevronRight size={16} className="lr-arrow" />
            </button>
          </section>

          <InstallCard notify={notify} />
        </div>
      </div>
    </div>
  )
}
