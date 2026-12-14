import React, { useEffect, useMemo, useState } from 'react'
import {
  Plus, Edit2, Trash2, Search, X, Save, Loader2, Upload, FileSpreadsheet,
  CheckCircle2, AlertTriangle, Wand2,
} from 'lucide-react'
import { api } from '../api.js'
import { BATCH_SCHEMA, parseBatch, templateText } from '../lib/batch.js'

const FIELD_MAP = {
  students: [
    { k: 'studentId', l: '学号', req: true }, { k: 'name', l: '姓名', req: true },
    { k: 'gender', l: '性别' }, { k: 'className', l: '班级' }, { k: 'phone', l: '电话' },
  ],
  staff: [
    { k: 'teacherId', l: '工号', req: true }, { k: 'name', l: '姓名', req: true },
    { k: 'gender', l: '性别' }, { k: 'subject', l: '学科' }, { k: 'title', l: '职称' }, { k: 'phone', l: '电话' },
    { k: 'whitelist', l: '免口令登录（填 1 开启）' },
  ],
  classes: [
    { k: 'name', l: '班级名称', req: true }, { k: 'grade', l: '年级' },
    { k: 'headTeacher', l: '班主任' }, { k: 'remark', l: '备注' },
  ],
  courses: [
    { k: 'name', l: '课程名称', req: true }, { k: 'subject', l: '学科' },
    { k: 'teacherId', l: '教师工号' }, { k: 'teacherName', l: '教师姓名' },
    { k: 'grade', l: '年级' }, { k: 'semester', l: '学期' }, { k: 'credit', l: '学分' },
  ],
  activities: [
    { k: 'title', l: '活动名称', req: true }, { k: 'subject', l: '学科' },
    { k: 'teacher', l: '负责教师' }, { k: 'teacherTitle', l: '教师职称' }, { k: 'location', l: '地点' },
    { k: 'startAt', l: '开始时间（毫秒时间戳）' }, { k: 'endAt', l: '结束时间（毫秒时间戳）' },
    { k: 'deadlineAt', l: '报名截止（毫秒时间戳）' }, { k: 'quota', l: '名额（0 不限）' },
    { k: 'deviceTypes', l: '可携带设备（逗号分隔，如 手机、相机）' },
    { k: 'consentRequired', l: '需家长签署知情同意书', bool: true },
    { k: 'summary', l: '简介', full: true }, { k: 'notice', l: '注意事项', full: true },
  ],
}
const COLS = {
  students: [['studentId', '学号'], ['name', '姓名'], ['className', '班级'], ['phone', '电话']],
  staff: [['teacherId', '工号'], ['name', '姓名'], ['subject', '学科'], ['title', '职称']],
  classes: [['name', '班级'], ['grade', '年级'], ['headTeacher', '班主任']],
  courses: [['name', '课程'], ['subject', '学科'], ['teacherName', '教师'], ['semester', '学期']],
  activities: [['title', '活动'], ['subject', '学科'], ['location', '地点'], ['quota', '名额'], ['consentRequired', '同意书']],
}

export function AdminTables({ table, title, notify, searchCols }) {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [busy, setBusy] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const load = () => api.table(table, { keyword: q, pageSize: 100 }).then(r => { setData(r.rows); setTotal(r.total) }).catch(e => notify(e.message, true))
  useEffect(() => { load() }, [table, q])

  const fields = FIELD_MAP[table] || []
  const cols = COLS[table] || []
  const canBatch = !!BATCH_SCHEMA[table]
  const openNew = () => { setForm({}); setEditing({ isNew: true }) }
  const openEdit = (row) => { setForm({ ...row }); setEditing(row) }
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      const rec = { ...form }
      for (const f of fields) if (['quota', 'credit', 'whitelist', 'startAt', 'endAt', 'deadlineAt', 'consentRequired'].includes(f.k) && rec[f.k] !== undefined && rec[f.k] !== '') rec[f.k] = Number(rec[f.k])
      if (editing.isNew) await api.createRow(table, rec)
      else await api.updateRow(table, editing.id, rec)
      notify('保存成功'); setEditing(null); load()
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }
  const del = async (row) => {
    if (!window.confirm(`确定删除「${row.name || row.title || row.studentId || row.id}」吗？`)) return
    try { await api.deleteRow(table, row.id); notify('已删除'); load() }
    catch (e) { notify(e.message, true) }
  }

  return (
    <>
      <div className="page-head"><div><h1>{title}</h1><p>管理{title}数据，共 {total} 条记录。</p></div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canBatch && <button className="btn btn-ghost" onClick={() => setBatchOpen(true)}><Upload size={16} /> 批量导入</button>}
          <button className="btn" onClick={openNew}><Plus size={16} /> 新增</button>
        </div>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="toolbar" style={{ padding: '16px 18px 0' }}>
          <div style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索…" style={{ paddingLeft: 34 }} /></div>
          {canBatch && <span className="hint" style={{ marginLeft: 'auto' }}>整班录入可用「批量导入」，支持直接从 Excel 粘贴</span>}
        </div>
        {data.length === 0 ? <div className="empty">
          {canBatch ? <>暂无记录，可点右上角「批量导入」一次录入整班数据</> : '暂无记录'}
        </div> : <div className="table-wrap"><table>
          <thead><tr>{cols.map(c => <th key={c[0]}>{c[1]}</th>)}<th style={{ textAlign: 'right' }}>操作</th></tr></thead>
          <tbody>{data.map(r => <tr key={r.id}>
            {cols.map(c => <td key={c[0]} data-label={c[1]}>
              {c[0] === 'consentRequired'
                ? (Number(r[c[0]]) === 1 ? <span className="badge warn">需签署</span> : <span className="badge grey">无需</span>)
                : (r[c[0]] ?? '—')}
            </td>)}
            <td data-label="操作" style={{ textAlign: 'right' }}><div className="actions" style={{ justifyContent: 'flex-end' }}>
              <button className="icon-btn" onClick={() => openEdit(r)}><Edit2 size={14} /></button>
              <button className="icon-btn danger" onClick={() => del(r)}><Trash2 size={14} /></button>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      </div>
      {editing && <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) setEditing(null) }}>
        <form className="modal" onSubmit={save}>
          <div className="modal-head"><h3>{editing.isNew ? '新增' : '编辑'}记录</h3><button type="button" className="icon-btn" onClick={() => setEditing(null)}><X size={18} /></button></div>
          <div className="form-grid">
            {fields.map(f => <div className={`field ${f.full ? 'full' : ''}`} key={f.k}>
              <label>{f.l}{f.req && ' *'}</label>
              {f.bool ? <select value={form[f.k] ?? 0} onChange={e => setForm({ ...form, [f.k]: Number(e.target.value) })}><option value={0}>不需要</option><option value={1}>需要（报名学生须提交家长同意书）</option></select>
                : f.k === 'gender' ? <select required={f.req} value={form[f.k] || ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })}><option value="">请选择</option><option value="男">男</option><option value="女">女</option></select>
                : f.full ? <textarea required={f.req} value={form[f.k] ?? ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })} />
                : <input required={f.req} value={form[f.k] ?? ''} onChange={e => setForm({ ...form, [f.k]: e.target.value })} />}
            </div>)}
          </div>
          <div className="modal-actions">
            <button className="btn" type="submit" disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />} 保存</button>
            <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>取消</button>
          </div>
        </form>
      </div>}
      {batchOpen && canBatch && (
        <BatchImport
          table={table}
          onClose={() => setBatchOpen(false)}
          notify={notify}
          onDone={load}
        />
      )}
    </>
  )
}

function BatchImport({ table, onClose, notify, onDone }) {
  const schema = BATCH_SCHEMA[table]
  const [text, setText] = useState('')
  const [mode, setMode] = useState('skip')
  const [defClass, setDefClass] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const parsed = useMemo(() => parseBatch(text, table), [text, table])
  const isStudents = table === 'students'

  const submit = async () => {
    if (!parsed.rows.length) return notify('没有可导入的有效行', true)
    setBusy(true)
    try {
      const rows = isStudents && defClass.trim()
        ? parsed.rows.map(r => ({ ...r, className: r.className || defClass.trim() }))
        : parsed.rows
      const r = await api.batchImport({ table, rows, mode })
      setResult(r)
      notify(`导入完成：新增 ${r.inserted} 条${r.updated ? `，更新 ${r.updated} 条` : ''}${r.skipped ? `，跳过 ${r.skipped} 条` : ''}`)
      onDone?.()
    } catch (e) { notify(e.message, true) }
    finally { setBusy(false) }
  }

  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal wide">
        <div className="modal-head">
          <h3><FileSpreadsheet size={17} /> 批量导入 · {schema.label}</h3>
          <button className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <p className="sub" style={{ marginTop: 0 }}>
          直接从 Excel / WPS 选中单元格复制，粘贴到下面即可（支持 Tab、逗号、中文逗号分隔）。
          可带表头，也可按列顺序直接粘贴：{schema.fields.map(f => f.l + (f.req ? '*' : '')).join(' · ')}。
        </p>

        <div className="field" style={{ marginTop: 10 }}>
          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>粘贴数据</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setText(templateText(table))}><Wand2 size={13} /> 载入示例</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setText(''); setResult(null) }}>清空</button>
            </span>
          </label>
          <textarea
            className="code-area"
            value={text}
            onChange={e => { setText(e.target.value); setResult(null) }}
            placeholder={`示例：\n${templateText(table)}`}
            rows={8}
            spellCheck={false}
          />
        </div>

        <div className="batch-opts">
          <div className="field">
            <label>已存在的{isStudents ? '学号' : '记录'}</label>
            <select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="skip">跳过，不修改</option>
              <option value="update">覆盖更新原有信息</option>
            </select>
          </div>
          {isStudents && (
            <div className="field">
              <label>默认班级（行内为空时使用）</label>
              <input value={defClass} onChange={e => setDefClass(e.target.value)} placeholder="如 初一(2)班" />
            </div>
          )}
        </div>
        {isStudents && <p className="hint">导入即为本批学生创建登录账号，<b>初始密码就是学号</b>；学生忘记密码可在「账号管理」重置，学生本人也能在个人中心自行修改。</p>}

        <div className="batch-stat">
          <span className={`badge ${parsed.rows.length ? 'ok' : 'grey'}`}>可导入 {parsed.rows.length} 行</span>
          {parsed.errors.length > 0 && <span className="badge bad">异常 {parsed.errors.length} 行</span>}
          {parsed.isHeader && <span className="badge info">已识别表头</span>}
        </div>

        {parsed.errors.length > 0 && (
          <div className="batch-errors">
            {parsed.errors.slice(0, 5).map(e => <div key={e}><AlertTriangle size={13} /> {e}</div>)}
            {parsed.errors.length > 5 && <div>…另有 {parsed.errors.length - 5} 行异常</div>}
          </div>
        )}

        {parsed.rows.length > 0 && (
          <div className="table-wrap batch-preview">
            <table>
              <thead><tr>{schema.fields.map(f => <th key={f.k}>{f.l}</th>)}</tr></thead>
              <tbody>{parsed.rows.slice(0, 5).map((r, i) => (
                <tr key={i}>{schema.fields.map(f => <td key={f.k} data-label={f.l}>{r[f.k] || '—'}</td>)}</tr>
              ))}</tbody>
            </table>
            {parsed.rows.length > 5 && <div className="batch-more">仅预览前 5 行，共 {parsed.rows.length} 行</div>}
          </div>
        )}

        {result && (
          <div className="batch-result">
            <CheckCircle2 size={16} />
            <span>
              新增 <b>{result.inserted}</b> 条{result.updated ? `，更新 ${result.updated} 条` : ''}{result.skipped ? `，跳过 ${result.skipped} 条` : ''}
              {result.accounts ? `，创建账号 ${result.accounts} 个` : ''}
              {result.failed?.length ? `，失败 ${result.failed.length} 条` : ''}
            </span>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn" onClick={submit} disabled={busy || !parsed.rows.length}>
            {busy ? <Loader2 size={15} className="spin" /> : <Upload size={15} />} 开始导入 {parsed.rows.length ? `（${parsed.rows.length} 行）` : ''}
          </button>
          <button className="btn btn-ghost" onClick={onClose}>关闭</button>
        </div>
      </div>
    </div>
  )
}
