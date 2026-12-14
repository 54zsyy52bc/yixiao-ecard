import React, { useEffect, useState } from 'react'
import {
  ShieldCheck, UserPlus, Crown, Power, Trash2, Pencil, Check, X, Loader2,
  KeyRound, Info, ShieldOff, UserCog, ToggleLeft, ToggleRight,
} from 'lucide-react'
import { api } from '../api.js'
import { PERM_DEFS, hasPerm, splitPerms, isSuperAdmin, PERM_LABEL } from '../lib/perms.js'

const ROLE_TONE = { review: 'info', activities: 'warn', nfc: 'teal', accounts: 'bad', roster: 'indigo', admins: 'slate' }

/** 权限勾选器：点一下切换「可用 / 不可用」，未勾选即没有该权限 */
function PermPicker({ value, onChange }) {
  const on = (k) => value.includes(k)
  return (
    <div className="perm-grid">
      {PERM_DEFS.map(p => (
        <button
          type="button"
          key={p.k}
          className={`perm-item ${on(p.k) ? 'on' : ''}`}
          onClick={() => onChange(on(p.k) ? value.filter(x => x !== p.k) : [...value, p.k])}
          aria-pressed={on(p.k)}
        >
          <span className={`perm-ic ${ROLE_TONE[p.k] || 'slate'}`}>{on(p.k) ? <Check size={15} /> : <X size={15} />}</span>
          <span className="perm-body">
            <b>{p.l}</b>
            <span>{p.d}</span>
          </span>
          <span className={`perm-switch ${on(p.k) ? 'on' : ''}`}>{on(p.k) ? '可用' : '关闭'}</span>
        </button>
      ))}
    </div>
  )
}

export function Admins({ user, notify }) {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)   // { mode:'new'|'edit', studentId, name, perms[], enabled }
  const [confirmDel, setConfirmDel] = useState(null)
  const superUser = isSuperAdmin(user)

  const load = () => {
    setLoading(true)
    api.admins().then(setList).catch(e => notify(e.message, true)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const openNew = () => setEditing({ mode: 'new', studentId: '', name: '', perms: ['review', 'activities', 'nfc'], enabled: 1 })
  const openEdit = (a) => setEditing({
    mode: 'edit', studentId: a.studentId, name: a.name,
    perms: splitPerms(a.perms), enabled: a.enabled, isSuper: a.isSuper,
  })

  const save = async (e) => {
    e.preventDefault()
    if (!editing) return
    const perms = editing.perms.filter(k => PERM_DEFS.some(p => p.k === k))
    if (!perms.length) return notify('请至少勾选一项权限；如需完全收回，请把该管理员停用', true)
    if (editing.mode === 'new' && !/^[A-Za-z0-9_-]{2,32}$/.test(editing.studentId.trim())) {
      return notify('请填写有效工号（2~32 位字母、数字或下划线）', true)
    }
    setBusy(true)
    try {
      if (editing.mode === 'new') {
        await api.createAdmin({
          studentId: editing.studentId.trim(),
          name: editing.name.trim(),
          perms,
          enabled: editing.enabled ? 1 : 0,
        })
        notify(`已新增管理员「${editing.name || editing.studentId}」，初始密码为该工号`)
      } else {
        await api.updateAdmin(editing.studentId, {
          perms,
          enabled: editing.enabled ? 1 : 0,
          name: editing.name.trim(),
        })
        notify('权限已更新，该管理员下次操作立即生效')
      }
      setEditing(null)
      load()
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }

  const toggleEnabled = async (a) => {
    try {
      await api.updateAdmin(a.studentId, { enabled: a.enabled ? 0 : 1 })
      notify(a.enabled ? `已停用「${a.name}」，其管理权限立即失效` : `已启用「${a.name}」`)
      load()
    } catch (e) { notify(e.message, true) }
  }

  const resetPwd = async (a) => {
    if (!window.confirm(`确定把「${a.name}」的密码重置为工号 ${a.studentId} 吗？重置后请提醒本人登录后立即修改。`)) return
    try {
      const r = await api.resetPassword(`adm_${a.studentId}`, '')
      notify(r.message || '密码已重置为工号')
      load()
    } catch (e) { notify(e.message, true) }
  }

  const doRemove = async () => {
    if (!confirmDel) return
    setBusy(true)
    try {
      await api.deleteAdmin(confirmDel.studentId)
      notify(`已移除管理员「${confirmDel.name}」，账号本身仍保留为教师`)
      setConfirmDel(null)
      load()
    } catch (e) { notify(e.message, true) }
    finally { setBusy(false) }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>管理员团队</h1>
          <p>可以创建多个管理员，并按需勾选可用权限；未勾选的权限在对方界面上直接隐藏，接口也会拒绝。</p>
        </div>
        <button className="btn" onClick={openNew}><UserPlus size={16} /> 新增管理员</button>
      </div>

      <div className="pwd-note">
        <Info size={14} />
        <span>
          内置超管 <b>admin</b> 拥有全部权限、不可被降权或删除；
          普通管理员<b>初始密码就是本人工号</b>，忘记密码可由超管在此重置。
          权限以数据库为准，调整后<b>无需重新登录即可生效</b>。
        </span>
      </div>

      {loading ? <div className="center" style={{ padding: 40 }}><Loader2 className="spin" size={22} /></div>
        : list.length === 0 ? <div className="card"><div className="empty">还没有管理员</div></div>
          : (
            <div className="admin-grid">
              {list.map(a => {
                const perms = splitPerms(a.perms)
                const all = perms.includes('*')
                return (
                  <div className={`card admin-card ${a.enabled ? '' : 'off'}`} key={a.studentId}>
                    <div className="ac-head">
                      <span className={`ac-avatar ${a.isSuper ? 'super' : ''}`}>
                        {a.isSuper ? <Crown size={18} /> : <UserCog size={18} />}
                      </span>
                      <div className="ac-id">
                        <b>{a.name}</b>
                        <span>{a.studentId}{a.studentId === user.studentId ? ' · 我' : ''}</span>
                      </div>
                      <div className="ac-tags">
                        {a.isSuper && <span className="badge warn">内置超管</span>}
                        {!a.isSuper && (a.enabled ? <span className="badge ok">启用中</span> : <span className="badge grey">已停用</span>)}
                        {!a.hasAccount && <span className="badge grey">未建档</span>}
                      </div>
                    </div>

                    <div className="ac-perms">
                      {all
                        ? <span className="badge bad">全部权限</span>
                        : perms.length === 0
                          ? <span className="badge grey">无管理权限</span>
                          : perms.map(k => (
                            <span key={k} className={`badge ${ROLE_TONE[k] || 'grey'}`}>{PERM_LABEL[k] || k}</span>
                          ))}
                    </div>

                    <div className="ac-ops">
                      <button className="btn btn-sm btn-ghost" onClick={() => openEdit(a)} disabled={a.isSuper}
                        title={a.isSuper ? '内置超管权限不可修改' : '调整权限'}>
                        <Pencil size={14} /> 权限
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => resetPwd(a)} title="重置为工号">
                        <KeyRound size={14} /> 重置密码
                      </button>
                      {!a.isSuper && (
                        <>
                          <button className={`btn btn-sm ${a.enabled ? 'btn-ghost' : ''}`} onClick={() => toggleEnabled(a)}>
                            {a.enabled ? <><Power size={14} /> 停用</> : <><ShieldCheck size={14} /> 启用</>}
                          </button>
                          <button className="btn btn-sm btn-ghost" style={{ color: 'var(--bad)' }}
                            onClick={() => setConfirmDel(a)} disabled={a.studentId === user.studentId}>
                            <Trash2 size={14} /> 移除
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

      {editing && (
        <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) setEditing(null) }}>
          <form className="modal wide" onSubmit={save}>
            <div className="modal-head">
              <h3>{editing.mode === 'new' ? <><UserPlus size={18} /> 新增管理员</> : <><ShieldCheck size={18} /> 调整「{editing.name}」的权限</>}</h3>
              <button type="button" className="icon-btn" onClick={() => setEditing(null)}><X size={18} /></button>
            </div>

            <div className="form-grid" style={{ marginTop: 4 }}>
              <div className="field">
                <label>工号 / 账号 *</label>
                <input
                  value={editing.studentId}
                  onChange={e => setEditing({ ...editing, studentId: e.target.value })}
                  placeholder="如 T2026007"
                  disabled={editing.mode === 'edit'}
                  autoFocus={editing.mode === 'new'}
                  autoComplete="off"
                />
                <span className="field-hint">
                  {editing.mode === 'new' ? '可以填教师工号，也可以单独建一个管理账号；初始密码就是这个工号。' : '账号建立后不可修改工号。'}
                </span>
              </div>
              <div className="field">
                <label>显示姓名</label>
                <input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="如 张老师" />
              </div>
            </div>

            <div className="field" style={{ marginTop: 2 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>可用权限</span>
                <span className="hint" style={{ fontWeight: 400 }}>点亮为「可用」，灰色为「关闭」</span>
              </label>
              <PermPicker value={editing.perms} onChange={perms => setEditing({ ...editing, perms })} />
            </div>

            <div className="perm-foot">
              <button
                type="button"
                className={`btn btn-sm ${editing.enabled ? '' : 'btn-ghost'}`}
                onClick={() => setEditing({ ...editing, enabled: editing.enabled ? 0 : 1 })}
              >
                {editing.enabled ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                {editing.enabled ? '账号启用中' : '已停用（无法登录管理端）'}
              </button>
              <span className="hint">停用只收回管理能力，不会删除账号与历史记录。</span>
            </div>

            <div className="modal-actions">
              <button className="btn" type="submit" disabled={busy}>
                {busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />} 保存
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>取消</button>
            </div>
          </form>
        </div>
      )}

      {confirmDel && (
        <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) setConfirmDel(null) }}>
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-head">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--bad)' }}><ShieldOff size={20} /> 移除管理员</h3>
              <button className="icon-btn" onClick={() => setConfirmDel(null)}>×</button>
            </div>
            <p style={{ lineHeight: 1.9 }}>
              确定移除 <b>「{confirmDel.name}」（{confirmDel.studentId}）</b> 的管理员身份吗？
            </p>
            <p className="hint">该账号将退回教师身份，仍可在「账号管理」里看到；如只是临时收回权限，建议改用「停用」。</p>
            <div className="modal-actions">
              <button className="btn btn-danger" onClick={doRemove} disabled={busy}>{busy ? '处理中…' : '确认移除'}</button>
              <button className="btn btn-ghost" onClick={() => setConfirmDel(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
