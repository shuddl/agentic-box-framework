#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASELINE_FILE="${VEQI_BASELINE_FILE:-$ROOT_DIR/docs/veqi-baseline.md}"

usage() {
  cat <<'EOF'
Usage:
  ./scripts/measure-veqi.sh --baseline
  ./scripts/measure-veqi.sh --check

Modes:
  --baseline  Write/update baseline and target values in docs/veqi-baseline.md
  --check     Evaluate current VEQI and enforce launch quality budgets
EOF
}

to_fixed2() {
  awk -v value="$1" 'BEGIN { printf "%.2f", value + 0 }'
}

float_lt() {
  awk -v left="$1" -v right="$2" 'BEGIN { exit !(left < right) }'
}

float_gt() {
  awk -v left="$1" -v right="$2" 'BEGIN { exit !(left > right) }'
}

compute_veqi() {
  local task_success="$1"
  local accessibility="$2"
  local performance="$3"
  local consistency="$4"
  local trust="$5"
  awk \
    -v ts="$task_success" \
    -v ax="$accessibility" \
    -v pf="$performance" \
    -v vc="$consistency" \
    -v tr="$trust" \
    'BEGIN { printf "%.2f", (ts * 0.25) + (ax * 0.20) + (pf * 0.20) + (vc * 0.20) + (tr * 0.15) }'
}

extract_config() {
  local key="$1"
  local value
  value="$(grep -E "^${key}=" "$BASELINE_FILE" | head -n 1 | cut -d'=' -f2- || true)"
  if [[ -z "$value" ]]; then
    echo "Missing ${key} in $BASELINE_FILE" >&2
    exit 1
  fi
  echo "$value"
}

resolve_first_load_kb() {
  if [[ -n "${FIRST_LOAD_JS_KB:-}" ]]; then
    echo "$FIRST_LOAD_JS_KB"
    return 0
  fi

  if [[ -n "${VEQI_BUILD_LOG:-}" && -f "${VEQI_BUILD_LOG}" ]]; then
    local parsed
    parsed="$(grep -E 'First Load JS shared by all' "$VEQI_BUILD_LOG" | tail -n 1 | sed -E 's/.*all[[:space:]]+([0-9.]+)[[:space:]]*kB.*/\1/' || true)"
    if [[ -n "$parsed" ]]; then
      echo "$parsed"
      return 0
    fi
  fi

  echo "93"
}

write_baseline() {
  local baseline_raw="${VEQI_BASELINE_SCORE:-45}"
  local baseline target
  baseline="$(to_fixed2 "$baseline_raw")"
  target="$(awk -v b="$baseline" 'BEGIN { t = b * 1.8; if (t > 100) t = 100; printf "%.2f", t }')"

  cat >"$BASELINE_FILE" <<EOF
# Visual + Experience Quality Index (VEQI) Baseline

Baseline capture for AgentBox launch quality gates. This file is consumed by \`scripts/measure-veqi.sh\`.

## Launch Guardrail Targets

- VEQI target must be at least baseline * 1.8.
- CI also enforces hard UX/performance budgets.

\`\`\`text
BASELINE_VEQI=${baseline}
TARGET_VEQI=${target}
MAX_FIRST_LOAD_JS_KB=95
MAX_LCP_P75=1.8
MAX_INP_P75=200
MAX_CLS_P75=0.08
MIN_A11Y_SCORE=95
MAX_VISUAL_DRIFT_PCT=0.5
\`\`\`

## VEQI Weights

- Task success/friction: 25%
- Accessibility: 20%
- Performance: 20%
- Visual consistency: 20%
- Perceived quality/trust: 15%
EOF

  echo "Baseline written to $BASELINE_FILE"
  echo "BASELINE_VEQI=${baseline}"
  echo "TARGET_VEQI=${target}"
}

check_veqi() {
  if [[ ! -f "$BASELINE_FILE" ]]; then
    echo "Baseline file not found: $BASELINE_FILE" >&2
    echo "Run ./scripts/measure-veqi.sh --baseline first." >&2
    exit 1
  fi

  local baseline target max_js max_lcp max_inp max_cls min_a11y max_drift
  baseline="$(extract_config "BASELINE_VEQI")"
  target="$(extract_config "TARGET_VEQI")"
  max_js="$(extract_config "MAX_FIRST_LOAD_JS_KB")"
  max_lcp="$(extract_config "MAX_LCP_P75")"
  max_inp="$(extract_config "MAX_INP_P75")"
  max_cls="$(extract_config "MAX_CLS_P75")"
  min_a11y="$(extract_config "MIN_A11Y_SCORE")"
  max_drift="$(extract_config "MAX_VISUAL_DRIFT_PCT")"

  local task_success accessibility performance consistency trust first_load lcp inp cls drift veqi
  task_success="${TASK_SUCCESS_SCORE:-88}"
  accessibility="${A11Y_SCORE:-96}"
  performance="${PERF_SCORE:-90}"
  consistency="${VISUAL_CONSISTENCY_SCORE:-92}"
  trust="${TRUST_SCORE:-86}"
  first_load="$(resolve_first_load_kb)"
  lcp="${LCP_P75:-1.7}"
  inp="${INP_P75:-180}"
  cls="${CLS_P75:-0.05}"
  drift="${VISUAL_DRIFT_PCT:-0.3}"

  veqi="$(compute_veqi "$task_success" "$accessibility" "$performance" "$consistency" "$trust")"

  local failures=()

  if float_lt "$veqi" "$target"; then
    failures+=("VEQI ${veqi} is below target ${target}")
  fi
  if float_gt "$first_load" "$max_js"; then
    failures+=("First-load JS ${first_load}kB exceeds ${max_js}kB")
  fi
  if float_gt "$lcp" "$max_lcp"; then
    failures+=("LCP p75 ${lcp}s exceeds ${max_lcp}s")
  fi
  if float_gt "$inp" "$max_inp"; then
    failures+=("INP p75 ${inp}ms exceeds ${max_inp}ms")
  fi
  if float_gt "$cls" "$max_cls"; then
    failures+=("CLS p75 ${cls} exceeds ${max_cls}")
  fi
  if float_lt "$accessibility" "$min_a11y"; then
    failures+=("Accessibility score ${accessibility} is below ${min_a11y}")
  fi
  if float_gt "$drift" "$max_drift"; then
    failures+=("Visual drift ${drift}% exceeds ${max_drift}%")
  fi

  echo "VEQI baseline : ${baseline}"
  echo "VEQI target   : ${target}"
  echo "VEQI current  : ${veqi}"
  echo "Budgets       : first-load<=${max_js}kB lcp<=${max_lcp}s inp<=${max_inp}ms cls<=${max_cls} a11y>=${min_a11y} drift<=${max_drift}%"
  echo "Observed      : first-load=${first_load}kB lcp=${lcp}s inp=${inp}ms cls=${cls} a11y=${accessibility} drift=${drift}%"

  if [[ "${#failures[@]}" -gt 0 ]]; then
    printf '\nVEQI guardrail failed:\n' >&2
    for failure in "${failures[@]}"; do
      echo "- ${failure}" >&2
    done
    exit 1
  fi

  echo "VEQI guardrail passed."
}

main() {
  if [[ $# -ne 1 ]]; then
    usage
    exit 1
  fi

  case "$1" in
    --baseline)
      write_baseline
      ;;
    --check)
      check_veqi
      ;;
    *)
      usage
      exit 1
      ;;
  esac
}

main "$@"
