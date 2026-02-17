#!/usr/bin/env bash
set -euo pipefail

if ! command -v jq >/dev/null 2>&1; then
  echo "jq is required" >&2
  exit 1
fi

API_BASE="${API_BASE:-https://agentbox-engine.spencer-1d4.workers.dev}"
ACCESS_JWT="${CF_ACCESS_JWT:-${ACCESS_JWT:-}}"
BEARER_TOKEN="${CLERK_BEARER_TOKEN:-${AUTH_BEARER_TOKEN:-}}"
USER_ID="${SMOKE_USER_ID:-owner}"
OPS_TOKEN="${OPS_TRIGGER_TOKEN:-}"

if [[ -z "${ACCESS_JWT}" && -z "${BEARER_TOKEN}" ]]; then
  echo "Set CF_ACCESS_JWT/ACCESS_JWT (Access mode) or CLERK_BEARER_TOKEN/AUTH_BEARER_TOKEN (Clerk mode)." >&2
  exit 1
fi

AUTH_HEADERS=(
  -H "Content-Type: application/json"
)

if [[ -n "${ACCESS_JWT}" ]]; then
  AUTH_HEADERS+=(
    -H "x-user-id: ${USER_ID}"
    -H "cf-access-jwt-assertion: ${ACCESS_JWT}"
  )
else
  AUTH_HEADERS+=(
    -H "Authorization: Bearer ${BEARER_TOKEN}"
  )
fi

echo "[1/8] Health"
curl -sS "${API_BASE}/api/health" | jq .

echo "[2/8] Create goal"
TASK_RESPONSE="$(curl -sS -X POST "${API_BASE}/api/tasks" "${AUTH_HEADERS[@]}" -d '{"title":"Authenticated smoke","instruction":"Run authenticated smoke validation for production paths.","goalType":"operate","checkpointMode":"phase"}')"
echo "${TASK_RESPONSE}" | jq .
TASK_ID="$(echo "${TASK_RESPONSE}" | jq -r '.id')"

if [[ -z "${TASK_ID}" || "${TASK_ID}" == "null" ]]; then
  echo "Failed to create task" >&2
  exit 1
fi

echo "[3/8] Stream (first event only)"
# shellcheck disable=SC2086
( timeout 8s curl -sS -N "${API_BASE}/api/tasks/${TASK_ID}/stream" "${AUTH_HEADERS[@]}" || true ) | head -n 6

echo "[4/8] Queue comment"
curl -sS -X POST "${API_BASE}/api/tasks/${TASK_ID}/comments" "${AUTH_HEADERS[@]}" -d '{"message":"Smoke: confirm checkpoint apply","intent":"note"}' | jq .

echo "[5/8] Queue replan"
curl -sS -X POST "${API_BASE}/api/tasks/${TASK_ID}/replan" "${AUTH_HEADERS[@]}" -d '{"prdDelta":"Smoke: adjust delivery narrative","applyAtCheckpoint":true}' | jq .

echo "[6/8] Secret status"
curl -sS "${API_BASE}/api/secrets/status" "${AUTH_HEADERS[@]}" | jq .

echo "[7/8] Human tasks"
HUMAN_TASKS="$(curl -sS "${API_BASE}/api/human-tasks" "${AUTH_HEADERS[@]}")"
echo "${HUMAN_TASKS}" | jq .
FIRST_HUMAN_TASK_ID="$(echo "${HUMAN_TASKS}" | jq -r '.humanTasks[0].id // empty')"
if [[ -n "${FIRST_HUMAN_TASK_ID}" ]]; then
  echo "[7b/8] Complete first human task ${FIRST_HUMAN_TASK_ID}"
  curl -sS -X PATCH "${API_BASE}/api/human-tasks/${FIRST_HUMAN_TASK_ID}" "${AUTH_HEADERS[@]}" -d '{"status":"completed"}' | jq .
fi

echo "[8/8] Synthetic alert"
if [[ -n "${OPS_TOKEN}" ]]; then
  curl -sS -X POST "${API_BASE}/api/ops/synthetic-failure" "${AUTH_HEADERS[@]}" -H "x-ops-token: ${OPS_TOKEN}" -d '{"mode":"log_only","detail":"authenticated production smoke"}' | jq .
else
  echo "Skipped synthetic alert: set OPS_TRIGGER_TOKEN to validate alert path."
fi

echo "Authenticated smoke completed for task: ${TASK_ID}"
