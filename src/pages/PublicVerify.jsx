import React, { useEffect, useState } from 'react'
import { CheckCircle2, XCircle, Loader2, ShieldCheck, ArrowRight, Smartphone } from 'lucide-react'
import { api } from '../api.js'
import logoWhite from '../assets/ekt-white.png?inline'

/** 公开核验页：/verify/<凭证号>
 *  扫码或刷 NFC 标签直接打开，无需登录，用于门岗快速判断 */
export function PublicVerify({ certNo }) {
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    api.verify(certNo)
      .then(d => { if (alive) setR(d) })
      .catch(e => { if (alive) setErr(e.message) })
    return () => { alive = false }
  }, [certNo])

  const valid = r?.valid

  return (
    <div className="public">
      <header className="public-head">
        <img src={logoWhite} alt="易校 e 卡通" />
        <div><b>易校 e 卡通</b><span>电子凭证核验</span></div>
        <ShieldCheck size={18} />
      </header>

      <main className="public-main">
        {!r && !err && <div className="public-loading"><Loader2 className="spin" size={26} /><span>正在核验凭证…</span></div>}

        {err && <div className="public-card bad">
          <XCircle size={48} />
          <h1>核验失败</h1>
          <p>{err}</p>
        </div>}

        {r && (
          <div className={`public-card ${valid ? 'good' : 'bad'}`}>
            {valid ? <CheckCircle2 size={48} /> : <XCircle size={48} />}
            <h1>{valid ? '核验通过' : '核验未通过'}</h1>
            <p className="pc-reason">{valid ? '该凭证在有效期内，可放行' : (r.reason || '凭证无效')}</p>

            <div className="pc-body">
              <div className="pc-row"><span>姓名</span><b>{r.name || '—'}</b></div>
              <div className="pc-row"><span>班级</span><b>{r.className || '—'}</b></div>
              <div className="pc-row"><span>学号</span><b>{r.studentId || '—'}</b></div>
              <div className="pc-row"><span>活动 / 事由</span><b>{r.activityTitle || '自助申报'}</b></div>
              {r.consentRequired && (
                <div className="pc-row"><span>家长知情同意</span>
                  <b>{r.consentAgreed ? <span className="badge ok">已签署</span> : <span className="badge bad">未签署</span>}</b>
                </div>
              )}
              {r.specialDept && <div className="pc-row"><span>特种设备</span><b>{r.specialDept}凭证</b></div>}
              <div className="pc-row"><span>有效期至</span><b>{r.expireAt ? new Date(r.expireAt).toLocaleDateString('zh-CN') : '—'}</b></div>
              <div className="pc-row"><span>凭证号</span><b className="mono">{r.certNo}</b></div>
            </div>

            {(r.devices || []).length > 0 && (
              <div className="pc-devices">
                <span className="pc-dev-title">携带设备 {r.devices.length} 件</span>
                {r.devices.map((d, i) => (
                  <span className="pc-dev" key={i}>
                    {[d.type, d.brand, d.model].filter(Boolean).join(' · ')}{d.sn ? `（${d.sn}）` : ''}
                    {d.proof ? ` · 凭证 ${d.proof}` : ''}
                  </span>
                ))}
              </div>
            )}

            <p className="pc-time">核验时间 {new Date(r.verifiedAt || Date.now()).toLocaleString('zh-CN')}</p>
          </div>
        )}

        <a className="btn public-cta" href="/">
          <Smartphone size={16} /> 打开完整系统 <ArrowRight size={16} />
        </a>
        <p className="public-foot">凭证通过 NFC 标签或二维码打开 · 请以现场设备实物核对为准</p>
      </main>
    </div>
  )
}
