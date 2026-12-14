#!/usr/bin/env bash
set -u
BASE="https://yixiao-ecard.pages.dev"
ADMIN_PW="8649344274"
PASS=0; TOTAL=0
check() { TOTAL=$((TOTAL+1)); if [ "$2" = "1" ]; then PASS=$((PASS+1)); echo "✓ $1"; else echo "✗ $1  (${3:-}})"; fi }

# 调 API：$1=method $2=path $3=body(可空) $4=token(可空)
api() {
  local m="$1" p="$2" b="${3:-}" t="${4:-}"
  local args=(-s --max-time 30 -X "$m" "$BASE/api/$p" -H "Content-Type: application/json")
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ -n "$b" ] && args+=(-d "$b")
  curl "${args[@]}"
}
jget() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(eval("j."+process.argv[1])??"")}catch(e){process.stdout.write("")}})' "$1"; }

echo "=== 端到端测试 ==="

# 1 管理员登录
R=$(api POST auth/login '{"studentId":"admin","password":"'"$ADMIN_PW"'","role":"admin"}')
AT=$(echo "$R" | jget 'data.token')
check "管理员登录" "$([ -n "$AT" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 2 新增学生
SID="T$(date +%s | tail -c 9)"
R=$(api POST students '{"studentId":"'"$SID"'","name":"测试同学","gender":"男","className":"高一(1)班","phone":"13800000000"}' "$AT")
STUID=$(echo "$R" | jget 'data.id')
check "管理员新增学生" "$([ -n "$STUID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 3 创建活动
R=$(api POST activities '{"title":"测试活动","subject":"信息技术","teacher":"系统管理员","location":"机房","deviceTypes":["笔记本电脑"],"quota":10,"deadlineAt":1790000000000,"startAt":1790100000000}' "$AT")
ACTID=$(echo "$R" | jget 'data.id')
check "管理员创建活动" "$([ -n "$ACTID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 4 学生登录
R=$(api POST auth/login '{"studentId":"'"$SID"'","password":"student123","role":"student"}')
ST=$(echo "$R" | jget 'data.token')
STUSERID=$(echo "$R" | jget 'data.user.id')
check "学生登录并自动建号" "$([ -n "$ST" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 5 学生提交申请
R=$(api POST applications '{"type":"activity","activityId":"'"$ACTID"'","name":"测试同学","className":"高一(1)班","phone":"13800000000","devices":[{"type":"笔记本电脑","brand":"联想","model":"T480","sn":"SN123"}],"consent":{"required":true,"agreed":true,"parentName":"测试家长","parentPhone":"13900000000"},"reason":"端到端测试"}' "$ST")
APPID=$(echo "$R" | jget 'data.id')
check "学生提交设备申报" "$([ -n "$APPID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 6 审批通过
R=$(api PUT "applications/$APPID" '{"status":"approved","reviewNote":"测试通过"}' "$AT")
CERT=$(echo "$R" | jget 'data.certNo')
check "管理员审批通过" "$([ -n "$CERT" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 7 二维码核验
R=$(api GET "verify?certNo=$CERT")
VALID=$(echo "$R" | jget 'data.valid')
check "二维码凭证核验" "$([ "$VALID" = "true" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 150)"

# 8 无效凭证
R=$(api GET "verify?certNo=DZINVALID0000")
VALID2=$(echo "$R" | jget 'data.valid')
check "无效凭证被拒绝" "$([ "$VALID2" = "false" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 9 账号总览
R=$(api GET accounts "" "$AT")
ACCS=$(echo "$R" | jget 'data.length')
check "账号总览" "$([ -n "$ACCS" ] && [ "$ACCS" -gt 0 ] && echo 1 || echo 0)" "共 $ACCS 个账号"

# 10 删除用户
R=$(api DELETE "accounts/$STUSERID" "" "$AT")
DELETED=$(echo "$R" | jget 'data.deleted')
check "管理员删除用户" "$([ "$DELETED" = "true" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 100)"

# 11 删除后账号不可用
R=$(api GET auth/me "" "$ST")
NULLUSER=$(echo "$R" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(j.data&&j.data.user?"has":"null")}catch(e){process.stdout.write("err")}})')
check "删除后账号不可用" "$([ "$NULLUSER" = "null" ] && echo 1 || echo 0)" "$NULLUSER"

# 清理
[ -n "$ACTID" ] && api DELETE "activities/$ACTID" "" "$AT" >/dev/null
[ -n "$STUID" ] && api DELETE "students/$STUID" "" "$AT" >/dev/null
echo "已清理测试数据"

echo ""
echo "结果：$PASS/$TOTAL 通过"
[ "$PASS" -eq "$TOTAL" ]
