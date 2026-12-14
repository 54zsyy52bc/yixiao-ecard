import React, { useEffect, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard, CalendarDays, ClipboardList, QrCode, Users, GraduationCap,
  BookOpen, School, LogOut, Loader2, UserRound, Info, Nfc, MoreHorizontal,
  ShieldCheck, Lock,
} from 'lucide-react'
import { api, setSession, getUser, getToken } from './api.js'
import { hasPerm, isSuperAdmin, PERM_LABEL, splitPerms } from './lib/perms.js'
import logoWhite from './assets/logo-white.png?inline'
import ektMark from './assets/ekt.png?inline'
import ektWhite from './assets/ekt-white.png?inline'
import './styles.css'
import { Dashboard } from './pages/Dashboard.jsx'
import { Activities, ApplyForm } from './pages/Activities.jsx'
import { MyApplications, ApplicationReview } from './pages/Applications.jsx'
const Verify = lazy(() => import('./pages/Verify.jsx').then(m => ({ default: m.Verify })))
const NfcPage = lazy(() => import('./pages/Nfc.jsx').then(m => ({ default: m.NfcPage })))
import { Accounts } from './pages/Accounts.jsx'
import { Admins } from './pages/Admins.jsx'
import { AdminTables } from './pages/AdminTables.jsx'
import { PasswordPage } from './pages/Password.jsx'
import { Profile } from './pages/Profile.jsx'
import { About } from './pages/About.jsx'
import { PublicVerify } from './pages/PublicVerify.jsx'
import { ConsentForm } from './pages/ConsentForm.jsx'
import { registerSW } from './lib/pwa.js'

registerSW()

const ROLE_LABEL = { student: '学生', teacher: '教师', admin: '管理员' }

function Login({ onLogin }) {
  const [role, setRole] = useState('student')
  const [sid, setSid] = useState('')
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const data = await api.login({ studentId: sid.trim(), password: pw, role, code })
      setSession(data.token, data.user)
      onLogin(data.user)
    } catch (e2) { setErr(e2.message) }
    finally { setBusy(false) }
  }
  return (
    <div className="login">
      <section className="login-hero">
        <img className="login-logo" src={logoWhite} alt="易校 e 卡通" />
        <div className="eyebrow">STUDENT DEVICE ACCESS</div>
        <h1>易校 e 卡通</h1>
        <p className="login-sub">学生电子设备入校管理</p>
        <p>活动报名、设备登记、家长知情、审批出证与门岗扫码核验，一套系统管到底。</p>
        <div className="login-tags">
          <span>活动报名</span><span>设备登记</span><span>家长知情</span><span>电子凭证</span><span>扫码核验</span>
        </div>
      </section>
      <section className="login-panel">
        <h2 className="login-h2">登录</h2>
        <p className="login-tip">使用学号或工号登录，并选择对应身份。</p>
        <div className="role-tabs">
          {['student', 'teacher', 'admin'].map(r => (
            <button type="button" key={r} className={role === r ? 'on' : ''} onClick={() => { setRole(r); setErr('') }}>
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
        {err && <div className="err-msg">{err}</div>}
        <form onSubmit={submit}>
          <div className="field">
            <label>学号 / 工号</label>
            <input required value={sid} onChange={e => setSid(e.target.value)} placeholder="请输入学号或工号" autoFocus />
          </div>
          <div className="field">
            <label>密码</label>
            <input
              required
              type="password"
              value={pw}
              onChange={e => setPw(e.target.value)}
              placeholder={role === 'student' ? '初始密码为学号' : role === 'admin' ? '初始密码为工号' : '请输入密码'}
            />
            {role === 'student' && (
              <span className="field-hint">学生初始密码就是本人学号，登录后可在「个人中心 → 修改密码」更换。</span>
            )}
            {role === 'admin' && (
              <span className="field-hint">管理员初始密码为本人工号；忘记密码请联系超级管理员在「管理员团队」重置。</span>
            )}
          </div>
          {(role === 'teacher' || role === 'admin') && (
            <div className="field">
              <label>教师 / 管理员口令（已在白名单可留空）</label>
              <input value={code} onChange={e => setCode(e.target.value)} placeholder="选填" />
            </div>
          )}
          <button className="btn btn-block" type="submit" disabled={busy}>
            {busy ? <Loader2 size={17} className="spin" /> : null} 登录
          </button>
        </form>
        <p className="login-foot">
          学生账号由班主任或管理员录入名册后即可登录，<b>初始密码为学号</b>。<br />
          教师与管理员需在白名单内，或使用下发的口令。
        </p>
      </section>
    </div>
  )
}

// 角色主导航（手机端底部只展示前 4 项，其余收进「更多」）
// perm 字段：该菜单需要的管理权限（无 perm = 所有登录用户可见）
const NAV = {
  student: [
    { k: 'dash', l: '概览', i: LayoutDashboard },
    { k: 'activities', l: '活动报名', i: CalendarDays },
    { k: 'mine', l: '我的申请', i: ClipboardList },
    { k: 'verify', l: '扫码核验', i: QrCode },
  ],
  teacher: [
    { k: 'dash', l: '概览', i: LayoutDashboard },
    { k: 'review', l: '申请审批', i: ClipboardList, perm: 'review' },
    { k: 'activities', l: '活动管理', i: CalendarDays, perm: 'activities' },
    { k: 'verify', l: '扫码核验', i: QrCode },
    { k: 'nfc', l: 'NFC 写卡', i: Nfc, perm: 'nfc' },
  ],
  admin: [
    { k: 'dash', l: '概览', i: LayoutDashboard },
    { k: 'review', l: '申请审批', i: ClipboardList, perm: 'review' },
    { k: 'accounts', l: '账号管理', i: Users, perm: 'accounts' },
    { k: 'students', l: '学生名册', i: GraduationCap, perm: 'roster' },
    { k: 'staff', l: '教职工', i: School, perm: 'roster' },
    { k: 'classes', l: '班级管理', i: School, perm: 'roster' },
    { k: 'courses', l: '课程管理', i: BookOpen, perm: 'roster' },
    { k: 'activities', l: '活动管理', i: CalendarDays, perm: 'activities' },
    { k: 'verify', l: '扫码核验', i: QrCode },
    { k: 'nfc', l: 'NFC 写卡', i: Nfc, perm: 'nfc' },
    { k: 'admins', l: '管理员团队', i: ShieldCheck, perm: 'admins' },
  ],
}
const UTIL = [
  { k: 'profile', l: '个人中心', i: UserRound },
  { k: 'about', l: '关于', i: Info },
]

function Shell({ user, onLogout, onUserUpdate, initialTab }) {
  // 菜单按权限过滤：管理员只看到自己拥有的模块（权限调整后刷新即生效）
  const roleItems = (NAV[user.role] || NAV.student).filter(it => !it.perm || hasPerm(user, it.perm))
  const perms = splitPerms(user.perms)
  const items = [...roleItems, ...UTIL]
  const startTab = initialTab && items.some(i => i.k === initialTab) ? initialTab : 'dash'
  const [tab, setTab] = useState(startTab)
  const [toast, setToast] = useState(null)
  const [applyAct, setApplyAct] = useState('')
  const [sheet, setSheet] = useState(false)
  const notify = (msg, err = false) => { setToast({ msg, err }); setTimeout(() => setToast(null), 3000) }
  const current = items.find(i => i.k === tab) || roleItems[0]
  const go = (k) => { setTab(k); setSheet(false) }
  const doApply = (actId = '') => { setApplyAct(typeof actId === 'string' ? actId : ''); setTab('apply') }

  const page = () => {
    switch (tab) {
      case 'dash': return <Dashboard user={user} go={go} notify={notify} />
      case 'activities': return <Activities user={user} notify={notify} applyPage={doApply} />
      case 'apply': return <ApplyForm user={user} notify={notify} back={() => go('activities')} activityId={applyAct} />
      case 'mine': return <MyApplications notify={notify} applyPage={() => go('activities')} />
      case 'review': return <ApplicationReview notify={notify} user={user} />
      case 'verify': return <Suspense fallback={<div className="center"><Loader2 className="spin" size={24} /></div>}><Verify notify={notify} /></Suspense>
      case 'accounts': return <Accounts notify={notify} user={user} go={go} />
      case 'admins': return <Admins user={user} notify={notify} />
      case 'students': return <AdminTables table="students" title="学生名册" notify={notify} searchCols={['studentId', 'name', 'className']} />
      case 'staff': return <AdminTables table="staff" title="教职工管理" notify={notify} searchCols={['teacherId', 'name', 'subject']} />
      case 'classes': return <AdminTables table="classes" title="班级管理" notify={notify} searchCols={['name', 'grade']} />
      case 'courses': return <AdminTables table="courses" title="课程管理" notify={notify} searchCols={['name', 'subject', 'teacherName']} />
      case 'password': return <PasswordPage notify={notify} />
      case 'nfc': return <Suspense fallback={<div className="center"><Loader2 className="spin" size={24} /></div>}><NfcPage notify={notify} /></Suspense>
      case 'profile': return <Profile user={user} notify={notify} go={go} onLogout={onLogout} onUserUpdate={onUserUpdate} />
      case 'about': return <About notify={notify} />
      default: return <Dashboard user={user} go={go} notify={notify} />
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="tb-left">
          <img className="tb-logo tb-logo-on-accent" src={ektWhite} alt="易校 e 卡通" />
          <img className="tb-logo tb-logo-on-surface" src={ektMark} alt="易校 e 卡通" />
          <span className="tb-page">{current?.l || '概览'}</span>
        </div>
        <button className="tb-right" onClick={() => go('profile')} title="个人中心">
          {user.name} · {ROLE_LABEL[user.role]}
        </button>
      </header>

      <nav className="nav">
        <div className="nav-brand">
          <img src={ektMark} alt="" />
          <span className="nm">易校 e 卡通</span>
        </div>
        {roleItems.map((it, idx) => (
          <button
            key={it.k}
            className={`tab ${idx >= 4 ? 'tab-secondary' : ''} ${tab === it.k || (tab === 'apply' && it.k === 'activities') ? 'active' : ''}`}
            onClick={() => go(it.k)}
            title={it.l}
          >
            <span className="ic"><it.i size={18} /></span>
            <span className="lbl">{it.l}</span>
          </button>
        ))}
        <div className="nav-sep tab-secondary" />
        {UTIL.map(it => (
          <button key={it.k} className={`tab tab-secondary ${tab === it.k ? 'active' : ''}`} onClick={() => go(it.k)} title={it.l}>
            <span className="ic"><it.i size={18} /></span>
            <span className="lbl">{it.l}</span>
          </button>
        ))}
        <button className="tab tab-more" onClick={() => setSheet(true)}>
          <span className="ic"><MoreHorizontal size={18} /></span>
          <span className="lbl">更多</span>
        </button>
        <button className="tab logout desktop-only" onClick={onLogout}>
          <span className="ic"><LogOut size={18} /></span>
          <span className="lbl">退出</span>
        </button>
      </nav>

      <main className="content">{page()}</main>
      {toast && <div className={`toast ${toast.err ? 'err' : ''}`}>{toast.msg}</div>}

      {sheet && (
        <div className="sheet-back" onClick={e => { if (e.target === e.currentTarget) setSheet(false) }}>
          <div className="sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <b>全部功能</b>
              <span>{user.name} · {ROLE_LABEL[user.role]}</span>
            </div>
            <div className="sheet-grid">
              {items.map(it => (
                <button key={it.k} className={`sheet-item ${tab === it.k ? 'on' : ''}`} onClick={() => go(it.k)}>
                  <span className="si-ic"><it.i size={20} /></span>
                  <span>{it.l}</span>
                </button>
              ))}
            </div>
            <button className="btn btn-ghost btn-block" onClick={() => { setSheet(false); onLogout() }}>
              <LogOut size={16} /> 退出登录
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function App() {
  const [user, setUser] = useState(getUser())
  const [checking, setChecking] = useState(!!getUser())

  // 深链接：/verify/<凭证号> 或 ?cert=xxx —— 扫码 / NFC 贴卡后直接看核验结果
  const publicCert = (() => {
    if (typeof location === 'undefined') return ''
    const m = location.pathname.match(/^\/verify\/([A-Za-z0-9]{4,})\/?$/)
    if (m) return m[1].toUpperCase()
    const q = new URLSearchParams(location.search).get('cert')
    return q ? q.trim().toUpperCase() : ''
  })()

  useEffect(() => {
    if (!getUser()) { setChecking(false); return }
    api.me().then(d => {
      if (d?.user) { setSession(getToken(), d.user); setUser(d.user) }
      else { setSession(null, null); setUser(null) }
    }).catch(() => { setUser(null) }).finally(() => setChecking(false))
  }, [])

  // 家长知情同意书：/consent/<申请 id>，家长无需登录即可打开打印
  const consentId = (() => {
    const m = location.pathname.match(/^\/consent\/([A-Za-z0-9_-]{4,})\/?$/)
    return m ? m[1] : ''
  })()
  if (consentId) return <ConsentForm id={consentId} />
  if (publicCert) return <PublicVerify certNo={publicCert} />
  if (checking) return <div className="center" style={{ minHeight: '100vh' }}><Loader2 className="spin" size={26} /></div>
  if (!user) return <Login onLogin={setUser} />
  const toTab = new URLSearchParams(location.search).get('to') || ''
  return <Shell user={user} initialTab={toTab} onLogout={() => { setSession(null, null); setUser(null) }} onUserUpdate={setUser} />
}

createRoot(document.getElementById('root')).render(<App />)
