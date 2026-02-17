#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_FILE="${ROOT_DIR}/backend/wrangler.toml"
BACKEND_DIR="${ROOT_DIR}/backend"
REQUIRED_FRONTEND_ORIGIN="${REQUIRED_FRONTEND_ORIGIN:-https://agentbox-app.pages.dev}"
CHECK_CLOUDFLARE_SECRETS="${CHECK_CLOUDFLARE_SECRETS:-true}"
CHECK_STAGING_SECRETS="${CHECK_STAGING_SECRETS:-true}"
REQUIRED_SECRETS=("ANTHROPIC_API_KEY" "SECRETS_ENCRYPTION_KEY" "OPS_TRIGGER_TOKEN" "SLACK_ALERT_WEBHOOK")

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
CLERK_ISSUER="$(get_var CLERK_ISSUER)"
CLERK_JWKS_URL="$(get_var CLERK_JWKS_URL)"
ALLOWED_ORIGINS="$(get_var ALLOWED_ORIGINS)"
REQUIRE_ACCESS="$(get_var REQUIRE_CLOUDFLARE_ACCESS)"
ENABLE_CLERK_AUTH="$(get_var ENABLE_CLERK_AUTH)"
DEV_BYPASS_AUTH="$(get_var DEV_BYPASS_AUTH)"
RUNTIME_V2_DUAL_WRITE="$(get_var RUNTIME_V2_DUAL_WRITE)"
RUNTIME_V2_READ_MODE="$(get_var RUNTIME_V2_READ_MODE)"

if [[ "${REQUIRE_ACCESS}" == "true" ]]; then
  if [[ -z "${ACCESS_TEAM_DOMAIN}" || "${ACCESS_TEAM_DOMAIN}" == "your-team.cloudflareaccess.com" ]]; then
    echo "❌ ACCESS_TEAM_DOMAIN must be set to a real Cloudflare Access team domain when REQUIRE_CLOUDFLARE_ACCESS=true."
    ERRORS=$((ERRORS + 1))
  fi

  if [[ -z "${ACCESS_AUDIENCE}" || "${ACCESS_AUDIENCE}" == "replace-with-access-aud" ]]; then
    echo "❌ ACCESS_AUDIENCE must be set to a real Access audience value when REQUIRE_CLOUDFLARE_ACCESS=true."
    ERRORS=$((ERRORS + 1))
  fi
fi

if [[ "${ENABLE_CLERK_AUTH}" == "true" ]]; then
  if [[ -z "${CLERK_ISSUER}" || "${CLERK_ISSUER}" == "https://YOUR-CLERK-DOMAIN" ]]; then
    echo "❌ CLERK_ISSUER must be set when ENABLE_CLERK_AUTH=true."
    ERRORS=$((ERRORS + 1))
  fi

  if [[ -z "${CLERK_JWKS_URL}" || "${CLERK_JWKS_URL}" == "https://YOUR-CLERK-DOMAIN/.well-known/jwks.json" ]]; then
    echo "❌ CLERK_JWKS_URL must be set when ENABLE_CLERK_AUTH=true."
    ERRORS=$((ERRORS + 1))
  fi
fi

if [[ -z "${ALLOWED_ORIGINS}" ]]; then
  echo "❌ ALLOWED_ORIGINS must not be empty."
  ERRORS=$((ERRORS + 1))
elif [[ "${ALLOWED_ORIGINS}" != *"${REQUIRED_FRONTEND_ORIGIN}"* ]]; then
  echo "❌ ALLOWED_ORIGINS must include ${REQUIRED_FRONTEND_ORIGIN}."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${REQUIRE_ACCESS}" != "true" && "${ENABLE_CLERK_AUTH}" != "true" ]]; then
  echo "❌ At least one auth mode must be enabled in production (REQUIRE_CLOUDFLARE_ACCESS=true or ENABLE_CLERK_AUTH=true)."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${RUNTIME_V2_DUAL_WRITE}" != "true" && "${RUNTIME_V2_DUAL_WRITE}" != "false" ]]; then
  echo "❌ RUNTIME_V2_DUAL_WRITE must be set to \"true\" or \"false\"."
  ERRORS=$((ERRORS + 1))
fi

case "${RUNTIME_V2_READ_MODE}" in
  off|shadow|canary|full)
    ;;
  *)
    echo "❌ RUNTIME_V2_READ_MODE must be one of: off, shadow, canary, full."
    ERRORS=$((ERRORS + 1))
    ;;
esac

if [[ "${RUNTIME_V2_DUAL_WRITE}" == "false" && "${RUNTIME_V2_READ_MODE}" != "off" ]]; then
  echo "❌ RUNTIME_V2_READ_MODE must be \"off\" when RUNTIME_V2_DUAL_WRITE is false."
  ERRORS=$((ERRORS + 1))
fi

if [[ "${DEV_BYPASS_AUTH}" != "false" ]]; then
  echo "❌ DEV_BYPASS_AUTH must be \"false\" in production [vars]."
  ERRORS=$((ERRORS + 1))
fi

check_secret_set() {
  local scope="$1"
  local env_flag="$2"
  local secrets_json

  if [[ ! -d "${BACKEND_DIR}" ]]; then
    echo "❌ Missing backend directory: ${BACKEND_DIR}"
    ERRORS=$((ERRORS + 1))
    return
  fi

  if ! secrets_json="$(cd "${BACKEND_DIR}" && npx wrangler secret list ${env_flag} 2>/dev/null)"; then
    echo "❌ Unable to list Cloudflare secrets for ${scope}."
    ERRORS=$((ERRORS + 1))
    return
  fi

  for secret_name in "${REQUIRED_SECRETS[@]}"; do
    if ! echo "${secrets_json}" | grep -q "\"name\": \"${secret_name}\""; then
      echo "❌ Missing Cloudflare secret ${secret_name} in ${scope}."
      ERRORS=$((ERRORS + 1))
    fi
  done
}

if [[ "${CHECK_CLOUDFLARE_SECRETS}" == "true" ]]; then
  check_secret_set "production" ""
  if [[ "${CHECK_STAGING_SECRETS}" == "true" ]]; then
    check_secret_set "staging" "--env staging"
  fi
fi

if [[ "${ERRORS}" -gt 0 ]]; then
  echo "❌ Production config validation failed with ${ERRORS} error(s)."
  exit 1
fi

echo "✅ Production config validation passed."
