#!/usr/bin/env bash

set -euo pipefail

API_BASE="${API_BASE:-https://agentbox-engine.spencer-1d4.workers.dev}"
BEARER_TOKEN="${CLERK_BEARER_TOKEN:-${AUTH_BEARER_TOKEN:-}}"
ACCESS_JWT="${CF_ACCESS_JWT:-${ACCESS_JWT:-}}"
ACCESS_USER_ID="${SMOKE_USER_ID:-owner}"
OPS_TRIGGER_TOKEN="${OPS_TRIGGER_TOKEN:-}"
SMOKE_INSTRUCTION="${SMOKE_INSTRUCTION:-Production smoke authenticated run $(date -u +"%Y-%m-%dT%H:%M:%SZ")}"
RUN_ID="${RUN_ID:-smoke_$(date -u +"%Y%m%dT%H%M%SZ")}" 
EVIDENCE_DIR="${EVIDENCE_DIR:-docs/release-evidence/$(date +%F)/production/${RUN_ID}}"

mkdir -p "${EVIDENCE_DIR}"

log() {
  local message="$1"
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] ${message}" | tee -a "${EVIDENCE_DIR}/smoke.log"
}

require_auth() {
  if [[ -z "${BEARER_TOKEN}" && -z "${ACCESS_JWT}" ]]; then
    echo "❌ Provide CLERK_BEARER_TOKEN/AUTH_BEARER_TOKEN or CF_ACCESS_JWT/ACCESS_JWT." >&2
    exit 1
  fi
}

request() {
  local method="$1"
  local url="$2"
  local body="${3:-}"
  shift 3 || true

  local out_file status
  out_file="$(mktemp)"

  local -a args=(
    -sS
    -X "${method}"
    "${url}"
    -o "${out_file}"
    -w "%{http_code}"
  )

  while (($#)); do
    args+=(-H "$1")
    shift
  done

  if [[ -n "${body}" ]]; then
    args+=(-H "Content-Type: application/json" --data "${body}")
  fi

  status="$(curl "${args[@]}")"

  if [[ "${status}" -lt 200 || "${status}" -ge 300 ]]; then
    log "❌ ${method} ${url} failed with HTTP ${status}"
    cat "${out_file}" | tee -a "${EVIDENCE_DIR}/smoke.log"
    rm -f "${out_file}"
    exit 1
  fi

  cat "${out_file}"
  rm -f "${out_file}"
}

build_auth_headers() {
  local -n headers_ref=$1
  headers_ref=()

  if [[ -n "${BEARER_TOKEN}" ]]; then
    headers_ref+=("Authorization: Bearer ${BEARER_TOKEN}")
  else
    headers_ref+=(
      "x-user-id: ${ACCESS_USER_ID}"
      "cf-access-jwt-assertion: ${ACCESS_JWT}"
    )
  fi
}

require_auth

declare -a AUTH_HEADERS
build_auth_headers AUTH_HEADERS

log "Run id: ${RUN_ID}"
log "Checking health endpoint"
request GET "${API_BASE}/api/health" "" > "${EVIDENCE_DIR}/health.json"

log "Creating authenticated production task"
CREATE_BODY="$(request POST "${API_BASE}/api/tasks" "{\"instruction\":\"${SMOKE_INSTRUCTION}\",\"goalType\":\"operate\",\"checkpointMode\":\"phase\"}" "${AUTH_HEADERS[@]}")"
printf '%s' "${CREATE_BODY}" > "${EVIDENCE_DIR}/create-task.json"

TASK_ID="$(echo "${CREATE_BODY}" | node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(0,"utf8"));if(!d.id){process.exit(1)};process.stdout.write(d.id)')"
if [[ -z "${TASK_ID}" ]]; then
  log "❌ Missing task id from create response"
  exit 1
fi

log "Task created: ${TASK_ID}"
log "Capturing SSE stream (20s)"
if [[ ${#AUTH_HEADERS[@]} -ge 2 ]]; then
  curl -sS -N --max-time 20 "${API_BASE}/api/tasks/${TASK_ID}/stream" \
    -H "${AUTH_HEADERS[0]}" \
    -H "${AUTH_HEADERS[1]}" \
    > "${EVIDENCE_DIR}/sse-events.txt" || true
else
  curl -sS -N --max-time 20 "${API_BASE}/api/tasks/${TASK_ID}/stream" \
    -H "${AUTH_HEADERS[0]}" \
    > "${EVIDENCE_DIR}/sse-events.txt" || true
fi

if ! grep -Eq "event: (status|plan|step|complete|error|checkpoint_reached)" "${EVIDENCE_DIR}/sse-events.txt"; then
  log "❌ SSE capture did not include expected events"
  exit 1
fi

for required_event in status checkpoint_reached; do
  if ! grep -Eq "event: ${required_event}" "${EVIDENCE_DIR}/sse-events.txt"; then
    log "❌ SSE capture missing required event class: ${required_event}"
    exit 1
  fi
done

log "Queueing comment"
request POST "${API_BASE}/api/tasks/${TASK_ID}/comments" \
  "{\"message\":\"Production smoke comment at checkpoint\",\"intent\":\"note\"}" \
  "${AUTH_HEADERS[@]}" > "${EVIDENCE_DIR}/comment.json"

log "Queueing replan"
request POST "${API_BASE}/api/tasks/${TASK_ID}/replan" \
  "{\"prdDelta\":\"Production smoke replan update\",\"applyAtCheckpoint\":true}" \
  "${AUTH_HEADERS[@]}" > "${EVIDENCE_DIR}/replan.json"

log "Checking secrets status"
request GET "${API_BASE}/api/secrets/status" "" "${AUTH_HEADERS[@]}" > "${EVIDENCE_DIR}/secrets-status.json"

log "Listing pending human tasks"
HUMAN_TASKS="$(request GET "${API_BASE}/api/human-tasks?status=pending" "" "${AUTH_HEADERS[@]}")"
printf '%s' "${HUMAN_TASKS}" > "${EVIDENCE_DIR}/human-tasks-pending.json"
FIRST_HUMAN_TASK_ID="$(echo "${HUMAN_TASKS}" | node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(0,"utf8"));const id=d?.humanTasks?.[0]?.id||"";process.stdout.write(id)')"

if [[ -n "${FIRST_HUMAN_TASK_ID}" ]]; then
  log "Completing human task ${FIRST_HUMAN_TASK_ID}"
  request PATCH "${API_BASE}/api/human-tasks/${FIRST_HUMAN_TASK_ID}" \
    "{\"status\":\"completed\"}" \
    "${AUTH_HEADERS[@]}" > "${EVIDENCE_DIR}/human-task-complete.json"
fi

if [[ -n "${OPS_TRIGGER_TOKEN}" ]]; then
  log "Triggering synthetic failure endpoint"
  request POST "${API_BASE}/api/ops/synthetic-failure" \
    "{\"mode\":\"log_only\",\"detail\":\"prod validation ${RUN_ID}\"}" \
    "${AUTH_HEADERS[@]}" \
    "x-ops-token: ${OPS_TRIGGER_TOKEN}" > "${EVIDENCE_DIR}/synthetic-failure.json"
else
  log "⚠️ Skipping synthetic failure validation because OPS_TRIGGER_TOKEN is not set"
fi

log "Checking runtime parity metrics"
PARITY_METRICS="$(request GET "${API_BASE}/api/ops/metrics/runtime-parity?windowHours=24" "" "${AUTH_HEADERS[@]}")"
printf '%s' "${PARITY_METRICS}" > "${EVIDENCE_DIR}/runtime-parity-metrics.json"
MISMATCH_COUNT="$(echo "${PARITY_METRICS}" | node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(0,"utf8"));process.stdout.write(String(Number(d?.mismatchCount ?? NaN)))')"
if [[ "${MISMATCH_COUNT}" == "NaN" ]]; then
  log "❌ Runtime parity metrics response missing mismatchCount"
  exit 1
fi
if [[ "${MISMATCH_COUNT}" -gt 0 ]]; then
  log "❌ Runtime parity mismatchCount is ${MISMATCH_COUNT}, expected 0 for gate closure"
  exit 1
fi
log "Runtime parity mismatchCount verified at 0"

cat > "${EVIDENCE_DIR}/manifest.json" <<MANIFEST
{
  "runId": "${RUN_ID}",
  "taskId": "${TASK_ID}",
  "apiBase": "${API_BASE}",
  "capturedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")",
  "artifacts": [
    "health.json",
    "create-task.json",
    "sse-events.txt",
    "comment.json",
    "replan.json",
    "secrets-status.json",
    "human-tasks-pending.json",
    "human-task-complete.json",
    "synthetic-failure.json",
    "runtime-parity-metrics.json",
    "smoke.log"
  ]
}
MANIFEST

log "✅ Smoke run completed successfully. Evidence captured in ${EVIDENCE_DIR}"
