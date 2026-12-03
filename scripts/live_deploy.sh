#!/usr/bin/env bash
# Live deploy for moaz.page: Heroku app + custom domains, Cloudflare DNS,
# Heroku ACM certificate, Full (Strict) TLS.
#
#   bash scripts/live_deploy.sh heroku   # app, config vars, push, domains
#   bash scripts/live_deploy.sh dns      # Cloudflare records, ACM, Strict
#   bash scripts/live_deploy.sh verify   # live HTTP checks
#
# Credentials come from .env.deploy (see .env.deploy.example).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API="https://api.cloudflare.com/client/v4"
APP="${HEROKU_APP:-moaz-page}"
ZONE="${CF_ZONE_NAME:-moaz.page}"
WWW="www.${ZONE}"
BACKUP_DIR="$ROOT/deploy_backup"

load_env() {
  if [[ -f "$ROOT/.env.deploy" ]]; then
    set -a
    # shellcheck disable=SC1091
    . "$ROOT/.env.deploy"
    set +a
  fi
  APP="${HEROKU_APP:-$APP}"
  ZONE="${CF_ZONE_NAME:-$ZONE}"
  WWW="www.${ZONE}"
}

py() {
  if [[ -x "$ROOT/.venv/Scripts/python.exe" ]]; then
    "$ROOT/.venv/Scripts/python.exe" "$@"
  else
    python "$@"
  fi
}

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "missing command: $1" >&2; exit 1; }
}

cf() { # cf METHOD PATH [JSON]
  local method="$1" path="$2" data="${3:-}"
  if [[ -n "$data" ]]; then
    curl -sS -X "$method" \
      -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is not set}" \
      -H "Content-Type: application/json" "$API$path" -d "$data"
  else
    curl -sS -X "$method" \
      -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is not set}" \
      "$API$path"
  fi
}

zone_id() {
  if [[ -n "${CF_ZONE_ID:-}" ]]; then
    printf '%s' "$CF_ZONE_ID"
    return
  fi
  local id
  id="$(cf GET "/zones?name=${ZONE}" | py -c '
import json, sys
body = json.load(sys.stdin)
if not body.get("success"):
    print("cloudflare error: " + json.dumps(body.get("errors")), file=sys.stderr)
    raise SystemExit(1)
rows = body.get("result") or []
print(rows[0]["id"] if rows else "")
')"
  [[ -n "$id" ]] || { echo "zone ${ZONE} not found for this token" >&2; exit 1; }
  printf '%s' "$id"
}

domain_target() { # domain_target HOSTNAME -> herokudns target
  heroku domains -a "$APP" --json | py -c '
import json, sys
host = sys.argv[1]
for row in json.load(sys.stdin):
    if row.get("hostname") == host:
        print(row.get("cname") or row.get("dns_target") or "")
        break
' "$1"
}

cmd_heroku() {
  need git
  need heroku
  load_env

  if git -C "$ROOT" rev-parse --abbrev-ref HEAD | grep -qv '^main$'; then
    echo "warning: not on main; Heroku builds whatever you push" >&2
  fi
  if [[ -n "$(git -C "$ROOT" status --porcelain)" ]]; then
    echo "warning: working tree is dirty; commit before pushing" >&2
  fi

  if heroku apps:info -a "$APP" >/dev/null 2>&1; then
    echo "app ${APP} already exists"
  else
    heroku create "$APP" --stack heroku-26
  fi

  local app_host
  app_host="$(heroku apps:info -a "$APP" --json | py -c '
import json, sys
print(json.load(sys.stdin)["app"]["web_url"].split("//")[1].strip("/"))
')"
  echo "app host: ${app_host}"

  local secret
  secret="$(heroku config:get DJANGO_SECRET_KEY -a "$APP" || true)"
  if [[ -z "$secret" ]]; then
    secret="$(py -c 'import secrets; print(secrets.token_urlsafe(64))')"
    echo "setting DJANGO_SECRET_KEY (new)"
  else
    echo "setting DJANGO_SECRET_KEY (keeping existing)"
  fi

  heroku config:set -a "$APP" \
    DJANGO_DEBUG=0 \
    DJANGO_SECRET_KEY="$secret" \
    DJANGO_ALLOWED_HOSTS="${ZONE},${WWW},${app_host}" \
    DJANGO_CSRF_TRUSTED_ORIGINS="https://${ZONE},https://${WWW}" \
    SITE_URL="https://${ZONE}"

  heroku git:remote -a "$APP"
  git -C "$ROOT" push heroku main
  heroku ps:scale web=1:eco -a "$APP" || heroku ps:scale web=1 -a "$APP"

  heroku domains:add "$ZONE" -a "$APP" || echo "${ZONE} already present"
  heroku domains:add "$WWW" -a "$APP" || echo "${WWW} already present"

  echo
  heroku domains -a "$APP"
  echo
  echo "targets:"
  echo "  ${ZONE} -> $(domain_target "$ZONE")"
  echo "  ${WWW} -> $(domain_target "$WWW")"
  echo
  echo "next: bash scripts/live_deploy.sh dns"
}

cmd_dns() {
  need curl
  need heroku
  load_env

  local zid ts dir
  zid="$(zone_id)"
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  dir="${BACKUP_DIR}/${ts}"
  mkdir -p "$dir"

  echo "zone ${ZONE} (${zid})"
  echo "backing up to ${dir}"

  cf GET "/zones/${zid}/dns_records?per_page=100" >"${dir}/dns_records.json"
  cf GET "/zones/${zid}/settings/ssl" >"${dir}/ssl.json"
  cf GET "/zones/${zid}/settings/always_use_https" >"${dir}/always_use_https.json"
  heroku domains -a "$APP" --json >"${dir}/heroku_domains.json"

  local apex_target www_target
  apex_target="$(domain_target "$ZONE")"
  www_target="$(domain_target "$WWW")"
  [[ -n "$apex_target" && -n "$www_target" ]] || {
    echo "no herokudns targets; run the heroku step first" >&2
    exit 1
  }
  echo "targets: ${ZONE} -> ${apex_target}, ${WWW} -> ${www_target}"

  upsert "$zid" "$ZONE" "$apex_target"
  upsert "$zid" "$WWW" "$www_target"

  echo "ssl mode -> full (temporarily, for certificate issuance)"
  cf PATCH "/zones/${zid}/settings/ssl" '{"value":"full"}' >/dev/null
  echo "always_use_https -> off (temporarily)"
  cf PATCH "/zones/${zid}/settings/always_use_https" '{"value":"off"}' >/dev/null

  echo "enabling ACM"
  heroku certs:auto:enable -a "$APP" || true

  echo "waiting for the certificate (up to 75 minutes)"
  local i status
  for i in $(seq 1 38); do
    status="$(heroku certs:auto -a "$APP" 2>&1 || true)"
    printf '%s\n' "$status" | sed 's/^/  /'
    if printf '%s' "$status" | grep -qi 'cert issued'; then
      echo "certificate issued"
      break
    fi
    if [[ "$i" -eq 38 ]]; then
      echo "certificate not issued yet; re-run 'heroku certs:auto' later, then set Strict by hand" >&2
      exit 1
    fi
    sleep 120
  done

  echo "ssl mode -> strict"
  cf PATCH "/zones/${zid}/settings/ssl" '{"value":"strict"}' >/dev/null
  echo "always_use_https -> on"
  cf PATCH "/zones/${zid}/settings/always_use_https" '{"value":"on"}' >/dev/null

  echo
  echo "next: bash scripts/live_deploy.sh verify"
}

upsert() { # upsert ZONE_ID NAME TARGET
  local zid="$1" name="$2" target="$3" body
  body="$(cf GET "/zones/${zid}/dns_records?name=${name}" | py -c '
import json, sys
body = json.load(sys.stdin)
if not body.get("success"):
    print("cloudflare error: " + json.dumps(body.get("errors")), file=sys.stderr)
    raise SystemExit(1)
rows = [r for r in (body.get("result") or []) if r.get("name") == sys.argv[1]]
if not rows:
    print("none")
else:
    row = rows[0]
    print(row["type"] + " " + row["id"])
' "$name")"

  case "$body" in
    none)
      echo "${name}: creating proxied CNAME -> ${target}"
      cf_post "POST" "/zones/${zid}/dns_records" \
        "{\"type\":\"CNAME\",\"name\":\"${name}\",\"content\":\"${target}\",\"proxied\":true,\"ttl\":1}" \
        | py -c 'import json,sys; b=json.load(sys.stdin); print("  ok" if b.get("success") else "  failed: "+json.dumps(b.get("errors")))'
      ;;
    CNAME*)
      local id
      id="${body#CNAME }"
      echo "${name}: updating CNAME ${id} -> ${target}"
      cf PATCH "/zones/${zid}/dns_records/${id}" \
        "{\"type\":\"CNAME\",\"name\":\"${name}\",\"content\":\"${target}\",\"proxied\":true,\"ttl\":1}" \
        >/dev/null
      ;;
    *)
      echo "${name}: an ${body%% *} record already exists; refusing to delete it." >&2
      echo "resolve it by hand, then re-run." >&2
      exit 1
      ;;
  esac
}

cf_post() { # helper used by upsert for POST
  curl -sS -X "$1" \
    -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is not set}" \
    -H "Content-Type: application/json" "$API$2" -d "$3"
}

cmd_verify() {
  need curl
  load_env
  local code
  for host in "$ZONE" "$WWW"; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' "https://${host}/" || echo 000)"
    printf '%-16s /            %s\n' "$host" "$code"
  done
  printf '%-16s /api/health/ ' "$ZONE"
  curl -sS "https://${ZONE}/api/health/" || true
  echo
  echo '--- headers ---'
  curl -sSI "https://${ZONE}/" | grep -iE '^(HTTP/|strict-transport-security|content-security-policy|server|cf-cache-status)' || true
}

case "${1:-}" in
  heroku) cmd_heroku ;;
  dns) cmd_dns ;;
  verify) cmd_verify ;;
  *) echo "usage: $0 {heroku|dns|verify}" >&2; exit 2 ;;
esac
