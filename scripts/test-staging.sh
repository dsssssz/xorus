#!/bin/bash
set -euo pipefail
umask 077
# Never read or forward deployed settings or .env credentials.
if [[ ${1-} != isolated ]]; then
  exec env -i PATH="$PATH" NODE_PATH="${NODE_PATH-}" CHROMIUM="${CHROMIUM-}" bash "$0" isolated
fi
root=$(mktemp -d)
export HOME="$root" STAGE_BIND=127.0.0.1 STAGE_HOST=localhost STAGE_PORT=18443 STAGE_API_PORT=18787
export STAGE_WEB="$PWD/.wbuild/stage-web" XORUS_DATA_DIR="$root/state" XORUS_BACKUP_DIR="$root/kv"
export XORUS_KUPOL_RULES_FILE="$root/rules" STAGE_KEY="$root/server.key" STAGE_CERT="$root/server.pem" STAGE_CLIENT_CA="$root/ca.pem"
export PAYMENTS_MODE=test XORUS_PILOT=1 XORUS_ALLOW_PUBLIC_REGISTRATION=0 DEMO_LOGIN=0 XORUS_MAIL_PROVIDER=off
api= proxy=
cleanup() {
  if [[ -n "$api" ]]; then kill "$api" 2>/dev/null || true; wait "$api" || true; fi
  if [[ -n "$proxy" ]]; then kill "$proxy" 2>/dev/null || true; wait "$proxy" || true; fi
  rm -rf -- "$root"
}
trap cleanup EXIT
mkdir "$root/state" "$root/kv" "$root/vault"
bun --no-env-file -e 'import {testRules} from "./scripts/test-feed"; console.log(JSON.stringify(testRules))' > "$root/rules"
bun --no-env-file scripts/build-stage.ts
for name in ca vault; do
  openssl req -new -x509 -nodes -newkey rsa:2048 -days 1 -subj "/CN=$name" -keyout "$root/$name.key" -out "$root/$name.pem" 2>/dev/null
done
for name in server buyer artist; do
  openssl req -new -nodes -newkey rsa:2048 -subj "/CN=$name" -keyout "$root/$name.key" -out "$root/$name.csr" 2>/dev/null
  if [[ "$name" == server ]]; then
    printf 'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n'
  else
    printf 'extendedKeyUsage=clientAuth\n'
  fi >"$root/ext"
  openssl x509 -req -days 1 -in "$root/$name.csr" -CA "$root/ca.pem" -CAkey "$root/ca.key" -CAcreateserial -extfile "$root/ext" -out "$root/$name.pem" 2>/dev/null
done
cfg=deploy/staging/Caddyfile
caddy validate --config "$cfg"
stage() { bun --no-env-file server/staging.ts "$@"; }
reject() { if "$@" >/dev/null 2>&1; then echo 'Expected refusal' >&2; exit 1; fi; }
reject stage check
export TEST_BUYER=$(openssl rand -hex 16) TEST_ARTIST=$(openssl rand -hex 16) TEST_OPERATOR=$(openssl rand -hex 16)
export TEST_TOTP=$(bun --no-env-file -e 'import {setupTotp} from "./worker/src/totp"; console.log(setupTotp("test").secret)')
for i in 1 2; do
  BOOT_BUYER="$TEST_BUYER" BOOT_ARTIST="$TEST_ARTIST" BOOT_OPERATOR="$TEST_OPERATOR" BOOT_TOTP="$TEST_TOTP" stage init
done
stage check
for flag in PAYMENTS_MODE=live PAY_SECRET_KEY=x ISOLATED_TEST=1 DEMO_LOGIN=1 XORUS_ALLOW_PUBLIC_REGISTRATION=1 XORUS_MAIL_PROVIDER=postbox STAGE_HOST=xoruswork.ru STAGE_BIND=0.0.0.0 STAGE_PORT=18444; do
  reject env "$flag" bun --no-env-file server/staging.ts check
done
start() {
  bun --no-env-file server/staging.ts serve &
  api=$!
  for i in {1..40}; do
    kill -0 "$api"
    if stage health 2>/dev/null; then return; fi
    sleep .1
  done
  exit 1
}
start
caddy run --config "$cfg" &
proxy=$!
url=https://localhost:18443
client() { curl --noproxy '*' -fsS --max-time 5 --cacert "$STAGE_CLIENT_CA" --cert "$root/buyer.pem" --key "$root/buyer.key" "$@"; }
client --retry 5 --retry-connrefused "$url/api/health" >/dev/null
kill -0 "$proxy"
reject curl --noproxy '*' --cacert "$STAGE_CLIENT_CA" --max-time 3 -fsS "$url/api/health"
reject client "$url/api/admin/backups"
reject client "$url/_rf/metrics"
reject client "$url/_rf/ready"
curl --noproxy '*' -fsS http://127.0.0.1:18787/_rf/metrics | python3 -c 'import sys,json; m=json.load(sys.stdin); assert m["ready"] and m["completed"]>0 and not m["failed"]'
reject client -H 'Origin: https://example.invalid' "$url/api/health"
bun --no-env-file scripts/test-stage-api.ts
timeout 65 node scripts/e2e-stage.mjs
archive() { python3 deploy/staging/archive.py "$@"; }
millis() { python3 -c 'import time;print(time.monotonic_ns()//1000000)'; }
backup_start=$(millis)
echo "start archive"
archive backup "$root/state" "$root/vault" "$root/vault.pem"
reject archive backup "$root/state" "$root/missing" "$root/vault.pem"
files=("$root"/vault/*.cms)
reject archive restore "${files[0]}" "$root/state" "$root/vault.key"
head -c 400 "${files[0]}" >"$root/broken"
cp "${files[0]}" "$root/corrupt"
python3 - "$root/corrupt" <<'PYTHON'
import sys
with open(sys.argv[1],"r+b") as f:
    f.seek(-1,2)
    byte=f.read(1)[0]
    f.seek(-1,2)
    f.write(bytes([byte ^ 1]))
PYTHON
reject archive restore "$root/corrupt" "$root/recovery" "$root/vault.key"
reject archive restore "$root/broken" "$root/recovery" "$root/vault.key"
restore_start=$(millis)
archive restore "${files[0]}" "$root/recovery" "$root/vault.key"
restore_ms=$(($(millis)-restore_start))
crash_at=$(millis)
kill -KILL "$api"
wait "$api" || true
api=
reject client "$url/api/health"
start
bun --no-env-file scripts/test-stage-api.ts restart
echo "RF crash through API and data checks ms $(($(millis)-crash_at)), snapshot age upper bound at crash ms $((crash_at-backup_start))"
kill "$api"
wait "$api"
api=
export XORUS_DATA_DIR="$root/recovery" XORUS_BACKUP_DIR="$root/empty-kv"
mkdir "$XORUS_BACKUP_DIR"
boot_at=$(millis)
start
bun --no-env-file scripts/test-stage-api.ts restored
echo "RF encrypted archive restore ms $restore_ms, clean boot and checks ms $(($(millis)-boot_at))"
client "$url/api/health" >/dev/null
timeout 65 node scripts/e2e-stage.mjs
echo 'PASS mTLS, isolated accounts, restart and encrypted recovery'
