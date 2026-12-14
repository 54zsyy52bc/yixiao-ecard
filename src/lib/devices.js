// 设备分类：特种设备判定 + 是否需要家长知情同意（与后端 rules 一致）

export const DEVICE_TYPES = ['手机', '平板', '笔记本电脑', '相机', '摄像机', '无人机', '智能手表', '其他']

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

export function deptOfType(type) {
  for (const r of SPECIAL_RULES) if (r.re.test(String(type || ''))) return r.dept
  return ''
}

export function needsConsent(devices = []) {
  return devices.some(d => /手机|平板|摄像|相机|无人机|智能手表|笔记本/i.test(String(d?.type || '')))
}
