#!/usr/bin/env bash
BASE="https://yixiao-ecard.pages.dev"
PW="8649344274"
P=0; T=0
ck(){ T=$((T+1)); if [ "$2" = "1" ]; then P=$((P+1)); echo "PASS $1"; else echo "FAIL $1 :: $3"; fi; }
# 从 JSON 取 data.<field>（简单 key）
jf(){ node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const k=process.argv[1];const v=JSON.parse(s);let cur=v;for(const p of k.split("."))cur=cur?.[p];process.stdout.write(cur==null?"":(typeof cur==="object"?JSON.stringify(cur):String(cur)))}catch(e){process.stdout.write("")}})' "$1"; }

echo "=== e 卡通端到端 ==="
# 1 登录
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d "{\"studentId\":\"admin\",\"password\":\"$PW\",\"role\":\"admin\"}")
AT=$(echo "$R" | jf data.token)
ck "管理员登录" "$([ -n "$AT" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

SID="T$(date +%s | tail -c 9)"
# 2 新增学生
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X POST "$BASE/api/students" -H 'Content-Type: application/json' -H "Authorization: Bearer $AT" -d "{\"studentId\":\"$SID\",\"name\":\"ce shi\",\"gender\":\"M\",\"className\":\"class1\",\"phone\":\"13800000000\"}")
STUID=$(echo "$R" | jf data.id)
ck "新增学生" "$([ -n "$STUID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 3 创建活动
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X POST "$BASE/api/activities" -H 'Content-Type: application/json' -H "Authorization: Bearer $AT" -d '{"title":"test act","subject":"IT","teacher":"admin","location":"lab","deviceTypes":["laptop"],"quota":10,"deadlineAt":1790000000000,"startAt":1790100000000}')
ACTID=$(echo "$R" | jf data.id)
ck "创建活动" "$([ -n "$ACTID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 4 学生登录
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d "{\"studentId\":\"$SID\",\"password\":\"student123\",\"role\":\"student\"}")
ST=$(echo "$R" | jf data.token)
STUID2=$(echo "$R" | jf data.user.id)
ck "学生登录建号" "$([ -n "$ST" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 5 提交申请
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X POST "$BASE/api/applications" -H 'Content-Type: application/json' -H "Authorization: Bearer $ST" -d "{\"type\":\"activity\",\"activityId\":\"$ACTID\",\"name\":\"ce shi\",\"className\":\"class1\",\"phone\":\"13800000000\",\"devices\":[{\"type\":\"laptop\",\"brand\":\"lenovo\",\"sn\":\"SN1\"}],\"consent\":{\"required\":true,\"agreed\":true,\"parentName\":\"parent\",\"parentPhone\":\"13900000000\"},\"reason\":\"e2e\"}")
APPID=$(echo "$R" | jf data.id)
ck "学生提交申报" "$([ -n "$APPID" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 6 审批
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X PUT "$BASE/api/applications/$APPID" -H 'Content-Type: application/json' -H "Authorization: Bearer $AT" -d '{"status":"approved","reviewNote":"ok"}')
CERT=$(echo "$R" | jf data.certNo)
ck "审批通过" "$([ -n "$CERT" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 7 核验
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 "$BASE/api/verify?certNo=$CERT")
V=$(echo "$R" | jf data.valid)
ck "二维码核验" "$([ "$V" = "true" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 8 无效凭证
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 "$BASE/api/verify?certNo=DZINVALID0000")
V2=$(echo "$R" | jf data.valid)
ck "无效凭证拒绝" "$([ "$V2" = "false" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 9 账号总览
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 "$BASE/api/accounts" -H "Authorization: Bearer $AT")
N=$(echo "$R" | jf data.length)
ck "账号总览" "$([ -n "$N" ] && [ "$N" -gt 0 ] && echo 1 || echo 0)" "共 $N 账号"

# 10 删除用户
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 -X DELETE "$BASE/api/accounts/$STUID2" -H "Authorization: Bearer $AT")
D=$(echo "$R" | jf data.deleted)
ck "删除用户" "$([ "$D" = "true" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 11 删除后不可用
R=$(curl -s --retry 3 --retry-connrefused --max-time 45 "$BASE/api/auth/me" -H "Authorization: Bearer $ST")
U=$(echo "$R" | jf data.user)
ck "删除后不可用" "$([ "$U" = "null" ] || [ -z "$U" ] && echo 1 || echo 0)" "$(echo "$R" | head -c 120)"

# 清理
[ -n "$ACTID" ] && curl -s --retry 3 --retry-connrefused --max-time 45 -X DELETE "$BASE/api/activities/$ACTID" -H "Authorization: Bearer $AT" >/dev/null
[ -n "$STUID" ] && curl -s --retry 3 --retry-connrefused --max-time 45 -X DELETE "$BASE/api/students/$STUID" -H "Authorization: Bearer $AT" >/dev/null
echo "已清理测试数据"
echo ""
echo "结果：$P/$T 通过"
