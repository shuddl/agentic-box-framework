#!/bin/bash
# check-fe-be-parity.sh
# Fails PRs where backend changes are detected without corresponding frontend changes.
# Supports "No-UI Justification" escape hatch via PR body.
#
# Usage: PR_BODY="..." ./scripts/check-fe-be-parity.sh <base-branch>

set -e

BASE_BRANCH="${1:-origin/main}"
PR_BODY="${PR_BODY:-}"

# Get changed files compared to base branch
CHANGED_FILES=$(git diff --name-only "$BASE_BRANCH"...HEAD 2>/dev/null || git diff --name-only "$BASE_BRANCH" HEAD)

# Check for backend changes
BACKEND_CHANGES=$(echo "$CHANGED_FILES" | grep -E '(backend/src/|features/.*/backend/)' || true)

# Check for frontend changes
FRONTEND_CHANGES=$(echo "$CHANGED_FILES" | grep -E '(frontend/src/|features/.*/frontend/)' || true)

if [ -z "$BACKEND_CHANGES" ]; then
  echo "No backend changes detected. Skipping parity check."
  exit 0
fi

if [ -n "$FRONTEND_CHANGES" ]; then
  echo "FE/BE parity check passed."
  echo ""
  echo "Backend changes:"
  echo "$BACKEND_CHANGES" | sed 's/^/  /'
  echo ""
  echo "Frontend changes:"
  echo "$FRONTEND_CHANGES" | sed 's/^/  /'
  exit 0
fi

# No frontend changes — check for justification
if echo "$PR_BODY" | grep -qi "No-UI Justification"; then
  echo "FE/BE parity check passed (No-UI Justification provided)."
  exit 0
fi

echo ""
echo "Backend changes detected without any frontend file changes."
echo ""
echo "Changed backend files:"
echo "$BACKEND_CHANGES" | sed 's/^/  /'
echo ""
echo "To fix: Add corresponding frontend changes, or add a 'No-UI Justification' section to your PR description."
exit 1
