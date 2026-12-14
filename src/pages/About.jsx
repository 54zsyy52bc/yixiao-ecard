import React from 'react'
import {
  CalendarDays, ClipboardList, QrCode, Nfc, ShieldCheck, Smartphone, Users,
  CheckCircle2, Lock, Database, Globe2, Sparkles,
} from 'lucide-react'
import logoMark from '../assets/ekt.png?inline'
import { APP_VERSION, BUILD_DATE, APP_NAME, APP_SUB } from '../version.js'
import { InstallCard } from '../components/InstallCard.jsx'

const FEATURES = [
  { i: CalendarDays, c: 'c-blue', t: '活动报名', d: '按活动限定可携带设备类型与名额，报名截止自动关闭。' },
  { i: ClipboardList, c: 'c-indigo', t: '设备登记', d: '逐件登记品牌、型号、序列号，最多 5 件，来源可追溯。' },
  { i: CheckCircle2, c: 'c-teal', t: '审批出证', d: '教师审核通过后自动生成 DZ 凭证号与二维码电子凭证。' },
  { i: QrCode, c: 'c-amber', t: '扫码核验', d: '门岗扫二维码或手动输号，实时判断有效性并显示设备清单。' },
  { i: Nfc, c: 'c-magenta', t: 'NFC 写卡', d: '把凭证写入 NFC 标签，手机一贴即可打开核验页。' },
  { i: Smartphone, c: 'c-cyan', t: '可安装 Web App', d: '添加到主屏幕，离线也能查看已访问页面。' },
]

const CHANGELOG = [
  {
    v: APP_VERSION, d: BUILD_DATE, tag: '当前版本',
    items: [
      '支持创建多个管理员：工号建档、初始密码为工号，可设置显示名与启用状态',
      '创建时逐项勾选可用权限：审批 / 活动 / 写卡 / 账号 / 名册 / 管理员，未勾选即关闭',
      '权限以数据库为准，调整或停用后立即生效；界面菜单按权限自动隐藏，接口同步拒绝',
      '内置超管（admin）拥有全部权限，不可被降权、停用或删除；不能停用 / 删除自己',
      '管理员忘记密码由超管在「管理员团队」重置为工号，普通管理员密码不再走本人口令',
      'NFC 写卡新增 M1 兜底：写不进去自动判定 M1 卡，按默认密钥（FFFFFFFFFFFF 等）逐个尝试',
      '无原生壳时改用「卡号绑定」：登记卡片 UID 后，门岗贴卡按卡号核验，效果与写卡一致',
      '核验支持 /api/verify?uid=卡号，手动输入十六进制卡号也会自动走卡号核验',
    ],
  },
  {
    v: '2.3.0', d: '2026-12-14', tag: '上一版',
    items: [
      '学生初始密码即本人学号：导入名册即建号，学生登录后可在个人中心自行修改',
      '学生忘记密码由管理员在「账号管理」一键重置为学号，也可临时指定新密码',
      '活动管理下放到教师端：教师可新建、编辑、暂停 / 恢复报名与删除活动',
      '账号管理新增密码状态列（初始 / 已自定义 / 未建档）与初始密码统计',
    ],
  },
  {
    v: '2.2.0', d: '2026-12-13', tag: '上一版',
    items: [
      '同意书在填写时就能生成：报名过程中先存草稿，随即打开 A4 同意书，不用等提交',
      '同意书可直接分享（链接 / 系统分享）、下载（可离线打开的 HTML）与打印 / 存为 PDF',
      '学生可自主撤回：待审批的申请由本人一键撤回，名额自动释放，可修改后重新提交',
      '教师可撤销已出证的凭证并填写原因，核验页、同意书与学生端都会显示撤销原因',
      '记录与活动都可删除：学生可删草稿 / 已撤回 / 已驳回，管理员可删任意申报与活动',
      '小尺寸图标统一换成 ekt 字标：顶栏、侧栏、同意书页眉、favicon 与 PWA 图标',
      '草稿机制：草稿不进入审批、不占名额，提交后才分配给老师审核',
    ],
  },
  {
    v: '2.1.0', d: '2026-12-13', tag: '历史版本',
    items: [
      '新增家长知情同意书：活动可设置是否强制签署，一键生成 A4 同意书并支持打印 / 存为 PDF',
      '新增特种设备管控：相机、摄像机、无人机须填写摄影部器材凭证号，否则无法提交',
      '审批门禁：同意书未签署的申请无法通过；教师可在详情中标记签署并查看凭证号',
      '核验与凭证页展示家长同意状态、特种设备凭证，门岗可一并核对',
      '活动管理支持新建 / 编辑，设备类型以标签选择，并可开关「需家长同意书」',
      '新增批量导入：粘贴 Excel 数据即可一次录入整班学生、教职工、班级与课程',
      '新增个人中心：资料自助维护、申报统计、账号安全入口',
      '新增关于页：版本、能力矩阵、隐私说明与更新日志',
      '新增 PWA：安装到桌面、Service Worker 离线缓存、桌面快捷方式',
      '新增 Web NFC：写卡与贴卡核验，凭证标签一碰即验',
      '修复：二维码指向的 /verify/凭证号 深链接此前会 404，现可直接打开核验结果',
      '移动端：底部导航收纳为「主要 4 项 + 更多」，输入框 16px 避免 iOS 聚焦缩放',
    ],
  },
  {
    v: '1.x', d: '2026 秋', tag: '旧版',
    items: ['活动报名、设备登记、家长知情、审批出证、门岗扫码核验五条主流程'],
  },
]

export function About({ notify }) {
  return (
    <div className="about">
      <div className="about-hero">
        <img className="about-logo" src={logoMark} alt={APP_NAME} />
        <div>
          <h1>{APP_NAME}</h1>
          <p>{APP_SUB}</p>
          <div className="about-badges">
            <span className="badge info">v{APP_VERSION}</span>
            <span className="badge grey">构建 {BUILD_DATE}</span>
            <span className="badge ok">PWA</span>
            <span className="badge warn">Web NFC</span>
          </div>
        </div>
      </div>

      <InstallCard notify={notify} />

      <section className="card">
        <div className="card-head"><h3><Sparkles size={16} /> 能力一览</h3><p>一套系统覆盖设备入校的全流程</p></div>
        <div className="feature-grid">
          {FEATURES.map(f => (
            <div className="feature" key={f.t}>
              <span className={`ft-ic ${f.c}`}><f.i size={18} /></span>
              <b>{f.t}</b>
              <span>{f.d}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="about-cols">
        <section className="card">
          <div className="card-head"><h3><ShieldCheck size={16} /> 安全设计</h3></div>
          <ul className="about-list">
            <li><Lock size={14} /> 密码使用 PBKDF2-SHA256（10 万次迭代 + 随机盐）存储，服务端不可逆推明文。</li>
            <li><Lock size={14} /> 登录签发 HMAC-SHA256 JWT，默认 24 小时过期；写操作全部校验角色。</li>
            <li><Database size={14} /> 所有 SQL 走参数绑定，表名与可写列有白名单，批量导入限制 500 行/次。</li>
            <li><Users size={14} /> 学生账号必须先在名册中，教师与管理员另有白名单或下发口令。</li>
          </ul>
        </section>

        <section className="card">
          <div className="card-head"><h3><Globe2 size={16} /> 兼容与运行环境</h3></div>
          <div className="detail-row"><span className="k">部署</span><span className="v">Cloudflare Pages + Pages Functions</span></div>
          <div className="detail-row"><span className="k">数据库</span><span className="v">Cloudflare D1（SQLite）</span></div>
          <div className="detail-row"><span className="k">浏览器</span><span className="v">Chrome / Edge / Safari 最新两版</span></div>
          <div className="detail-row"><span className="k">扫码</span><span className="v">需 HTTPS 与摄像头权限</span></div>
          <div className="detail-row"><span className="k">NFC</span><span className="v">Android Chrome 89+，iOS 暂不支持</span></div>
          <div className="detail-row"><span className="k">离线</span><span className="v">已访问页面可离线打开，提交类操作需联网</span></div>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3>隐私说明</h3></div>
        <p className="about-p">
          系统仅在设备入校管理所必需的范围内收集信息：姓名、学号/工号、班级或学科、联系电话，以及申报的设备品牌型号。
          这些信息用于活动报名审核、门岗核验与家长知情记录，不会用于商业用途，也不会向校外第三方共享。
          家长知情同意仅记录家长姓名与联系电话，用于学校在必要时联系监护人。
        </p>
        <p className="about-p">
          数据存储于 Cloudflare D1，仅持有对应角色的账号可访问；管理员删除账号时会同时清理其名册条目与名下申报记录。
          如需查询、更正或删除个人数据，请联系学校信息中心或班主任。
        </p>
      </section>

      <section className="card">
        <div className="card-head"><h3>更新日志</h3></div>
        <div className="timeline">
          {CHANGELOG.map(c => (
            <div className="tl-item" key={c.v}>
              <div className="tl-dot" />
              <div className="tl-head">
                <b>v{c.v}</b>
                <span className="badge grey">{c.tag}</span>
                <span className="tl-date">{c.d}</span>
              </div>
              <ul>{c.items.map(t => <li key={t}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>

      <p className="about-foot">
        {APP_NAME} · 由学校信息中心维护 · 数据仅用于校内设备入校管理<br />
        建议使用 Chrome / Edge 打开，Android 手机可获得完整 NFC 能力。
      </p>
    </div>
  )
}
