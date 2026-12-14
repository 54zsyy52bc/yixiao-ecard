# 易校 e-card · 学生电子设备入校管理系统

面向中学的门岗电子设备（手机 / 平板 / 笔记本）入校申报与核验系统。学生在线申报 → 家长知情同意 → 教师审批 → 生成凭证（二维码 / NFC 卡 / 卡号）→ 门岗扫码核验。前端为 Vite + React 单页应用，直接部署在 Cloudflare Pages，后端是同仓库的 Pages Functions + D1 + R2/静态资源，无需独立服务器。

线上地址：<https://yixiao-ecard.pages.dev>

## 功能

**学生端**
- 活动报名：查看开放中的申报活动、名额、截止时间与所需设备类型
- 填写申报：设备清单、入校理由、家长知情同意书（填写当场生成，可分享 / 下载 HTML / 直接打印）
- 我的申请：草稿保存、提交、撤回（审批前自主撤回）、删除、查看凭证与失效原因
- 扫码核验、个人中心 / 修改密码 / PWA 安装

**教师端**
- 申请审批：通过 / 驳回、撤销已出证凭证（必须填写原因）
- 活动管理：新建、编辑、暂停 / 恢复报名、删除（活动管理下放至教师）
- NFC 写卡：把凭证写入 NFC 标签

**管理员**
- 管理员团队：创建多个管理员（工号建档，初始密码 = 工号），逐项勾选可用权限，可停用 / 移除 / 重置密码
- 权限项：申请审批 / 活动管理 / NFC 写卡 / 账号管理 / 名册维护 / 管理员管理；权限以数据库为准，调整后立即生效，前端菜单同步隐藏、接口同步拒绝
- 账号管理：密码状态（初始 / 已自定义 / 未建档）、一键重置为学生学号或指定密码
- 名册：学生 / 教职工 / 班级 / 课程 / 活动 的批量导入与增删改查

**门岗核验**
- 凭证二维码扫码核验（摄像头 / 手动输入凭证号）
- NFC 贴卡核验
- 卡号核验：`GET /api/verify?uid=1A:2B:3C:4D`（自动忽略分隔符），凭证撤销或删除后同步失效

## 关键设计

| 主题 | 做法 |
| --- | --- |
| 认证 | 无状态 JWT（HS256），`/api/auth/me` 每次回源查库，权限变更无需重新登录 |
| 初始密码 | `passwordHash === ''` 表示「仍使用初始密码（学号 / 工号）」，惰性哈希，批量导入不跑 PBKDF2，规避 Workers CPU 限额 |
| 状态机 | `draft → pending → approved / rejected`；`pending → withdrawn → 可重提`；`approved → revoked`；`joinedCounted` 防止名额重复计数 |
| 同意书 | 填写时即生成，自包含 HTML（内联样式 + base64 图片），可离线分享与 A4 打印 |
| 权限 | `admins.perms` 存逗号分隔权限键；内置超管 `admin` 为 `*`，不可降权 / 停用 / 删除 |
| NFC | 优先 Web NFC 写 NDEF；写入失败判定为 M1 卡，无原生桥时回落「卡号绑定」（`tags` 表按 UID 记录） |

## 目录结构

```
functions/api/          Pages Functions（路由入口 [[path]].js、store.js、perms.js、devices.js、utils.js）
src/pages/              页面：Dashboard / Activities / Applications / ConsentForm / Verify / Admins / Accounts / Nfc …
src/lib/                nfc.js（写卡与 M1 判定）、perms.js、batch.js、pwa.js、devices.js
migrations/             D1 增量迁移（按日期命名）
scripts/                e2e / 截图 / 图标生成脚本
public/                 PWA 资源与 _redirects
wrangler.toml           Pages 项目与 D1 绑定
```

## 本地开发

```bash
npm install
cp .dev.vars.example .dev.vars    # 填入 JWT_SECRET / ADMIN_CODE / TEACHER_CODE
npx wrangler d1 migrations apply yixiao-ecard --local
npx wrangler pages dev -- npm run dev
```

## 部署

```bash
npm run build
npx wrangler pages deploy dist --project-name yixiao-ecard --branch main
```

数据库迁移需显式对远程执行：

```bash
npx wrangler d1 execute yixiao-ecard --remote --file migrations/<file>.sql
```

所需密钥（Pages 项目环境变量 / Secret）：`JWT_SECRET`、`ADMIN_CODE`、`TEACHER_CODE`。

## 版本

当前 `2.4.0`：多管理员与细粒度权限、M1 卡默认密钥兜底与卡号绑定核验。更新日志见站内「关于」页。

## 许可

内部教学使用。仓库不含任何真实学生数据或生产密钥。
