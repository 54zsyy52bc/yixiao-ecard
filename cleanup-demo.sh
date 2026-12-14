#!/usr/bin/env bash
# 清理演示数据：删除全部申请、活动、学生账号（含名册）、教职工，只留系统管理员
set -u
BASE="https://yixiao-ecard.pages.dev"
C="curl -s --retry 2 --retry-connrefused --max-time 40"
J() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const v=process.argv[1].split(".").reduce((a,k)=>a&&a[k],j);process.stdout.write(v==null?"":String(v))}catch(e){process.stdout.write("")}})' "$1"; }
LIST() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const arr=Array.isArray(j.data)?j.data:(j.data&&j.data.rows)||[];console.log(arr.map(r=>r.id).join(" "))}catch(e){console.log("")}})' ; }

AT=$($C -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" \
  -d '{"studentId":"admin","password":"8649344274","role":"admin"}' | J data.token)
echo "admin token: ${#AT}"
[ -z "$AT" ] && { echo "登录失败，终止"; exit 1; }

echo "== 删除申请 =="
for id in $($C "$BASE/api/applications" -H "Authorization: Bearer $AT" | LIST); do
  code=$($C -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/applications/$id" -H "Authorization: Bearer $AT")
  echo "  application $id -> $code"
done

echo "== 删除活动 =="
for id in $($C "$BASE/api/activities" | LIST); do
  code=$($C -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/activities/$id" -H "Authorization: Bearer $AT")
  echo "  activity $id -> $code"
done

echo "== 删除学生账号 =="
$C "$BASE/api/accounts" -H "Authorization: Bearer $AT" | node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{
  const j=JSON.parse(s);(j.data||[]).filter(a=>a.role!=="admin").forEach(a=>console.log(a.id));
}catch(e){}})' | while read -r id; do
  [ -z "$id" ] && continue
  code=$($C -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/accounts/$id" -H "Authorization: Bearer $AT")
  echo "  account $id -> $code"
done

echo "== 删除教职工 =="
for id in $($C "$BASE/api/staff?pageSize=100" -H "Authorization: Bearer $AT" | LIST); do
  code=$($C -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/staff/$id" -H "Authorization: Bearer $AT")
  echo "  staff $id -> $code"
done

echo "== 清理后统计 =="
$C "$BASE/api/activities" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log("活动:",(JSON.parse(s).data||[]).length)}catch(e){console.log("活动: 解析失败")}})'
$C "$BASE/api/accounts" -H "Authorization: Bearer $AT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const d=JSON.parse(s).data||[];console.log("账号:",d.length,"->",d.map(x=>x.name+"/"+x.studentId).join(", "))}catch(e){console.log("账号: 解析失败")}})'
$C "$BASE/api/applications" -H "Authorization: Bearer $AT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log("申请:",(JSON.parse(s).data||[]).length)}catch(e){console.log("申请: 解析失败")}})'
