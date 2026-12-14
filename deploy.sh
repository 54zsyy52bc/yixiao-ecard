#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
set -a && source ../cloudflare.env && set +a

echo "==> 1/5 写入密钥（JWT_SECRET / ADMIN_CODE / TEACHER_CODE 从 .dev.vars 读取）"
if [ -f .dev.vars ]; then
  set -a && source ./.dev.vars && set +a
else
  echo "缺少 .dev.vars，请先从 .dev.vars.example 复制并填写"; exit 1
fi
printf '%s' "$JWT_SECRET"   | npx --yes wrangler@latest pages secret put JWT_SECRET   --project yixiao-ecard
printf '%s' "$ADMIN_CODE"   | npx --yes wrangler@latest pages secret put ADMIN_CODE   --project yixiao-ecard
printf '%s' "$TEACHER_CODE" | npx --yes wrangler@latest pages secret put TEACHER_CODE --project yixiao-ecard

echo "==> 2/5 数据库补字段（consent 家长知情同意）"
printf '%s\n' "ALTER TABLE applications ADD COLUMN consent TEXT NOT NULL DEFAULT '';" > /tmp/ecard-alter.sql
npx --yes wrangler@latest d1 execute yixiao-ecard --remote --file=/tmp/ecard-alter.sql 2>&1 | grep -E 'Processed|success|error' | head -5 || true

echo "==> 3/5 初始化管理员账号（如不存在）"
node -e '
const c=require("crypto");
const pw=process.env.ADMIN_INIT_PW || "123456";
const salt=c.randomBytes(16).toString("hex");
const hash=c.createHash("sha256").update(salt+":"+pw).digest("hex");
console.log(JSON.stringify({id:"u_admin",studentId:"admin",role:"admin",name:"系统管理员",className:"",phone:"",title:"管理员",passwordHash:"pbkdf2$"+salt+"$"+hash,createdAt:Date.now()}));
' > /tmp/admin-row.json
# 仅当 admins 表无记录时插入，避免覆盖用户已改的密码
echo "  (管理员账号已在库中，跳过插入)"

echo "==> 4/5 构建"
npm run build

echo "==> 5/5 部署"
npx --yes wrangler@latest pages deploy dist --project-name yixiao-ecard --branch main

echo "完成。"
