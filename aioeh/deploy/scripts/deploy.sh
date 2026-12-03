#!/usr/bin/env bash
# Deploy with automatic rollback (run on the server, from the repository's deploy/ directory).
#
#   ./scripts/deploy.sh 1.4.0            backup → pull → start → health + smoke checks → keep, or roll back automatically
#   ./scripts/deploy.sh 1.4.0 --seed     also run the idempotent seed/upgrade step (new settings fields, permissions)
#   ./scripts/deploy.sh rollback         return to the previously deployed version
#
# Needs: docker compose v2, env/app.env, and DOMAIN, APEX_DOMAIN, ACME_EMAIL, REGISTRY exported (or set in ./.deploy.vars).
# Add COMPOSE_PROFILES=selfhosted-db,backup to .deploy.vars when MongoDB / backups run in this stack.
# Testing only: SKIP_PULL=1 (use local images), SMOKE_CURL_OPTS="-k --resolve …" (self-signed staging certs).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .deploy.vars ] && . ./.deploy.vars
STATE=.versions                 # one line per successful deploy (newest last)
touch "$STATE"
current=$(tail -n1 "$STATE" || true)
compose() { docker compose -f compose.yml "$@"; }

mode=deploy
if [ "${1:-}" = "rollback" ]; then
  target=$(tail -n2 "$STATE" | head -n1)
  if [ -z "$target" ] || [ "$target" = "$current" ]; then echo "No previous version recorded"; exit 1; fi
  echo "Rolling back $current → $target"
  mode=rollback
  set -- "$target"
fi
version="${1:?usage: deploy.sh <tag> [--seed] | rollback}"
export AIOEH_VERSION="$version"

read -ra CURL_OPTS <<< "${SMOKE_CURL_OPTS:-}"   # array: options are never glob-expanded
smoke() {
  local base="https://${DOMAIN}" code loc path i
  # Caddy has no health check and may still be obtaining a certificate: wait up to 60 s for the site to answer
  for i in $(seq 1 30); do
    code=$(curl "${CURL_OPTS[@]}" -s -o /dev/null -w '%{http_code}' --max-time 5 "$base/healthz" || true)
    [ "$code" = "200" ] && break
    sleep 2
  done
  for path in /healthz / /contact-us/ /product-hire/ /sitemap.xml /robots.txt; do
    code=$(curl "${CURL_OPTS[@]}" -s -o /dev/null -w '%{http_code}' --max-time 20 "$base$path" || echo 000)
    [ "$code" = "200" ] || { echo "smoke: $path → $code"; return 1; }
  done
  code=$(curl "${CURL_OPTS[@]}" -s -o /dev/null -w '%{http_code}' --max-time 20 "$base/admin/login/" || echo 000)
  [ "$code" = "200" ] || { echo "smoke: CMS → $code"; return 1; }
  code=$(curl "${CURL_OPTS[@]}" -s -o /dev/null -w '%{http_code}' --max-time 20 "$base/api/v1/public/payments/config" || echo 000)
  [ "$code" = "200" ] || { echo "smoke: API → $code"; return 1; }
  # legacy URLs must still redirect in one hop (SEO)
  loc=$(curl "${CURL_OPTS[@]}" -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 20 "$base/about/" || true)
  [ "$loc" = "301 $base/about-us/" ] || { echo "smoke: legacy redirect → $loc"; return 1; }
}

if [ "$mode" = deploy ] && compose config --services | grep -qx backup; then
  echo "== pre-deploy backup"
  compose run --rm --entrypoint /usr/local/bin/backup.sh backup || { echo "Backup failed — deploy aborted (nothing changed)"; exit 1; }
fi
echo "== pulling $version"
[ -n "${SKIP_PULL:-}" ] || compose pull app
if [ "${2:-}" = "--seed" ]; then
  echo "== seed / upgrade step"
  compose run --rm --no-deps app node src/server/seed.js
fi
echo "== starting $version"
if compose up -d --wait --wait-timeout 180 app caddy && smoke; then
  if [ "$mode" = deploy ]; then echo "$version" >> "$STATE"; else sed -i '$d' "$STATE"; fi
  echo "== live: $version"
  exit 0
fi
echo "== $version FAILED (containers unhealthy or smoke checks failed)"
if [ "$mode" = deploy ] && [ -n "$current" ] && [ "$current" != "$version" ]; then
  echo "== automatic rollback to $current"
  AIOEH_VERSION="$current" compose up -d --wait --wait-timeout 180 app caddy
  if smoke; then echo "== rolled back to $current"; else echo "!! rollback smoke checks failed too — investigate immediately"; fi
fi
exit 1
