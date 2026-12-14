import React, { useState } from 'react'
import { KeyRound, Eye, EyeOff, Loader2 } from 'lucide-react'
import { api, setSession, getToken } from '../api.js'

export function PasswordPage({ notify }) {
  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (newPw.length < 6) return notify('新密码至少 6 位', true)
    if (newPw !== confirm) return notify('两次输入的新密码不一致', true)
    setBusy(true)
    try {
      await api.changePassword(oldPw, newPw)
      notify('密码修改成功，请重新登录')
      setSession(null, null)
      setTimeout(() => location.reload(), 800)
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }
  return (
    <>
      <div className="page-head"><div><h1>修改密码</h1><p>修改后需要重新登录。密码以加盐哈希存储，安全性更高。</p></div></div>
      <div className="card" style={{ maxWidth: 520 }}>
        <form onSubmit={submit}>
          <div className="field"><label>当前密码</label><input required type={show ? 'text' : 'password'} value={oldPw} onChange={e => setOldPw(e.target.value)} placeholder="输入当前密码" /></div>
          <div className="field"><label>新密码（至少 6 位）</label><input required minLength={6} type={show ? 'text' : 'password'} value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="输入新密码" /></div>
          <div className="field"><label>确认新密码</label><input required minLength={6} type={show ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="再输入一次" /></div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)', margin: '4px 0 20px', cursor: 'pointer' }}>
            <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> 显示密码
          </label>
          <button className="btn" type="submit" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />} 确认修改</button>
        </form>
      </div>
    </>
  )
}
