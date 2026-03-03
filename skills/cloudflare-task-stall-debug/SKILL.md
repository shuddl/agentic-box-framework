---
name: cloudflare-task-stall-debug
description: Diagnose Cloudflare Worker task runs that appear stuck in executing/running with weak observability. Use when step progress stalls, wrangler tail capture is unreliable, SSE wake behavior is unclear, or /api/tasks/:id does not advance.
---

# Cloudflare Task Stall Debug

## Overview

Diagnose “task appears stuck” incidents with a deterministic, bounded workflow that works on macOS and Linux.
Capture logs without GNU `timeout`, probe runtime progression from `/api/tasks/:id`, optionally wake the Durable Object via SSE, then classify with known signatures.

## Required Inputs

- `task_id`: Task identifier (for example: `task_793e8f4a-6e5`)
- `base_url`: API origin (default: `https://api.box.j--a.net`)
- Optional bearer token in env var `AGENTBOX_BEARER_TOKEN`

## Workflow (Run In Order)

1. Verify tooling and auth state.
```bash
npx wrangler --version
npx wrangler whoami
```

2. Capture bounded Worker tail output.
```bash
python3 skills/cloudflare-task-stall-debug/scripts/capture_worker_tail.py \
  --worker agentbox-engine \
  --seconds 30 \
  --format json \
  --out /tmp/agentbox-tail.jsonl
```

3. Probe runtime progression with optional SSE wake.
```bash
python3 skills/cloudflare-task-stall-debug/scripts/probe_task_runtime.py \
  --base-url https://api.box.j--a.net \
  --task-id <task_id> \
  --duration-seconds 180 \
  --poll-seconds 15 \
  --sse-wake
```

4. Classify outcome using `references/error-signatures.md`.
   - Use the probe classification and tail summary fields.
   - Follow the mapped next command immediately.

## Expected Outputs

- `capture_worker_tail.py` prints JSON summary:
  - `stop_reason`, `wrangler_exit_code`, `lines_written`, `no_events`, `stderr_excerpt`, `suggested_next_command`
- `probe_task_runtime.py` prints JSON summary:
  - `classification`, `progress.step_changed`, `progress.tokens_changed`, `samples`, `suggested_next_command`

## Classification Policy

- Emit `likely_stalled` only when:
  - Task remains `status=executing` and `checkpointState=running`
  - `currentStep` and `tokensUsed` are unchanged through the full observation window
  - Probe window is at least 180 seconds (default)
- Emit auth or route classifications before stall conclusions when `401/403/404` are observed.

## Quick Commands (Copy/Paste)

```bash
# 1) bounded tail capture (macOS-safe)
python3 skills/cloudflare-task-stall-debug/scripts/capture_worker_tail.py --worker agentbox-engine --seconds 30 --out /tmp/agentbox-tail.jsonl

# 2) runtime probe (known task)
python3 skills/cloudflare-task-stall-debug/scripts/probe_task_runtime.py --task-id task_793e8f4a-6e5 --duration-seconds 60 --sse-wake

# 3) runtime probe (invalid task sanity check)
python3 skills/cloudflare-task-stall-debug/scripts/probe_task_runtime.py --task-id task_invalid_123 --duration-seconds 15
```

## Resources

- `scripts/capture_worker_tail.py`
- `scripts/probe_task_runtime.py`
- `references/error-signatures.md`
