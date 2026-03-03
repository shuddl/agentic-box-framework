#!/usr/bin/env bash

set -euo pipefail

API_BASE="${API_BASE:-https://agentbox-engine.spencer-1d4.workers.dev}"
ACCESS_CLIENT_ID="${ACCESS_CLIENT_ID:-}"
ACCESS_CLIENT_SECRET="${ACCESS_CLIENT_SECRET:-}"
OPS_TRIGGER_TOKEN="${OPS_TRIGGER_TOKEN:-}"
SMOKE_INSTRUCTION="${SMOKE_INSTRUCTION:-Production smoke authenticated run $(date -u +"%Y-%m-%dT%H:%M:%SZ")}"
EVIDENCE_DIR="${EVIDENCE_DIR:-docs/release-evidence/$(date +%F)/production}"

mkdir -p "${EVIDENCE_DIR}"

require_env() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "❌ Missing required env var: ${name}"
    exit 1
  fi
}

require_env ACCESS_CLIENT_ID
require_env ACCESS_CLIENT_SECRET
require_env OPS_TRIGGER_TOKEN

log() {
  local message="$1"
  echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] ${message}" | tee -a "${EVIDENCE_DIR}/smoke.log"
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
  cat "${out_file}" > "${EVIDENCE_DIR}/last-response.json" || true

  if [[ "${status}" -lt 200 || "${status}" -ge 300 ]]; then
    log "❌ ${method} ${url} failed with HTTP ${status}"
    cat "${out_file}" | tee -a "${EVIDENCE_DIR}/smoke.log"
    rm -f "${out_file}"
    exit 1
  fi

  cat "${out_file}"
  rm -f "${out_file}"
}

ACCESS_HEADERS=(
  "CF-Access-Client-Id: ${ACCESS_CLIENT_ID}"
  "CF-Access-Client-Secret: ${ACCESS_CLIENT_SECRET}"
)

log "Checking health endpoint"
request GET "${API_BASE}/api/health" "" > "${EVIDENCE_DIR}/health.json"
log "✅ Health check passed"

log "Creating authenticated production task"
CREATE_BODY="$(request POST "${API_BASE}/api/tasks" "{\"instruction\":\"${SMOKE_INSTRUCTION}\",\"goalType\":\"operate\"}" "${ACCESS_HEADERS[@]}")"
echo "${CREATE_BODY}" > "${EVIDENCE_DIR}/create-task.json"

TASK_ID="$(echo "${CREATE_BODY}" | node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(0,"utf8"));if(!d.id){process.exit(1)};process.stdout.write(d.id)')"
if [[ -z "${TASK_ID}" ]]; then
  log "❌ Missing task id from create response."
  exit 1
fi
log "✅ Task created: ${TASK_ID}"

log "Opening SSE stream (20s capture)"
curl -sS -N --max-time 20 "${API_BASE}/api/tasks/${TASK_ID}/stream" \
  -H "${ACCESS_HEADERS[0]}" \
  -H "${ACCESS_HEADERS[1]}" \
  > "${EVIDENCE_DIR}/sse-events.txt" || true

if ! grep -Eq "event: (status|plan|step|complete)" "${EVIDENCE_DIR}/sse-events.txt"; then
  log "❌ SSE capture did not include expected events."
  exit 1
fi
log "✅ SSE emitted expected events"

log "Queueing comment"
request POST "${API_BASE}/api/tasks/${TASK_ID}/comments" \
  "{\"message\":\"Production smoke comment at checkpoint\",\"intent\":\"note\"}" \
  "${ACCESS_HEADERS[@]}" \
  > "${EVIDENCE_DIR}/comment.json"
log "✅ Comment queued"

log "Queueing replan"
request POST "${API_BASE}/api/tasks/${TASK_ID}/replan" \
  "{\"prdDelta\":\"Production smoke replan update\",\"applyAtCheckpoint\":true}" \
  "${ACCESS_HEADERS[@]}" \
  > "${EVIDENCE_DIR}/replan.json"
log "✅ Replan queued"

log "Listing pending human tasks"
HUMAN_TASKS="$(request GET "${API_BASE}/api/human-tasks?status=pending" "" "${ACCESS_HEADERS[@]}")"
echo "${HUMAN_TASKS}" > "${EVIDENCE_DIR}/human-tasks-pending.json"
FIRST_HUMAN_TASK_ID="$(echo "${HUMAN_TASKS}" | node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync(0,"utf8"));const id=d?.humanTasks?.[0]?.id||"";process.stdout.write(id)')"

if [[ -n "${FIRST_HUMAN_TASK_ID}" ]]; then
  log "Completing human task ${FIRST_HUMAN_TASK_ID}"
  request PATCH "${API_BASE}/api/human-tasks/${FIRST_HUMAN_TASK_ID}" \
    "{\"status\":\"completed\"}" \
    "${ACCESS_HEADERS[@]}" \
    > "${EVIDENCE_DIR}/human-task-complete.json"
  log "✅ Human task completion verified"
else
  log "ℹ️ No pending human tasks found during smoke run"
fi

log "Triggering synthetic failure endpoint"
request POST "${API_BASE}/api/ops/synthetic-failure" \
  "{\"mode\":\"log_only\",\"detail\":\"prod validation\"}" \
  "${ACCESS_HEADERS[@]}" \
  "x-ops-token: ${OPS_TRIGGER_TOKEN}" \
  > "${EVIDENCE_DIR}/synthetic-failure.json"
log "✅ Synthetic failure endpoint passed"

log "Smoke run completed successfully. Evidence captured in ${EVIDENCE_DIR}"
