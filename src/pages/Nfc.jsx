import React, { useEffect, useMemo, useState } from 'react'
import {
  Nfc, Search, Radio, Loader2, CheckCircle2, XCircle, AlertTriangle,
  ExternalLink, RefreshCw, Wifi, ListChecks, KeyRound, CreditCard, Unlink,
  Info, ShieldQuestion,
} from 'lucide-react'
import QRCode from 'qrcode'
import { api } from '../api.js'
import {
  nfcSupported, certUrl, buildCardRecords, writeNfcSmart, readNfcOnce, nfcError,
  DEFAULT_M1_KEYS, nativeNfcBridge, normalizeUid,
} from '../lib/nfc.js'

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('zh-CN') : '—')
const fmtTime = (v) => (v ? new Date(v).toLocaleString('zh-CN') : '—')

/** M1 / 非 NDEF 卡：默认密钥尝试 + 卡号绑定兜底 */
function M1Panel({ target, fallback, notify, onBound }) {
  const [uid, setUid] = useState(fallback?.uid || '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(null)
  const bridge = nativeNfcBridge()

  const doBind = async () => {
    const hex = normalizeUid(uid)
    if (hex.length < 4) return notify('请填写卡号（卡片 UID，十六进制，如 1A2B3C4D）', true)
    if (!target?.certNo) return notify('请先选择要绑定的凭证', true)
    setBusy(true)
    try {
      const r = await api.bindTag({ uid: hex, certNo: target.certNo, kind: 'm1', note })
      notify(`已把卡号 ${hex} 绑定到凭证 ${target.certNo}`)
      setUid('')
      setNote('')
      onBound?.()
      return r
    } catch (e) { notify(e.message, true) }
    finally { setBusy(false) }
  }

  const doRetryKeys = async () => {
    if (!bridge) return
    setBusy(true); setRetry(null)
    try {
      const text = buildCardRecords(target).find(r => r.recordType === 'text').data
      const url = certUrl(target.certNo)
      const res = await bridge.m1Write({ url, text, keys: DEFAULT_M1_KEYS.map(k => k.key) })
      setRetry(res)
      if (res?.ok) notify(`默认密钥通过（${res.keyUsed || '已认证'}），已写入`)
      else notify(res?.message || '默认密钥都没通过认证', true)
    } catch (e) { notify(e.message || '默认密钥尝试失败', true) }
    finally { setBusy(false) }
  }

  return (
    <div className="m1-panel">
      <div className="m1-head">
        <span className="m1-ic"><AlertTriangle size={17} /></span>
        <div>
          <b>这张卡写不进 NDEF，多半是 M1（Mifare Classic）卡</b>
          <p>{fallback?.message || '浏览器只能写 NDEF 标签，M1 卡需要先做扇区密钥认证。'}</p>
        </div>
      </div>

      <div className="m1-keys">
        <span className="m1-k-title"><KeyRound size={13} /> 已尝试 / 可用的默认密钥</span>
        <div className="m1-key-list">
          {DEFAULT_M1_KEYS.map((k, i) => (
            <span className="m1-key" key={i} title={k.note}>
              <i>{k.type}</i>{k.key}
            </span>
          ))}
        </div>
        {bridge ? (
          <button className="btn btn-sm" onClick={doRetryKeys} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Radio size={14} />} 用默认密钥再试一次
          </button>
        ) : (
          <p className="hint" style={{ margin: 0 }}>
            当前浏览器拿不到 M1 的扇区认证接口，密钥尝试需要 App 原生外壳（Android）。
            网页端可直接用下面的「卡号绑定」，门岗刷卡的核验效果与写卡一致。
          </p>
        )}
        {retry && !retry.ok && <p className="hint" style={{ margin: 0, color: 'var(--bad)' }}>{retry.message}</p>}
      </div>

      <div className="m1-bind">
        <span className="m1-k-title"><CreditCard size={13} /> 改成「卡号绑定」</span>
        <p className="hint" style={{ margin: 0 }}>
          用门岗读卡器或手机读一次卡号（UID），填在下面即可。之后贴卡时按卡号直接核验，不需要写入芯片。
        </p>
        <div className="m1-bind-row">
          <input
            value={uid}
            onChange={e => setUid(e.target.value.toUpperCase())}
            placeholder="卡号 UID，如 1A2B3C4D"
            style={{ flex: '1 1 150px' }}
            autoComplete="off"
          />
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="备注（选填，如 备用卡）"
            style={{ flex: '1 1 120px' }}
          />
          <button className="btn" onClick={doBind} disabled={busy || !target?.certNo}>
            {busy ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />} 绑定
          </button>
        </div>
      </div>
    </div>
  )
}

export function NfcPage({ notify }) {
  const supported = useMemo(() => nfcSupported(), [])
  const [tab, setTab] = useState('write')
  const [list, setList] = useState([])
  const [tags, setTags] = useState([])
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState(null)
  const [manual, setManual] = useState(false)
  const [certNo, setCertNo] = useState('')
  const [phase, setPhase] = useState('idle')   // idle | writing | ok | err
  const [err, setErr] = useState('')
  const [fallback, setFallback] = useState(null)
  const [reading, setReading] = useState(false)
  const [readResult, setReadResult] = useState(null)
  const [qr, setQr] = useState('')

  const loadTags = () => api.tags().then(setTags).catch(() => {})

  useEffect(() => {
    if (!supported) return
    api.applications({ status: 'approved' }).then(setList).catch(e => notify(e.message, true))
  }, [supported])
  useEffect(() => { loadTags() }, [])

  const shown = list.filter(a => !q || (a.name || '').includes(q) || (a.studentId || '').includes(q) || (a.certNo || '').toUpperCase().includes(q.toUpperCase()))
  const target = manual
    ? { certNo: certNo.trim().toUpperCase(), name: '', studentId: '', className: '', activityTitle: '' }
    : picked

  useEffect(() => {
    const no = target?.certNo
    if (!no) { setQr(''); return }
    QRCode.toDataURL(certUrl(no), { width: 320, margin: 1 }).then(setQr).catch(() => setQr(''))
  }, [target?.certNo])

  useEffect(() => {
    if (!target?.certNo) return
    api.tags({ certNo: target.certNo }).then(setTags).catch(() => {})
  }, [target?.certNo])

  const doWrite = async () => {
    const no = String(target?.certNo || '').replace(/\s/g, '')
    if (!no) return notify('请先选择一条已通过的申请，或手动填写凭证号', true)
    if (!/^DZ[A-Z0-9]{8,}$/i.test(no)) return notify('凭证号格式应为 DZ 开头，如 DZ20261213H7KA', true)
    setPhase('writing'); setErr(''); setFallback(null)
    try {
      const res = await writeNfcSmart(buildCardRecords({ ...target, certNo: no }))
      if (res.ok) {
        setPhase('ok')
        notify(res.via === 'm1' ? `写入成功（M1 卡，密钥 ${res.keyUsed || '默认'}）` : '写入成功，标签已可用')
      } else {
        setErr(res.message); setFallback(res); setPhase('err')
      }
    } catch (e) {
      setErr(nfcError(e)); setPhase('err')
    }
  }

  const doRead = async () => {
    setReading(true); setReadResult(null); setErr('')
    try {
      const reader = readNfcOnce(30000)
      const out = await reader.promise
      setReadResult(out)
    } catch (e) {
      const msg = e?.name === 'AbortError' ? '已停止读卡' : nfcError(e)
      if (e?.name !== 'AbortError') setErr(msg)
      notify(msg, e?.name !== 'AbortError')
    } finally { setReading(false) }
  }

  const doUnbind = async (t) => {
    if (!window.confirm(`解绑卡号 ${t.uid}？解绑后贴这张卡将无法核验。`)) return
    try { await api.unbindTag(t.id); notify('已解绑'); loadTags() }
    catch (e) { notify(e.message, true) }
  }

  const tabs = (
    <div className="role-tabs" style={{ maxWidth: 420 }}>
      <button className={tab === 'write' ? 'on' : ''} onClick={() => { setTab('write'); setPhase('idle'); setErr('') }}>写卡</button>
      <button className={tab === 'read' ? 'on' : ''} onClick={() => { setTab('read'); setErr(''); setReadResult(null) }}>读卡</button>
      <button className={tab === 'tag' ? 'on' : ''} onClick={() => { setTab('tag'); loadTags() }}>卡号绑定</button>
    </div>
  )

  if (!supported) {
    return (
      <>
        <div className="page-head"><div><h1>NFC 写卡</h1><p>把电子凭证写入 NFC 标签，学生进出校门贴一下即可核验。</p></div></div>
        <div className="card nfc-unsupported">
          <span className="nu-ic"><AlertTriangle size={26} /></span>
          <div>
            <h3>当前环境不支持 Web NFC</h3>
            <p>
              Web NFC 目前只有 <b>Android 版 Chrome 89+</b> 支持，且必须通过 <b>HTTPS</b> 访问、系统 NFC 开关已打开。
              iPhone / iPad 的 Safari 暂不提供该能力，桌面浏览器也不支持。
            </p>
            <p>可以先用下面生成的二维码代替实体标签，门岗扫二维码的核验效果与贴卡一致。</p>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h3><CreditCard size={16} /> M1 卡直接登记卡号</h3></div>
          <p className="sub" style={{ marginTop: 0 }}>M1（Mifare Classic）卡无法用浏览器写入，可直接登记卡号后用读卡器核验。</p>
          <TagBook tags={tags} onUnbind={doUnbind} notify={notify} onReload={loadTags} />
        </div>
        <div className="card">
          <div className="card-head"><h3>二维码替代方案</h3></div>
          <div className="field" style={{ marginTop: 0 }}>
            <label>凭证号</label>
            <input value={certNo} onChange={e => setCertNo(e.target.value.toUpperCase())} placeholder="如 DZ20261213H7KA" />
          </div>
          {qr && <div className="qr-holder"><img src={qr} alt="凭证二维码" /><span>{certUrl(certNo)}</span></div>}
        </div>
      </>
    )
  }

  return (
    <>
      <div className="page-head"><div><h1>NFC 写卡</h1><p>把已通过的电子凭证写入 NFC 标签；M1 卡写入失败时可改用卡号绑定。</p></div></div>

      {tabs}

      {tab === 'write' && (
        <div className="nfc-grid">
          <section className="card" style={{ padding: 0 }}>
            <div className="card-head" style={{ padding: '16px 16px 12px', marginBottom: 0 }}>
              <h3><ListChecks size={16} /> 选择已通过的申请</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => { setManual(!manual); setPicked(null) }}>
                {manual ? '从列表选择' : '手动输入凭证号'}
              </button>
            </div>
            {manual ? (
              <div style={{ padding: '0 16px 16px' }}>
                <div className="field" style={{ marginTop: 0 }}>
                  <label>凭证号</label>
                  <input value={certNo} onChange={e => setCertNo(e.target.value.toUpperCase())} placeholder="DZ20261213H7KA" />
                </div>
                <p className="hint">适用于凭证已生成、但不在当前列表中的情况（例如跨班级代写）。</p>
              </div>
            ) : (
              <>
                <div className="toolbar" style={{ borderBottom: '1px solid var(--line)' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索姓名 / 学号 / 凭证号" style={{ paddingLeft: 34 }} />
                  </div>
                </div>
                {shown.length === 0 ? <div className="empty">暂无已通过的申请</div> : (
                  <div className="pick-list">
                    {shown.map(a => (
                      <button key={a.id} className={`pick-row ${picked?.id === a.id ? 'on' : ''}`} onClick={() => setPicked(a)}>
                        <span className="pr-main"><b>{a.name}</b><span>{a.className} · {a.studentId}</span></span>
                        <span className="pr-side"><code>{a.certNo}</code><span>有效期 {fmtDate(a.expireAt)}</span></span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="card nfc-side">
            <div className="card-head"><h3><Nfc size={16} /> 写入预览</h3></div>
            {!target?.certNo ? <div className="empty" style={{ padding: '32px 12px' }}>左侧选择一条申请后，这里会显示将要写入标签的内容。</div> : <>
              <div className="nfc-card-preview">
                <span className="ncp-label">电子凭证</span>
                <b>{target.name || '—'}</b>
                <span>{[target.className, target.studentId].filter(Boolean).join(' · ') || '手动凭证号'}</span>
                <code>{String(target.certNo).toUpperCase()}</code>
                {target.activityTitle && <span className="ncp-act">{target.activityTitle}</span>}
              </div>
              <div className="detail-row"><span className="k">跳转链接</span><span className="v" style={{ fontSize: 11, wordBreak: 'break-all' }}>{certUrl(target.certNo)}</span></div>
              <div className="detail-row"><span className="k">记录数</span><span className="v">2 条（URL + 文本）</span></div>

              <div className={`nfc-stage ${phase === 'writing' ? 'on' : ''}`}>
                <div className="nfc-wave" />
                <Nfc size={30} />
                <span>
                  {phase === 'writing' ? '请把标签贴近手机背面上部，保持 1~2 秒'
                    : phase === 'ok' ? '写入完成，可以移开标签了'
                      : phase === 'err' ? '写入失败，可改用下方卡号绑定'
                        : '点击下方按钮后贴卡写入'}
                </span>
              </div>

              {phase === 'ok' && <div className="nfc-msg ok"><CheckCircle2 size={16} /> 写入成功 · {String(target.certNo).toUpperCase()}</div>}
              {phase === 'err' && <div className="nfc-msg err"><XCircle size={16} /> {err}</div>}

              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <button className="btn" onClick={doWrite} disabled={phase === 'writing'}>
                  {phase === 'writing' ? <Loader2 size={15} className="spin" /> : <Radio size={15} />}
                  {phase === 'writing' ? '等待贴卡…' : phase === 'ok' ? '再写一张' : '写入标签'}
                </button>
                {phase !== 'idle' && <button className="btn btn-ghost" onClick={() => { setPhase('idle'); setErr(''); setFallback(null) }}><RefreshCw size={14} /> 重置</button>}
              </div>
              <p className="hint" style={{ marginTop: 10 }}>标签建议使用 NTAG213 / 215 / 216 等 NDEF 格式；写入会覆盖标签原有内容。</p>

              {fallback?.kind === 'm1' && (
                <M1Panel target={target} fallback={fallback} notify={notify} onBound={loadTags} />
              )}

              <div className="nfc-bound">
                <span className="m1-k-title"><CreditCard size={13} /> 该凭证已绑定的卡号</span>
                {tags.filter(t => t.certNo === String(target.certNo).toUpperCase()).length === 0
                  ? <p className="hint" style={{ margin: 0 }}>暂无。M1 卡写入失败时可在上方登记卡号。</p>
                  : <div className="tag-chips">
                    {tags.filter(t => t.certNo === String(target.certNo).toUpperCase()).map(t => (
                      <span className="tag-chip" key={t.id}>
                        <code>{t.uid}</code>
                        <button className="icon-btn" onClick={() => doUnbind(t)} title="解绑"><Unlink size={12} /></button>
                      </span>
                    ))}
                  </div>}
              </div>
            </>}
          </section>
        </div>
      )}

      {tab === 'read' && (
        <div className="nfc-grid">
          <section className="card">
            <div className="card-head"><h3><Wifi size={16} /> 读取标签</h3></div>
            <p className="sub" style={{ marginTop: 0 }}>点击开始后把标签贴近手机背面，读到的内容会显示在右侧。</p>
            <div className={`nfc-stage ${reading ? 'on' : ''}`} style={{ minHeight: 150 }}>
              <div className="nfc-wave" />
              <Nfc size={30} />
              <span>{reading ? '正在等待标签…' : '准备就绪'}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button className="btn" onClick={doRead} disabled={reading}>{reading ? <Loader2 size={15} className="spin" /> : <Radio size={15} />} 开始读卡</button>
            </div>
            {err && <div className="nfc-msg err" style={{ marginTop: 12 }}><XCircle size={16} /> {err}</div>}
            <p className="hint">M1 卡读到的是芯片里的数据块，不是 NDEF；浏览器通常读不出内容，请改用「卡号绑定」。</p>
          </section>

          <section className="card">
            <div className="card-head"><h3>标签内容</h3></div>
            {!readResult ? <div className="empty" style={{ padding: '32px 12px' }}>尚未读取到标签</div> : <>
              <div className="detail-row"><span className="k">序列号</span><span className="v">{readResult.serialNumber || '—'}</span></div>
              {readResult.records.map((r, i) => (
                <div className="nfc-record" key={i}>
                  <span className="badge grey">{r.type}</span>
                  <pre>{r.text}</pre>
                </div>
              ))}
              {readResult.certNo && (
                <a className="btn" style={{ marginTop: 12 }} href={`/verify/${readResult.certNo}`} target="_blank" rel="noreferrer">
                  <ExternalLink size={15} /> 核验该凭证 {readResult.certNo}
                </a>
              )}
              {!readResult.certNo && <p className="hint">未在标签中发现 DZ 开头的凭证号，可能不是本系统写入的标签。</p>}
              {readResult.serialNumber && (
                <button
                  className="btn btn-ghost btn-sm"
                  style={{ marginTop: 10 }}
                  onClick={() => { setCertNo(readResult.serialNumber.toUpperCase()); setTab('write') }}
                >
                  <ShieldQuestion size={14} /> 用这个序列号做卡号绑定
                </button>
              )}
            </>}
          </section>
        </div>
      )}

      {tab === 'tag' && (
        <div className="card">
          <div className="card-head"><h3><CreditCard size={16} /> 卡号绑定</h3></div>
          <p className="sub" style={{ marginTop: 0 }}>
            M1 卡（写字楼门禁那种白卡）不能写 NDEF，直接登记卡号即可：门岗读卡器读到 UID 后调用
            <code> /api/verify?uid=卡号 </code> 就能核验。
          </p>
          <div className="pwd-note" style={{ marginTop: 0 }}>
            <Info size={14} />
            <span>卡号在卡片扇区 0 的 UID，一般 8 位十六进制；用手机贴卡读出来的 Serial Number 也可以直接填。</span>
          </div>
          <TagBook tags={tags} onUnbind={doUnbind} notify={notify} onReload={loadTags} />
        </div>
      )}

      {qr && <div className="card qr-holder compact"><img src={qr} alt="凭证二维码" /><span>同样的链接也可生成二维码贴在凭证上</span></div>}
    </>
  )
}

/** 卡号登记：手动填 UID + 选择凭证 */
function TagBook({ tags, onUnbind, notify, onReload }) {
  const [form, setForm] = useState({ uid: '', certNo: '' })
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')

  const bind = async (e) => {
    e.preventDefault()
    const uid = normalizeUid(form.uid)
    const certNo = form.certNo.trim().toUpperCase()
    if (uid.length < 4) return notify('请填写卡号（4~20 位十六进制）', true)
    if (!/^DZ[A-Z0-9]{8,}$/i.test(certNo)) return notify('凭证号应以 DZ 开头，如 DZ20261213H7KA', true)
    setBusy(true)
    try {
      await api.bindTag({ uid, certNo, kind: 'm1' })
      notify(`已把卡号 ${uid} 绑定到 ${certNo}`)
      setForm({ uid: '', certNo: '' })
      onReload?.()
    } catch (e2) { notify(e2.message, true) }
    finally { setBusy(false) }
  }

  const list = tags.filter(t => !q || (t.uid || '').includes(q.toUpperCase()) || (t.certNo || '').includes(q.toUpperCase()) || (t.name || '').includes(q))
  const stale = (t) => !!t.status && t.status !== 'approved'

  return (
    <>
      <form className="tag-form" onSubmit={bind}>
        <div className="field" style={{ marginTop: 0 }}>
          <label>卡号 UID</label>
          <input value={form.uid} onChange={e => setForm({ ...form, uid: e.target.value.toUpperCase() })} placeholder="如 1A2B3C4D" autoComplete="off" />
        </div>
        <div className="field" style={{ marginTop: 0 }}>
          <label>凭证号</label>
          <input value={form.certNo} onChange={e => setForm({ ...form, certNo: e.target.value.toUpperCase() })} placeholder="DZ20261213H7KA" autoComplete="off" />
        </div>
        <button className="btn" type="submit" disabled={busy}>
          {busy ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />} 绑定
        </button>
      </form>

      <div className="tag-list-head">
        <b>已登记 {tags.length} 张卡</b>
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--muted)' }} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜索卡号 / 凭证 / 姓名" style={{ paddingLeft: 30 }} />
        </div>
      </div>

      {list.length === 0 ? <div className="empty">还没有登记卡号</div> : (
        <div className="table-wrap"><table>
          <thead><tr><th>卡号 UID</th><th>持卡人</th><th>凭证号</th><th>登记时间</th><th style={{ textAlign: 'right' }}>操作</th></tr></thead>
          <tbody>{list.map(t => <tr key={t.id}>
            <td data-label="卡号 UID"><code>{t.uid}</code></td>
            <td data-label="持卡人"><b>{t.name || '—'}</b><div style={{ fontSize: 11, color: 'var(--muted)' }}>{[t.className, t.studentId].filter(Boolean).join(' · ') || '—'}</div></td>
            <td data-label="凭证号"><code>{t.certNo}</code>{stale(t) && <div style={{ marginTop: 4 }}><span className="badge grey">凭证已失效</span></div>}</td>
            <td data-label="登记时间">{fmtTime(t.createdAt)}</td>
            <td data-label="操作" style={{ textAlign: 'right' }}>
              <button className="icon-btn danger" onClick={() => onUnbind(t)} title="解绑"><Unlink size={14} /></button>
            </td>
          </tr>)}</tbody>
        </table></div>
      )}
    </>
  )
}
