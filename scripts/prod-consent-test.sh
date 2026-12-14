#!/usr/bin/env bash
# 线上验收：活动 → 学生报名（手机）→ 生成同意书 → 审批门禁 → 签署 → 通过 → 清理
set -u
BASE="https://yixiao-ecard.pages.dev"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/tmp-prod"
mkdir -p "$DIR"
PW_ADMIN="${ADMIN_PW:-8649344274}"

req() { # method path token outfile [body]
  local m="$1" p="$2" t="$3" out="$4" body="${5:-}"
  local args=(-sS --max-time 90 --retry 2 --retry-all-errors --retry-delay 2 -X "$m" "$BASE$p" -o "$DIR/$out" -w '%{http_code}')
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ -n "$body" ] && args+=(-H 'Content-Type: application/json' -d "$body")
  local code
  code=$(curl "${args[@]}" 2>/dev/null) || code="000"
  echo "$code"
}

jget() { # file dot.path
  local file="$1" key="$2" win
  win=$(cygpath -w "$file" 2>/dev/null || echo "$file")
  node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));let v=d;for(const k of process.argv[2].split("."))v=v==null?undefined:v[k];console.log(v==null?"":(typeof v==="object"?JSON.stringify(v):v))' "$win" "$key" 2>/dev/null
}

jlist() { # file  -> 用 node 表达式过滤，见调用处
  local file="$1" expr="$2" win
  win=$(cygpath -w "$file" 2>/dev/null || echo "$file")
  node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));const out=eval(process.argv[2]);console.log(Array.isArray(out)?out.join(" "):out)' "$win" "$expr" 2>/dev/null
}

step() { echo "== $1"; }
fail() { echo "!! $1"; exit 1; }

step "管理员登录"
c=$(req POST /api/auth/login "" login.json "{\"studentId\":\"admin\",\"password\":\"$PW_ADMIN\",\"role\":\"admin\"}")
[ "$c" = "200" ] || fail "login $c"
AT=$(jget "$DIR/login.json" data.token)
[ -n "$AT" ] || fail "token 解析失败：$(cat "$DIR/login.json")"
echo "  token ok"

step "清理上次遗留的 T9 数据"
req GET /api/activities "" acts.json >/dev/null
OLD=$(jlist "$DIR/acts.json" '(d.data||[]).filter(a=>String(a.title||"").startsWith("T9")).map(a=>a.id)')
for id in $OLD; do echo "  delete old activity $id"; req DELETE "/api/activities/$id" "$AT" /dev/null >/dev/null; done
req GET "/api/students?keyword=T9101&pageSize=5" "$AT" sturow.json >/dev/null
OLDSTU=$(jlist "$DIR/sturow.json" '((d.data&&d.data.rows)||[]).map(r=>r.id)')
for id in $OLDSTU; do echo "  delete old student row $id"; req DELETE "/api/accounts/$id" "$AT" /dev/null >/dev/null; done

step "创建测试活动（要求同意书 + 手机/相机）"
NOW=$(node -e 'console.log(Date.now())')
END=$(node -e 'console.log(Date.now()+259200000)')
c=$(req POST /api/activities "$AT" act.json "{\"title\":\"T9 同意书流程自检\",\"subject\":\"摄影\",\"teacher\":\"测试教师\",\"location\":\"测试场地\",\"startAt\":$NOW,\"endAt\":$END,\"deadlineAt\":$END,\"quota\":10,\"deviceTypes\":\"手机、相机\",\"consentRequired\":1,\"summary\":\"自动化验收用，稍后删除\"}")
[ "$c" = "200" ] || fail "create activity $c: $(cat "$DIR/act.json")"
ACT=$(jget "$DIR/act.json" data.id)
[ -n "$ACT" ] || fail "活动 id 解析失败"
echo "  activity=$ACT deviceTypes=$(jget "$DIR/act.json" data.deviceTypes) consentRequired=$(jget "$DIR/act.json" data.consentRequired)"

step "批量导入测试学生 T9101"
c=$(req POST /api/batch "$AT" batch.json '{"table":"students","rows":[{"studentId":"T9101","name":"T9测试丙","gender":"男","className":"测试班"}],"mode":"skip","initialPassword":"test123456"}')
[ "$c" = "200" ] || fail "batch $c"
echo "  $(cat "$DIR/batch.json")"

step "学生登录"
c=$(req POST /api/auth/login "" stu.json '{"studentId":"T9101","password":"test123456","role":"student"}')
[ "$c" = "200" ] || fail "student login $c: $(cat "$DIR/stu.json")"
ST=$(jget "$DIR/stu.json" data.token)
SUID=$(jget "$DIR/stu.json" data.user.id)
[ -n "$ST" ] || fail "学生 token 为空"
echo "  user=$SUID"

step "学生提交申请（手机，未勾选同意书）"
c=$(req POST /api/applications "$ST" app.json "{\"type\":\"activity\",\"activityId\":\"$ACT\",\"name\":\"T9测试丙\",\"className\":\"测试班\",\"phone\":\"13000000001\",\"devices\":[{\"type\":\"手机\",\"brand\":\"Apple\",\"model\":\"iPhone 13\",\"sn\":\"T9SN\"}],\"reason\":\"验收\",\"consent\":{\"agreed\":false}}")
[ "$c" = "200" ] || fail "apply $c: $(cat "$DIR/app.json")"
APP=$(jget "$DIR/app.json" data.id)
echo "  app=$APP consentRequired=$(jget "$DIR/app.json" data.consentRequired)"

step "公开同意书接口（未登录）"
c=$(req GET "/api/consent/$APP" "" consent.json)
[ "$c" = "200" ] || fail "consent $c: $(cat "$DIR/consent.json")"
echo "  name=$(jget "$DIR/consent.json" data.name) activity=$(jget "$DIR/consent.json" data.activityTitle) consentRequired=$(jget "$DIR/consent.json" data.consentRequired) specialDept=$(jget "$DIR/consent.json" data.specialDept)"

step "审批未签署 → 应被拒绝"
c=$(req PUT "/api/applications/$APP" "$AT" approve1.json '{"status":"approved"}')
echo "  http=$c $(cat "$DIR/approve1.json")"
[ "$c" = "400" ] || fail "未签署竟能通过审批"

step "登记家长已签署"
c=$(req PUT "/api/applications/$APP/consent" "$AT" sign.json '{"agreed":true,"parentName":"T9家长","parentPhone":"13000000002","method":"纸质同意书"}')
[ "$c" = "200" ] || fail "sign $c: $(cat "$DIR/sign.json")"
echo "  consentAgreed=$(jget "$DIR/sign.json" data.consentAgreed) signedText=$(jget "$DIR/sign.json" data.consentSignedText)"

step "再次审批 → 应通过并出证"
c=$(req PUT "/api/applications/$APP" "$AT" approve2.json '{"status":"approved","reviewNote":"验收通过"}')
[ "$c" = "200" ] || fail "approve $c: $(cat "$DIR/approve2.json")"
CERT=$(jget "$DIR/approve2.json" data.certNo)
echo "  certNo=$CERT"

step "门岗核验"
c=$(req GET "/api/verify?certNo=$CERT" "" verify.json)
[ "$c" = "200" ] || fail "verify $c"
echo "  valid=$(jget "$DIR/verify.json" data.valid) consentAgreed=$(jget "$DIR/verify.json" data.consentAgreed)"

step "清理测试数据"
req DELETE "/api/applications/$APP" "$AT" del-app.json >/dev/null
req DELETE "/api/accounts/$SUID" "$AT" del-stu.json >/dev/null
req DELETE "/api/activities/$ACT" "$AT" del-act.json >/dev/null
echo "  done"
