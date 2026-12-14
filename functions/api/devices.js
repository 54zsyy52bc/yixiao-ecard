// 设备分类：特种设备判定 + 是否需要家长知情同意
// 与前端 src/lib/devices.js 保持同一套规则

const SPECIAL_RULES = [
  { re: /相机|摄像机|单反|微单|镜头|运动相机|云台|无人机/i, dept: '摄影部' },
]

export function specialDeptOf(devices = []) {
  for (const d of devices) {
    const t = String(d?.type || '')
    for (const r of SPECIAL_RULES) if (r.re.test(t)) return r.dept
  }
  return ''
}

export function isSpecialType(type) {
  return SPECIAL_RULES.some(r => r.re.test(String(type || '')))
}

// 手机、平板、相机、摄像机、无人机、智能手表、笔记本 一律需要家长知情
export function needsConsent(devices = []) {
  return devices.some(d => /手机|平板|摄像|相机|无人机|智能手表|笔记本/i.test(String(d?.type || '')))
}
