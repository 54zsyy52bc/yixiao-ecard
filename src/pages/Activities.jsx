import React, { useEffect, useState } from 'react'
import {
  CalendarDays, MapPin, Users, Clock, Plus, ArrowLeft, Laptop, Pencil, X, Loader2, Save, ShieldCheck,
  FileText, Trash2, ExternalLink, Info, PauseCircle, PlayCircle,
} from 'lucide-react'
import { api } from '../api.js'
import { DEVICE_TYPES, specialDeptOf, isSpecialType, deptOfType, needsConsent } from '../lib/devices.js'

// 每个活动卡片一个 Metro 识别色，相邻不重复
const CARD_COLORS = ['c-blue', 'c-teal', 'c-indigo', 'c-amber', 'c-cyan', 'c-magenta']
// 后端给的标签色（tag-ok / tag-warn …）映射到徽标色
const BADGE = { 'tag-ok': 'ok', 'tag-warn': 'warn', 'tag-bad': 'bad', 'tag-grey': 'grey' }

export function Activities({ user, notify, applyPage }) {
  const [acts, setActs] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  // 活动管理下放到教师端：教师与管理员均可新建 / 编辑 / 暂停 / 删除
  const canEdit = user.role === 'admin' || user.role === 'teacher'
  const load = () => api.activities().then(setActs).catch(e => notify(e.message, true))
  useEffect(() => { load().finally(() => setLoading(false)) }, [])
  const togglePause = async (a) => {
    const next = a.status === 'paused' ? 'open' : 'paused'
    try {
      await api.updateRow('activities', a.id, { status: next })
      notify(next === 'paused' ? `已暂停「${a.title}」的报名` : `已恢复「${a.title}」的报名`)
      load()
    } catch (e) { notify(e.message, true) }
  }
  const removeAct = async (a) => {
    if (!window.confirm(`确定删除活动「${a.title}」吗？\n\n已提交的申请与凭证会保留（审批记录里仍可查看），但这个活动会从报名列表消失。`)) return
    try { await api.deleteRow('activities', a.id); notify('活动已删除'); load() }
    catch (e) { notify(e.message, true) }
  }
  if (loading) return <div className="center"><span className="spin" /> 加载中…</div>
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{user.role === 'student' ? '活动报名' : '活动管理'}</h1>
          <p>{user.role === 'student'
            ? '浏览开放活动，查看可携带设备要求与报名截止时间。'
            : '新建活动、暂停报名或删除活动，并掌握设备登记与同意书要求。'}</p>
        </div>
        {user.role === 'student'
          ? <button className="btn" onClick={applyPage}><Plus size={16} /> 自助申报</button>
          : canEdit && <button className="btn" onClick={() => setEditing({ isNew: true })}><Plus size={16} /> 新建活动</button>}
      </div>
      {acts.length === 0 ? <div className="card empty">暂无活动</div> : (
        <div className="grid">
          {acts.map((a, i) => <div className={`act-card ${CARD_COLORS[i % CARD_COLORS.length]}`} key={a.id}>
            <div className="act-cover">{(a.title || '活').slice(0, 1)}</div>
            <div className="act-body">
              <div className="act-head">
                <h3>{a.title}</h3>
                <div className="act-ops">
                  {a.consentRequired && <span className="badge warn" title="报名需家长知情同意书"><ShieldCheck size={11} /> 同意书</span>}
                  <span className={`badge ${BADGE[a.tagClass] || (a.paused ? 'warn' : a.viewStatus === 'open' ? 'ok' : 'grey')}`}>{a.statusText}</span>
                  {canEdit && <>
                    <button className="icon-btn" title="编辑活动" onClick={() => setEditing(a)}><Pencil size={13} /></button>
                    <button
                      className="icon-btn"
                      title={a.status === 'paused' ? '恢复报名' : '暂停报名'}
                      onClick={() => togglePause(a)}
                    >{a.status === 'paused' ? <PlayCircle size={13} /> : <PauseCircle size={13} />}</button>
                    <button className="icon-btn danger" title="删除活动" onClick={() => removeAct(a)}><Trash2 size={13} /></button>
                  </>}
                </div>
              </div>
              <div className="act-meta">
                <span><CalendarDays size={13} /> {a.dateText}</span>
                <span><MapPin size={13} /> {a.location || '待定'}</span>
                <span><Users size={13} /> {a.quotaText}</span>
                <span><Laptop size={13} /> {a.deviceText}</span>
              </div>
              {a.summary && <p style={{ color: 'var(--ink-soft)', fontSize: 13, marginBottom: 12 }}>{a.summary}</p>}
              <div className="act-foot">
                <span style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 5 }}><Clock size={13} /> {a.countdownText}</span>
                {user.role === 'student' && <button className="btn btn-sm" disabled={!a.enabled} onClick={() => applyPage(a.id)}>立即报名</button>}
              </div>
            </div>
          </div>)}
        </div>
      )}
      {editing && canEdit && (
        <ActivityEditor
          initial={editing.isNew ? null : editing}
          user={user}
          onClose={() => setEditing(null)}
          notify={notify}
          onSaved={() => { setEditing(null); load() }}
        />
      )}
    </>
  )
}

const pad2 = (n) => String(n).padStart(2, '0')
const toLocalInput = (ms) => {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
const fromLocalInput = (s) => (s ? new Date(s).getTime() : 0)

function ActivityEditor({ initial, user, onClose, notify, onSaved }) {
  const [f, setF] = useState({
    title: initial?.title || '',
    subject: initial?.subject || '',
    // 教师新建活动时默认把自己填成负责人
    teacher: initial?.teacher || (user?.role === 'teacher' ? (user.name || '') : ''),
    teacherTitle: initial?.teacherTitle || '',
    location: initial?.location || '',
    startAt: toLocalInput(initial?.startAt),
    endAt: toLocalInput(initial?.endAt),
    deadlineAt: toLocalInput(initial?.deadlineAt),
    quota: initial?.quota ?? 0,
    deviceTypes: (initial?.deviceTypes || []).join('、'),
    consentRequired: initial?.consentRequired === 1,
    summary: initial?.summary || '',
    notice: initial?.notice || '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const toggleType = (t) => {
    const list = f.deviceTypes.split(/[、,，/\s]+/).filter(Boolean)
    const next = list.includes(t) ? list.filter(x => x !== t) : [...list, t]
    set('deviceTypes', next.join('、'))
  }
  const picked = f.deviceTypes.split(/[、,，/\s]+/).filter(Boolean)

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const row = {
        title: f.title.trim(), subject: f.subject, teacher: f.teacher, teacherTitle: f.teacherTitle,
        location: f.location, startAt: fromLocalInput(f.startAt), endAt: fromLocalInput(f.endAt),
        deadlineAt: fromLocalInput(f.deadlineAt), quota: Number(f.quota) || 0,
        deviceTypes: f.deviceTypes, consentRequired: f.consentRequired ? 1 : 0,
        summary: f.summary, notice: f.notice,
      }
      if (initial) await api.updateRow('activities', initial.id, row)
      else await api.createRow('activities', { ...row, joined: 0, status: 'open' })
      notify(initial ? '活动已更新' : '活动已创建')
      onSaved()
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }

  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form className="modal wide" onSubmit={save}>
        <div className="modal-head"><h3>{initial ? '编辑活动' : '新建活动'}</h3><button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button></div>
        <div className="form-grid">
          <div className="field full"><label>活动名称 *</label><input required value={f.title} onChange={e => set('title', e.target.value)} placeholder="如 秋季校园摄影采风" /></div>
          <div className="field"><label>学科</label><input value={f.subject} onChange={e => set('subject', e.target.value)} /></div>
          <div className="field"><label>负责教师</label><input value={f.teacher} onChange={e => set('teacher', e.target.value)} /></div>
          <div className="field"><label>教师职称</label><input value={f.teacherTitle} onChange={e => set('teacherTitle', e.target.value)} /></div>
          <div className="field"><label>活动地点</label><input value={f.location} onChange={e => set('location', e.target.value)} /></div>
          <div className="field"><label>开始时间</label><input type="datetime-local" value={f.startAt} onChange={e => set('startAt', e.target.value)} /></div>
          <div className="field"><label>结束时间</label><input type="datetime-local" value={f.endAt} onChange={e => set('endAt', e.target.value)} /></div>
          <div className="field"><label>报名截止</label><input type="datetime-local" value={f.deadlineAt} onChange={e => set('deadlineAt', e.target.value)} /></div>
          <div className="field"><label>名额（0 为不限）</label><input type="number" min="0" value={f.quota} onChange={e => set('quota', e.target.value)} /></div>
          <div className="field full">
            <label>可携带设备类型</label>
            <div className="chip-row">
              {DEVICE_TYPES.map(t => (
                <button type="button" key={t} className={`chip ${picked.includes(t) ? 'on' : ''}`} onClick={() => toggleType(t)}>{t}</button>
              ))}
            </div>
            <input style={{ marginTop: 8 }} value={f.deviceTypes} onChange={e => set('deviceTypes', e.target.value)} placeholder="也可手动填写，用顿号或逗号分隔" />
            <span className="hint">相机、摄像机、无人机等属于特种设备，报名时须填写摄影部凭证号。</span>
          </div>
          <div className="field full">
            <label className="consent-toggle">
              <input type="checkbox" checked={f.consentRequired} onChange={e => set('consentRequired', e.target.checked)} />
              <span><b>要求家长签署知情同意书</b><i>开启后，报名本活动的所有学生必须提交同意书才能通过审批。</i></span>
            </label>
          </div>
          <div className="field full"><label>活动简介</label><textarea value={f.summary} onChange={e => set('summary', e.target.value)} /></div>
          <div className="field full"><label>注意事项</label><textarea value={f.notice} onChange={e => set('notice', e.target.value)} /></div>
        </div>
        <div className="modal-actions">
          <button className="btn" type="submit" disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />} 保存</button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>取消</button>
        </div>
      </form>
    </div>
  )
}

export function ApplyForm({ user, notify, back, activityId }) {
  const [acts, setActs] = useState([])
  const [form, setForm] = useState({
    type: 'activity', activityId: activityId || '', name: user.name, className: user.className,
    phone: user.phone, reason: '',
    devices: [{ type: '', brand: '', model: '', sn: '', proof: '' }],
    consent: { required: false, agreed: false, parentName: '', parentPhone: '' },
  })
  const [busy, setBusy] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftId, setDraftId] = useState('')
  const [consentUrl, setConsentUrl] = useState('')
  useEffect(() => { api.activities().then(a => setActs(a.filter(x => x.viewStatus === 'open'))) }, [])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const setDevice = (i, k, v) => setForm(f => ({ ...f, devices: f.devices.map((d, j) => j === i ? { ...d, [k]: v } : d) }))

  const act = acts.find(a => a.id === form.activityId)
  const specialDept = specialDeptOf(form.devices)
  const consentRequired = !!act?.consentRequired || needsConsent(form.devices) || !!specialDept
  const specialCount = form.devices.filter(d => isSpecialType(d.type)).length

  // 表单 → 请求体（草稿、提交、更新共用）
  const buildPayload = () => ({
    type: form.type,
    activityId: form.type === 'activity' ? form.activityId : '',
    name: form.name,
    className: form.className,
    phone: form.phone,
    devices: form.devices.filter(d => d.type || d.brand || d.model || d.sn || d.proof),
    reason: form.reason,
    consent: { ...form.consent, required: consentRequired },
  })

  // 填写过程中先存草稿，再打开同意书（草稿也能直接打印 / 下载）
  const makeConsent = async () => {
    if (form.type === 'activity' && !form.activityId) return notify('先选择关联活动，再生成同意书', true)
    if (!form.name.trim() || !form.className.trim()) return notify('请先填写姓名与班级', true)
    setSavingDraft(true)
    try {
      let id = draftId
      const payload = buildPayload()
      if (id) await api.saveDraft(id, payload)
      else {
        const d = await api.applyDraft(payload)
        id = d.id
        setDraftId(id)
      }
      const url = `/consent/${id}`
      setConsentUrl(url)
      const win = window.open(url, '_blank', 'noopener')
      notify(win ? '同意书已生成，可直接打印、下载或分享' : '同意书已生成，点「打开同意书」查看')
    } catch (e) { notify(e.message, true) }
    finally { setSavingDraft(false) }
  }

  const discardDraft = async () => {
    if (draftId) {
      if (!window.confirm('放弃这次填写？已生成的草稿与同意书会一并删除。')) return
      try { await api.deleteApplication(draftId) } catch (e) { /* 删除失败也让用户返回 */ }
    }
    back()
  }

  const submit = async (e) => {
    e.preventDefault()
    if (form.type === 'activity' && !form.activityId) return notify('请选择关联活动', true)
    const bad = form.devices.find(d => isSpecialType(d.type) && !String(d.proof || '').trim())
    if (bad) return notify(`「${bad.type}」属于特种设备，需填写摄影部出具的器材凭证号`, true)
    if (consentRequired && form.consent.agreed && (!form.consent.parentName.trim() || !form.consent.parentPhone.trim())) {
      return notify('请填写家长姓名与联系电话', true)
    }
    setBusy(true)
    try {
      const payload = buildPayload()
      const created = draftId ? await api.submitDraft(draftId, payload) : await api.apply(payload)
      if (consentRequired && !form.consent.agreed) notify('已提交。请在「我的申请」中生成家长知情同意书，签字后交班主任确认')
      else notify('申报提交成功，请等待审批')
      back()
      return created
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }

  return (
    <>
      <div className="page-head"><div><h1>设备入校申报</h1><p>填写携带设备信息。手机、相机等设备需家长签署知情同意书，相机类还需摄影部凭证。</p></div>
        <button className="btn btn-ghost btn-sm" onClick={back}><ArrowLeft size={14} /> 返回</button></div>
      <form className="card" onSubmit={submit}>
        <div className="form-grid">
          <div className="field"><label>申报类型</label><select value={form.type} onChange={e => set('type', e.target.value)}><option value="activity">活动申请</option><option value="self">自助申请</option></select></div>
          {form.type === 'activity' && <div className="field"><label>关联活动</label><select required value={form.activityId} onChange={e => set('activityId', e.target.value)}><option value="">请选择活动</option>{acts.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select></div>}
          <div className="field"><label>姓名</label><input required value={form.name} onChange={e => set('name', e.target.value)} /></div>
          <div className="field"><label>班级</label><input required value={form.className} onChange={e => set('className', e.target.value)} /></div>
          <div className="field full"><label>联系电话</label><input value={form.phone} onChange={e => set('phone', e.target.value)} inputMode="tel" /></div>

          <div className="field full">
            <label>携带设备（最多 5 件）</label>
            {form.devices.map((d, i) => {
              const dept = deptOfType(d.type)
              return (
                <div className="dev-row" key={i}>
                  <div className="dev-main">
                    <select value={d.type} onChange={e => setDevice(i, 'type', e.target.value)}>
                      <option value="">设备类型</option>
                      {DEVICE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input placeholder="品牌" value={d.brand} onChange={e => setDevice(i, 'brand', e.target.value)} />
                    <input placeholder="型号" value={d.model} onChange={e => setDevice(i, 'model', e.target.value)} />
                    <input placeholder="序列号 / IMEI" value={d.sn} onChange={e => setDevice(i, 'sn', e.target.value)} />
                    <button type="button" className="icon-btn danger" onClick={() => setForm(f => ({ ...f, devices: f.devices.filter((_, j) => j !== i) }))}>×</button>
                  </div>
                  {dept && (
                    <div className="dev-proof">
                      <span className="badge warn">特种设备</span>
                      <input value={d.proof || ''} onChange={e => setDevice(i, 'proof', e.target.value)} placeholder={`${dept}凭证号（必填）`} />
                      <span className="hint">需先经{dept}审核借用，凭证号将随申请一并审批与核验</span>
                    </div>
                  )}
                </div>
              )
            })}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(f => ({ ...f, devices: [...f.devices, { type: '', brand: '', model: '', sn: '', proof: '' }] }))}><Plus size={14} /> 添加设备</button>
            {specialCount > 0 && <p className="hint" style={{ marginTop: 8 }}>本申请含 {specialCount} 件特种设备，需逐件填写摄影部凭证号。</p>}
          </div>

          <div className="field full"><label>申报理由</label><textarea value={form.reason} onChange={e => set('reason', e.target.value)} placeholder="简要说明携带设备的原因…" /></div>

          {consentRequired && <div className="field full consent-box">
            <div className="consent-head">
              <b>需家长知情同意</b>
              <span className="badge warn">{act?.consentRequired ? '本次活动要求签署' : '设备类型要求签署'}</span>
            </div>
            <label className="consent-check">
              <input type="checkbox" checked={form.consent.agreed} onChange={e => set('consent', { ...form.consent, required: true, agreed: e.target.checked })} />
              家长已阅读并同意携带上述设备入校，遵守学校电子设备管理规定
            </label>
            <div className="form-grid" style={{ gap: 12 }}>
              <input placeholder="家长姓名" value={form.consent.parentName} onChange={e => set('consent', { ...form.consent, parentName: e.target.value })} />
              <input placeholder="家长电话" value={form.consent.parentPhone} onChange={e => set('consent', { ...form.consent, parentPhone: e.target.value })} inputMode="tel" />
            </div>
            <p className="hint" style={{ marginTop: 10 }}>
              也可先提交申请，再在「我的申请」里生成《家长知情同意书》打印签字；未签署的申请无法通过审批。
            </p>
          </div>}
        </div>
        {consentUrl && (
          <div className="consent-ready">
            <div className="cr-head"><FileText size={16} /><b>家长知情同意书已生成</b></div>
            <p>已按当前填写的内容生成，可直接打印、下载或把链接发给家长签字。继续修改后点「更新同意书」即可同步。</p>
            <div className="cr-actions">
              <a className="btn btn-sm" href={consentUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 打开同意书</a>
              <button className="btn btn-ghost btn-sm" type="button" onClick={makeConsent} disabled={savingDraft}>{savingDraft ? '同步中…' : '更新同意书'}</button>
              <button className="btn btn-ghost btn-sm" type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(`${location.origin}${consentUrl}`); notify('同意书链接已复制') }
                catch { notify('复制失败，请手动复制地址栏链接', true) }
              }}><FileText size={14} /> 复制链接</button>
            </div>
          </div>
        )}
        <div className="form-hint-line"><Info size={13} /> {draftId
          ? '当前已存为草稿：草稿不进入审批，提交后才会分配给老师审核。'
          : '还没提交也可以先生成同意书：点「生成家长知情同意书」会先暂存草稿，同意书内容与提交后完全一致。'}</div>
        <div style={{ marginTop: 14, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button className="btn" type="submit" disabled={busy}>{busy ? '提交中…' : (draftId ? '提交申请（草稿转正式）' : '提交申报')}</button>
          <button className="btn btn-ghost" type="button" onClick={makeConsent} disabled={savingDraft}>
            {savingDraft ? <Loader2 size={14} className="spin" /> : <FileText size={14} />} 生成家长知情同意书
          </button>
          <button className="btn btn-ghost" type="button" onClick={draftId ? discardDraft : back}>取消</button>
        </div>
      </form>
    </>
  )
}
