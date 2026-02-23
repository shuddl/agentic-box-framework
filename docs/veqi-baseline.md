# Visual + Experience Quality Index (VEQI) Baseline

Baseline capture for AgentBox launch quality gates. This file is consumed by `scripts/measure-veqi.sh`.

## Launch Guardrail Targets

- VEQI target must be at least baseline * 1.8.
- CI also enforces hard UX/performance budgets.

```text
BASELINE_VEQI=45.00
TARGET_VEQI=81.00
MAX_FIRST_LOAD_JS_KB=95
MAX_LCP_P75=1.8
MAX_INP_P75=200
MAX_CLS_P75=0.08
MIN_A11Y_SCORE=95
MAX_VISUAL_DRIFT_PCT=0.5
```

## VEQI Weights

- Task success/friction: 25%
- Accessibility: 20%
- Performance: 20%
- Visual consistency: 20%
- Perceived quality/trust: 15%
