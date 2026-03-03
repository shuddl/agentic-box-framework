#!/usr/bin/env bash
# check-fe-be-parity.sh
#
# CI guardrail: Fails if backend-only changes are detected without
# corresponding frontend changes. Checks two scopes:
#   1. Feature folders: features/*/backend must pair with features/*/frontend
#   2. Top-level: backend/src changes must pair with frontend/ or landing/ changes
#
# Usage:
#   ./scripts/check-fe-be-parity.sh [base_ref]
#   base_ref defaults to origin/main
#
# Environment:
#   PR_BODY  (optional) — The pull request description. When set, the script
#            checks for a "No-UI Justification" section. When unset (local dev),
#            backend-only changes produce a warning instead of a failure.

set -euo pipefail

BASE_REF="${1:-origin/main}"

# Get list of changed files relative to base.
# In CI the base ref is always available. Locally, fall back to HEAD~1.
if git rev-parse --verify "$BASE_REF" >/dev/null 2>&1; then
  CHANGED_FILES=$(git diff --name-only "$BASE_REF" --)
else
  echo "⚠️  Base ref '$BASE_REF' not found. Falling back to HEAD~1."
  CHANGED_FILES=$(git diff --name-only HEAD~1 -- 2>/dev/null || echo "")
fi

if [ -z "$CHANGED_FILES" ]; then
  echo "✅ No changed files detected. Skipping parity check."
  exit 0
fi

ERRORS=0

# --- Check 1: Feature folder parity ---
# Find feature folders with backend changes but no frontend changes
FEATURE_BACKEND_CHANGES=$(echo "$CHANGED_FILES" | grep -E '^features/[^/]+/backend/' | sed 's|\(features/[^/]*/backend/\).*|\1|' | sort -u || true)

for feature_backend in $FEATURE_BACKEND_CHANGES; do
  feature_name=$(echo "$feature_backend" | cut -d'/' -f2)
  feature_frontend="features/${feature_name}/frontend/"
  has_frontend=$(echo "$CHANGED_FILES" | grep -c "^${feature_frontend}" || true)
  
  if [ "$has_frontend" -eq 0 ]; then
    echo "❌ Feature '${feature_name}': backend changes detected but no frontend changes."
    echo "   Changed backend files:"
    echo "$CHANGED_FILES" | grep "^${feature_backend}" | sed 's/^/     /'
    echo "   Expected: at least one file under ${feature_frontend}"
    ERRORS=$((ERRORS + 1))
  fi
done

# --- Check 2: Top-level backend/frontend parity ---
HAS_BACKEND_SRC=$(echo "$CHANGED_FILES" | grep -c '^backend/src/' || true)
HAS_FRONTEND=$(echo "$CHANGED_FILES" | grep -c -E '^(frontend/|landing/)' || true)
HAS_FEATURE_FE=$(echo "$CHANGED_FILES" | grep -c '^features/.*/frontend/' || true)

# Only flag if there are backend src changes but zero frontend changes anywhere
if [ "$HAS_BACKEND_SRC" -gt 0 ] && [ "$HAS_FRONTEND" -eq 0 ] && [ "$HAS_FEATURE_FE" -eq 0 ]; then
  # Check for No-UI Justification in the PR body (if available via env var)
  if [ -n "${PR_BODY:-}" ]; then
    HAS_JUSTIFICATION=$(echo "$PR_BODY" | grep -c "No-UI Justification" || true)
    if [ "$HAS_JUSTIFICATION" -gt 0 ]; then
      echo "⚠️  Backend-only changes detected, but No-UI Justification found in PR description. Allowing."
    else
      echo "❌ Backend source changes detected without any frontend file changes."
      echo "   Changed backend files:"
      echo "$CHANGED_FILES" | grep '^backend/src/' | sed 's/^/     /'
      echo ""
      echo "   To fix: add frontend updates, or include a 'No-UI Justification' section in the PR description."
      ERRORS=$((ERRORS + 1))
    fi
  else
    echo "⚠️  Backend source changes detected without frontend changes."
    echo "   (No PR body available to check for No-UI Justification)"
    echo "   Changed backend files:"
    echo "$CHANGED_FILES" | grep '^backend/src/' | sed 's/^/     /'
    echo ""
    echo "   Consider: add frontend updates, or include a 'No-UI Justification' section in the PR description."
    # Warn but don't fail when running outside PR context
  fi
fi

# --- Summary ---
if [ "$ERRORS" -gt 0 ]; then
  echo ""
  echo "══════════════════════════════════════════════════════════════"
  echo "  FE/BE PARITY CHECK FAILED: ${ERRORS} violation(s) found."
  echo "  Every backend change must have a corresponding frontend"
  echo "  update, or an explicit No-UI Justification in the PR."
  echo "══════════════════════════════════════════════════════════════"
  exit 1
else
  echo "✅ FE/BE parity check passed."
  exit 0
fi
