#!/usr/bin/env bash
# 线上验收：相机等特种设备必须填写摄影部凭证
set -u
BASE="https://yixiao-ecard.pages.dev"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/tmp-prod"; mkdir -p "$DIR"
PW_ADMIN="${ADMIN_PW:-8649344274}"

req() { local m="$1" p="$2" t="$3" out="$4" body="${5:-}"
  local args=(-sS --max-time 90 --retry 2 --retry-all-errors --retry-delay 2 -X "$m" "$BASE$p" -o "$DIR/$out" -w '%{http_code}')
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ -n "$body" ] && args+=(-H 'Content-Type: application/json' -d "$body")
  local code; code=$(curl "${args[@]}" 2>/dev/null) || code="000"; echo "$code"; }
jget() { local win; win=$(cygpath -w "$1" 2>/dev/null || echo "$1")
  node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));let v=d;for(const k of process.argv[2].split("."))v=v==null?undefined:v[k];console.log(v==null?"":(typeof v==="object"?JSON.stringify(v):v))' "$win" "$2" 2>/dev/null; }

echo "== login"
c=$(req POST /api/auth/login "" l.json "{\"studentId\":\"admin\",\"password\":\"$PW_ADMIN\",\"role\":\"admin\"}")
[ "$c" = 200 ] || exit 1
AT=$(jget "$DIR/l.json" data.token); echo "  $c token ${#AT}"

echo "== batch student"
req POST /api/batch "$AT" b.json '{"table":"students","rows":[{"studentId":"T9102","name":"T9测试丁","className":"测试班"}],"mode":"skip","initialPassword":"test123456"}' >/dev/null
echo "== student login"
c=$(req POST /api/auth/login "" s.json '{"studentId":"T9102","password":"test123456","role":"student"}')
[ "$c" = 200 ] || { cat "$DIR/s.json"; exit 1; }
ST=$(jget "$DIR/s.json" data.token); SU=$(jget "$DIR/s.json" data.user.id); echo "  user=$SU"

echo "== 相机无凭证 → 期望 400"
c=$(req POST /api/applications "$ST" a1.json '{"type":"self","name":"T9测试丁","className":"测试班","devices":[{"type":"相机","brand":"Sony","model":"A7","sn":"X1"}],"reason":"验收"}')
echo "  http=$c $(cat "$DIR/a1.json")"
[ "$c" = "400" ] || echo "  !! 未拦截"

echo "== 相机有凭证 → 期望 200"
c=$(req POST /api/applications "$ST" a2.json '{"type":"self","name":"T9测试丁","className":"测试班","devices":[{"type":"相机","brand":"Sony","model":"A7","sn":"X1","proof":"SY-2026-999"}],"reason":"验收"}')
echo "  http=$c consentRequired=$(jget "$DIR/a2.json" data.consentRequired) specialText=$(jget "$DIR/a2.json" data.specialText)"
APP=$(jget "$DIR/a2.json" data.id)

echo "== cleanup"
[ -n "$APP" ] && req DELETE "/api/applications/$APP" "$AT" d1.json >/dev/null
req DELETE "/api/accounts/$SU" "$AT" d2.json >/dev/null
echo "  done"
