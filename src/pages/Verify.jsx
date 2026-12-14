import React, { useEffect, useRef, useState } from 'react'
import { ScanLine, Keyboard, CheckCircle2, XCircle, Camera, RefreshCw, Nfc, Loader2 } from 'lucide-react'
import { Html5Qrcode } from 'html5-qrcode'
import { api } from '../api.js'
import { nfcSupported, readNfcOnce, nfcError, normalizeUid } from '../lib/nfc.js'

export function Verify({ notify, initialCert = '' }) {
  const [certNo, setCertNo] = useState('')
  const [result, setResult] = useState(null)
  const [manual, setManual] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [cameras, setCameras] = useState([])
  const [nfcBusy, setNfcBusy] = useState(false)
  const scannerRef = useRef(null)
  const mountedRef = useRef(true)

  // 不是 DZ 开头的凭证号、又长得像十六进制 → 当作 M1 卡号走 UID 核验
  const isUidLike = (s) => !/DZ/i.test(s) && /^[0-9A-F][0-9A-F: \-]{3,23}$/i.test(s)

  const verify = async (no) => {
    const raw = String(no || '').trim().toUpperCase()
    if (!raw) return
    setCertNo(raw)
    try {
      const data = isUidLike(raw) ? await api.verifyTag(normalizeUid(raw)) : await api.verify(raw)
      setResult(data)
    } catch (e) { setResult({ valid: false, reason: e.message }) }
  }

  // 深链接 / NFC 带来的凭证号：进入页面即自动核验
  useEffect(() => {
    if (initialCert) verify(initialCert)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCert])

  const readTag = async () => {
    setNfcBusy(true)
    try {
      const reader = readNfcOnce(25000)
      const out = await reader.promise
      if (out.certNo) { await verify(out.certNo); notify('已读取标签并完成核验') }
      else notify('标签里没有找到本系统的凭证号', true)
    } catch (e) {
      if (e?.name !== 'AbortError') notify(nfcError(e), true)
    } finally { setNfcBusy(false) }
  }

  // 修复点：正确的扫描器生命周期——组件卸载时彻底停止，避免重复初始化报错
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const s = scannerRef.current
      if (s) { try { s.stop().catch(() => {}) } catch {} try { s.clear() } catch {} scannerRef.current = null }
    }
  }, [])

  const startScan = async () => {
    if (scannerRef.current) return
    try {
      const devices = await Html5Qrcode.getCameras()
      setCameras(devices)
      if (!devices.length) { notify('未检测到摄像头，请使用手动输入', true); setManual(true); return }
      const scanner = new Html5Qrcode('qr-reader', { formatsToSupport: undefined, verbose: false })
      scannerRef.current = scanner
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.2 },
        (text) => {
          if (!mountedRef.current) return
          const match = String(text).match(/DZ[A-Z0-9]{12,}/i)
          const code = match ? match[0] : String(text).trim()
          verify(code)
          stopScan()
        },
        () => {}
      )
      setScanning(true)
    } catch (e) {
      notify(`摄像头启动失败：${e.message || e}，可改用手动输入`, true)
      setManual(true)
      stopScan()
    }
  }
  const stopScan = async () => {
    const s = scannerRef.current
    if (s) {
      try { await s.stop() } catch {}
      try { s.clear() } catch {}
      scannerRef.current = null
    }
    setScanning(false)
  }

  return (
    <div className="verify-box">
      <div className="page-head"><div><h1>门岗扫码核验</h1><p>扫描学生电子凭证二维码，核验设备入校资格。</p></div></div>
      <div className="card">
        {!manual && <>
          <div id="qr-reader" className={`scanner ${scanning ? 'scanning' : ''}`} style={{ minHeight: scanning ? 260 : 0 }} />
          {!scanning && <div style={{ textAlign: 'center', padding: '30px 0' }}>
            <Camera size={40} color="var(--muted)" />
            <p style={{ color: 'var(--muted)', margin: '12px 0 18px' }}>点击下方按钮开启摄像头扫码</p>
            <button className="btn" onClick={startScan}><ScanLine size={16} /> 开启扫码</button>
          </div>}
          {scanning && <div style={{ textAlign: 'center', marginTop: 14 }}>
            <button className="btn btn-ghost btn-sm" onClick={stopScan}><XCircle size={14} /> 关闭摄像头</button>
          </div>}
        </>}
        <div style={{ textAlign: 'center', marginTop: 18, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" onClick={() => { stopScan(); setManual(!manual) }}>
            <Keyboard size={14} /> {manual ? '切换到扫码' : '手动输入凭证号'}
          </button>
          {nfcSupported() && (
            <button className="btn btn-ghost btn-sm" onClick={readTag} disabled={nfcBusy}>
              {nfcBusy ? <Loader2 size={14} className="spin" /> : <Nfc size={14} />} {nfcBusy ? '等待贴卡…' : '贴卡核验'}
            </button>
          )}
        </div>
        {manual && <form className="manual-input" onSubmit={e => { e.preventDefault(); verify(certNo) }}>
          <input value={certNo} onChange={e => setCertNo(e.target.value.toUpperCase())} placeholder="凭证号 DZ… 或 M1 卡号（如 1A2B3C4D）" />
          <button className="btn" type="submit">核验</button>
        </form>}
      </div>

      {result && <div className={`result ${result.valid ? 'valid' : 'invalid'}`}>
        {result.valid ? <CheckCircle2 size={40} /> : <XCircle size={40} />}
        <div className="big">{result.valid ? '核验通过' : '核验未通过'}</div>
        {result.valid ? <>
          <p><b>{result.name}</b> · {result.className} · {result.studentId}</p>
          <p style={{ fontSize: 13, marginTop: 6 }}>{result.activityTitle || '自助申报'} · 共 {(result.devices || []).length} 件设备</p>
          <div className="verify-flags">
            {result.consentRequired && (
              <span className={`badge ${result.consentAgreed ? 'ok' : 'bad'}`}>
                家长同意书{result.consentAgreed ? '已签署' : '未签署'}
              </span>
            )}
            {result.specialDept && <span className="badge warn">{result.specialDept}特种设备</span>}
          </div>
          {(result.devices || []).some(d => d.proof) && (
            <p style={{ fontSize: 12, marginTop: 4 }}>
              特种凭证：{(result.devices || []).filter(d => d.proof).map(d => `${d.type} ${d.proof}`).join('、')}
            </p>
          )}
          <p style={{ fontSize: 12, marginTop: 4, opacity: .8 }}>
            凭证号 {result.certNo}{result.via === 'nfc' ? ' · 按卡号核验' : ''}
          </p>
        </> : <p>{result.reason || '凭证无效'}</p>}
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 16 }} onClick={() => { setResult(null); setCertNo('') }}><RefreshCw size={14} /> 再次核验</button>
      </div>}
    </div>
  )
}
