#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_FILE="${ROOT_DIR}/backend/wrangler.toml"
REQUIRED_FRONTEND_ORIGIN="${REQUIRED_FRONTEND_ORIGIN:-https://agentbox-app.pages.dev}"

if [[ ! -f "${WRANGLER_FILE}" ]]; then
  echo "❌ Missing file: ${WRANGLER_FILE}"
  exit 1
fi

PROD_VARS_BLOCK="$(awk '
  /^\[vars\]/ { in_vars=1; next }
  /^\[/ { if (in_vars) exit }
  in_vars { print }
' "${WRANGLER_FILE}")"

if [[ -z "${PROD_VARS_BLOCK}" ]]; then
  echo "❌ Could not read [vars] block from ${WRANGLER_FILE}"
  exit 1
fi

get_var() {
  local key="$1"
  echo "${PROD_VARS_BLOCK}" | awk -F'=' -v target="${key}" '
    $1 ~ "^[[:space:]]*" target "[[:space:]]*$" {
      val=$2
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", val)
      gsub(/^"/, "", val)
      gsub(/"$/, "", val)
      print val
      exit
    }
  '
}

ERRORS=0

ACCESS_TEAM_DOMAIN="$(get_var ACCESS_TEAM_DOMAIN)"
ACCESS_AUDIENCE="$(get_var ACCESS_AUDIENCE)"
ALLOWED_ORIGINS="$(get_var ALLOWED_ORIGINS)"
REQUIRE_ACCESS="$(get_var REQUIRE_CLOUDFLARE_ACCESS)"
DEV_BYPASS_AUTH="$(get_var DEV_BYPASS_AUTH)"

if [[ -z "${ACCESS_TEAM_DOMAIN}" || "${ACCESS_TEAM_DOMAIN}" == "your-team.cloudflareaccess.com" ]]; then
  echo "❌ ACCESS_TEAM_DOMAIN must be set to a real Cloudflare Access team domain."
  ERRORS=$((ERRORS + 1))
fi

if [[ -z "${ACCESS_AUDIENCE}" || "${ACCESS_AUDIENCE}" == "replace-with-access-aud" ]]; then
  echo "❌ ACCESS_AUDIENCE must be set to a real Access audience value."
  ERRORS=$((ERRORS + 1))
fi

if [[ -z "${ALLOWED_ORIGINS}" ]]; then
  echo "❌ ALLOWED_ORIGINS must not be empty."
  ERRORS=$((ERRORS + 1))
elif [[ "${ALLOWED_ORIGINS}" != *"${REQUIRED_FRONTEND_ORIGIN}"* ]]; then
  echo "❌ ALLOWED_ORIGINS must include ${REQUIRED_FRONTEND_ORIGIN}."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${REQUIRE_ACCESS}" != "true" ]]; then
  echo "❌ REQUIRE_CLOUDFLARE_ACCESS must be \"true\" in production [vars]."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${DEV_BYPASS_AUTH}" != "false" ]]; then
  echo "❌ DEV_BYPASS_AUTH must be \"false\" in production [vars]."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${ERRORS}" -gt 0 ]]; then
  echo "❌ Production config validation failed with ${ERRORS} error(s)."
  exit 1
fi

echo "✅ Production config validation passed."
