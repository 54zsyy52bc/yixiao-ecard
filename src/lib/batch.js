// 批量导入：表结构定义 + 文本解析（支持从 Excel 直接粘贴）
// 设计目标：老师把 Excel 里几列复制过来就能导入，不需要生成 CSV 文件。

export const BATCH_SCHEMA = {
  students: {
    label: '学生名册',
    key: 'studentId',
    fields: [
      { k: 'studentId', l: '学号', req: true, aliases: ['学号', '学生学号', 'studentid', '编号', 'id'] },
      { k: 'name', l: '姓名', req: true, aliases: ['姓名', '名字', 'name'] },
      { k: 'gender', l: '性别', aliases: ['性别', 'sex', 'gender'] },
      { k: 'className', l: '班级', aliases: ['班级', '班别', '行政班', 'class', 'classname'] },
      { k: 'phone', l: '电话', aliases: ['电话', '手机', '手机号', '联系方式', 'phone', 'tel', 'mobile'] },
    ],
    sample: '20260101,张三,男,初一(1)班,13800001111\n20260102,李四,女,初一(1)班,13800002222',
  },
  staff: {
    label: '教职工',
    key: 'teacherId',
    fields: [
      { k: 'teacherId', l: '工号', req: true, aliases: ['工号', '教师工号', 'teacherid', '编号'] },
      { k: 'name', l: '姓名', req: true, aliases: ['姓名', '名字', 'name'] },
      { k: 'gender', l: '性别', aliases: ['性别', 'sex'] },
      { k: 'subject', l: '学科', aliases: ['学科', '科目', 'subject'] },
      { k: 'title', l: '职称', aliases: ['职称', 'title'] },
      { k: 'phone', l: '电话', aliases: ['电话', '手机', '联系方式', 'phone'] },
      { k: 'whitelist', l: '免口令', aliases: ['免口令', '免口令登录', 'whitelist'] },
    ],
    sample: 'T2001,李四,女,数学,一级教师,13900002222,0',
  },
  classes: {
    label: '班级',
    key: 'name',
    fields: [
      { k: 'name', l: '班级名称', req: true, aliases: ['班级', '班级名称', '名称', 'name'] },
      { k: 'grade', l: '年级', aliases: ['年级', 'grade'] },
      { k: 'headTeacher', l: '班主任', aliases: ['班主任', 'headteacher'] },
      { k: 'remark', l: '备注', aliases: ['备注', 'remark', 'note'] },
    ],
    sample: '初一(1)班,初一,王老师,',
  },
  courses: {
    label: '课程',
    key: 'name',
    fields: [
      { k: 'name', l: '课程名称', req: true, aliases: ['课程', '课程名称', '名称', 'name'] },
      { k: 'subject', l: '学科', aliases: ['学科', '科目', 'subject'] },
      { k: 'teacherId', l: '教师工号', aliases: ['教师工号', '工号', 'teacherid'] },
      { k: 'teacherName', l: '教师姓名', aliases: ['教师', '教师姓名', 'teachername'] },
      { k: 'grade', l: '年级', aliases: ['年级', 'grade'] },
      { k: 'semester', l: '学期', aliases: ['学期', 'semester'] },
      { k: 'credit', l: '学分', aliases: ['学分', 'credit'] },
    ],
    sample: '摄影基础,摄影,T2001,李四,初一,2026 秋,2',
  },
}

const norm = (s) => String(s || '').toLowerCase().replace(/[\s*＊:：()（）\[\]]/g, '')

function aliasIndex(schema) {
  const map = {}
  for (const f of schema.fields) {
    map[norm(f.k)] = f.k
    map[norm(f.l)] = f.k
    for (const a of f.aliases || []) map[norm(a)] = f.k
  }
  return map
}

function detectDelimiter(line) {
  if (line.includes('\t')) return '\t'
  if (line.includes('，')) return '，'
  if (line.includes(',')) return ','
  if (line.includes('；')) return '；'
  if (line.includes(';')) return ';'
  if (line.includes('、')) return '、'
  if (/\s{2,}/.test(line)) return /\s{2,}/
  return null
}

function splitLine(line, delim) {
  const raw = delim ? String(line).split(delim) : [line]
  return raw.map(c => String(c).trim().replace(/^["'“](.*)["'”]$/, '$1').trim())
}

/**
 * 解析粘贴的表格文本
 * @returns {{ rows: object[], errors: string[], mapped: string[], isHeader: boolean }}
 */
export function parseBatch(text, table) {
  const schema = BATCH_SCHEMA[table]
  if (!schema) return { rows: [], errors: ['该表不支持批量导入'], mapped: [], isHeader: false }
  const lines = String(text || '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean)
  if (!lines.length) return { rows: [], errors: ['请先粘贴数据'], mapped: [], isHeader: false }

  const delim = detectDelimiter(lines[0])
  let cells = lines.map(l => splitLine(l, delim))
  const alias = aliasIndex(schema)
  const firstMapped = cells[0].map(c => alias[norm(c)]).filter(Boolean)
  const isHeader = firstMapped.length >= Math.min(2, schema.fields.length) && cells.length > 1

  let order = schema.fields.map(f => f.k)
  if (isHeader) {
    order = cells[0].map(c => alias[norm(c)] || null)
    cells = cells.slice(1)
  }

  const rows = []
  const errors = []
  cells.forEach((cols, i) => {
    const line = i + (isHeader ? 2 : 1)
    const row = {}
    order.forEach((k, idx) => { if (k) row[k] = cols[idx] ?? '' })
    const missing = schema.fields.filter(f => f.req && !String(row[f.k] || '').trim()).map(f => f.l)
    if (missing.length) { errors.push(`第 ${line} 行缺少：${missing.join('、')}`); return }
    // 归一化：性别只留 男/女，免口令只留 1/0
    if (row.gender && !['男', '女'].includes(row.gender)) row.gender = /^[fm]$/i.test(row.gender) ? (row.gender.toLowerCase() === 'f' ? '女' : '男') : ''
    if ('whitelist' in row) row.whitelist = /^(1|是|y|yes|true)$/i.test(String(row.whitelist || '').trim()) ? 1 : 0
    rows.push(row)
  })
  return { rows, errors, mapped: isHeader ? order.filter(Boolean) : schema.fields.map(f => f.k), isHeader }
}

export function templateText(table) {
  const schema = BATCH_SCHEMA[table]
  if (!schema) return ''
  return `${schema.fields.map(f => f.l).join(',')}\n${schema.sample}`
}
