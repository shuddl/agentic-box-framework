#!/usr/bin/env python3
"""Probe task runtime state and classify likely stall conditions."""

from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib import error, request


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_base_url(raw: str) -> str:
    value = raw.strip()
    return value[:-1] if value.endswith("/") else value


def fetch_raw(url: str, headers: Dict[str, str], timeout: float) -> Dict[str, Any]:
    req = request.Request(url, headers=headers, method="GET")
    try:
        with request.urlopen(req, timeout=timeout) as response:
            body = response.read().decode("utf-8", errors="replace")
            return {
                "ok": True,
                "status_code": response.getcode(),
                "headers": dict(response.headers.items()),
                "body": body,
                "error": None,
            }
    except error.HTTPError as exc:
        try:
            body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            body = ""
        return {
            "ok": False,
            "status_code": exc.code,
            "headers": dict(exc.headers.items()) if exc.headers else {},
            "body": body,
            "error": str(exc),
        }
    except Exception as exc:  # URLError, timeout, DNS, etc.
        return {
            "ok": False,
            "status_code": None,
            "headers": {},
            "body": "",
            "error": str(exc),
        }


def parse_json_body(body: str) -> Optional[Dict[str, Any]]:
    if not body:
        return None
    try:
        parsed = json.loads(body)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        return None
    return None


def to_int(value: Any) -> Optional[int]:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def sse_wake(url: str, headers: Dict[str, str], max_seconds: int = 10) -> Dict[str, Any]:
    req_headers = dict(headers)
    req_headers["Accept"] = "text/event-stream"
    req = request.Request(url, headers=req_headers, method="GET")
    started = utc_now()
    try:
        with request.urlopen(req, timeout=max_seconds) as response:
            status_code = response.getcode()
            content_type = response.headers.get("Content-Type", "")
            # DO stream sends initial status event on connect, so a small read is enough.
            chunk = response.read(1024).decode("utf-8", errors="replace")
            event_count = chunk.count("event:")
            return {
                "started_at": started,
                "status_code": status_code,
                "connected": status_code < 400 and "text/event-stream" in content_type.lower(),
                "content_type": content_type,
                "bytes_read": len(chunk.encode("utf-8")),
                "event_count": event_count,
                "sample": chunk[:500],
                "error": None,
            }
    except error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            pass
        return {
            "started_at": started,
            "status_code": exc.code,
            "connected": False,
            "content_type": "",
            "bytes_read": 0,
            "event_count": 0,
            "sample": body[:500],
            "error": str(exc),
        }
    except socket.timeout:
        return {
            "started_at": started,
            "status_code": None,
            "connected": False,
            "content_type": "",
            "bytes_read": 0,
            "event_count": 0,
            "sample": "",
            "error": "SSE wake timed out",
        }
    except Exception as exc:
        return {
            "started_at": started,
            "status_code": None,
            "connected": False,
            "content_type": "",
            "bytes_read": 0,
            "event_count": 0,
            "sample": "",
            "error": str(exc),
        }


def classify_summary(
    samples: List[Dict[str, Any]],
    duration_seconds: int,
) -> Dict[str, Any]:
    status_codes = [sample["status_code"] for sample in samples if sample.get("status_code") is not None]
    auth_issue = any(code in (401, 403) for code in status_codes)
    not_found = any(code == 404 for code in status_codes)
    ok_samples = [s for s in samples if s.get("status_code") == 200 and s.get("task") is not None]

    if auth_issue:
        return {
            "classification": "auth_or_permission_error",
            "suggested_next_command": "export AGENTBOX_BEARER_TOKEN='<token>' && rerun probe.",
        }
    if not_found:
        return {
            "classification": "task_not_found_or_route_error",
            "suggested_next_command": "Confirm task ID and API base URL, then rerun.",
        }
    if not ok_samples:
        return {
            "classification": "probe_failed_no_valid_task_payload",
            "suggested_next_command": "Check base URL reachability and backend health endpoint.",
        }

    step_values = [to_int(sample.get("currentStep")) for sample in ok_samples]
    token_values = [to_int(sample.get("tokensUsed")) for sample in ok_samples]
    step_values_int = [value for value in step_values if value is not None]
    token_values_int = [value for value in token_values if value is not None]

    step_changed = (
        len(step_values_int) >= 2
        and max(step_values_int) > min(step_values_int)
    )
    tokens_changed = (
        len(token_values_int) >= 2
        and max(token_values_int) > min(token_values_int)
    )

    last = ok_samples[-1]
    status = str(last.get("status") or "")
    checkpoint_state = str(last.get("checkpointState") or "")
    error_message = last.get("errorMessage")

    if error_message:
        return {
            "classification": "task_failed_with_error_message",
            "suggested_next_command": "Inspect errorMessage and Worker tail around the same timestamp.",
            "step_changed": step_changed,
            "tokens_changed": tokens_changed,
        }

    if status in {"completed", "failed", "cancelled"}:
        return {
            "classification": "task_in_terminal_state",
            "suggested_next_command": "No stall triage needed; inspect final artifacts/state.",
            "step_changed": step_changed,
            "tokens_changed": tokens_changed,
        }

    if (
        status == "executing"
        and checkpoint_state == "running"
        and not step_changed
        and not tokens_changed
        and duration_seconds >= 180
        and len(ok_samples) >= 2
    ):
        return {
            "classification": "likely_stalled",
            "suggested_next_command": (
                "Run capture_worker_tail.py with SSE wake in parallel to capture missing execution events."
            ),
            "step_changed": step_changed,
            "tokens_changed": tokens_changed,
        }

    if len(ok_samples) >= 2 and not step_changed and not tokens_changed:
        return {
            "classification": "no_progress_observed_within_window",
            "suggested_next_command": "Increase --duration-seconds to 180+ and rerun with --sse-wake.",
            "step_changed": step_changed,
            "tokens_changed": tokens_changed,
        }

    return {
        "classification": "active_or_progressing",
        "suggested_next_command": "Continue monitoring or reduce poll interval for finer-grained tracking.",
        "step_changed": step_changed,
        "tokens_changed": tokens_changed,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Poll /api/tasks/:id and classify likely stall conditions.",
    )
    parser.add_argument("--base-url", default="https://api.box.spencers.app", help="API base URL.")
    parser.add_argument("--task-id", required=True, help="Task ID to probe.")
    parser.add_argument(
        "--token-env",
        default="AGENTBOX_BEARER_TOKEN",
        help="Environment variable containing Bearer token.",
    )
    parser.add_argument(
        "--poll-seconds",
        type=int,
        default=15,
        help="Polling interval in seconds (default: 15).",
    )
    parser.add_argument(
        "--duration-seconds",
        type=int,
        default=180,
        help="Total probe duration in seconds (default: 180).",
    )
    parser.add_argument(
        "--sse-wake",
        action="store_true",
        help="Open /stream once before polling to wake/re-hydrate the DO.",
    )
    return parser


def main() -> int:
    args = build_parser().parse_args()
    base_url = normalize_base_url(args.base_url)
    poll_seconds = max(1, args.poll_seconds)
    duration_seconds = max(1, args.duration_seconds)

    token = os.getenv(args.token_env, "").strip()
    headers: Dict[str, str] = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    task_url = f"{base_url}/api/tasks/{args.task_id}"
    stream_url = f"{task_url}/stream"

    started_at = utc_now()
    sse_result = None
    if args.sse_wake:
        print(f"[probe] opening SSE wake at {stream_url}", file=sys.stderr)
        sse_result = sse_wake(stream_url, headers=headers, max_seconds=min(15, duration_seconds))
        print(
            f"[probe] SSE status={sse_result.get('status_code')} connected={sse_result.get('connected')}",
            file=sys.stderr,
        )

    samples: List[Dict[str, Any]] = []
    deadline = time.monotonic() + duration_seconds

    while True:
        polled_at = utc_now()
        result = fetch_raw(task_url, headers=headers, timeout=20)
        task_json = parse_json_body(result["body"])

        sample = {
            "polled_at": polled_at,
            "status_code": result["status_code"],
            "request_error": result["error"],
            "status": None,
            "tokensUsed": None,
            "activePhase": None,
            "checkpointState": None,
            "errorMessage": None,
            "currentStep": None,
            "totalSteps": None,
            "task": task_json,
            "body_excerpt": (result["body"] or "")[:400],
        }

        if isinstance(task_json, dict):
            sample["status"] = task_json.get("status")
            sample["tokensUsed"] = task_json.get("tokensUsed")
            sample["activePhase"] = task_json.get("activePhase")
            sample["checkpointState"] = task_json.get("checkpointState")
            sample["errorMessage"] = task_json.get("errorMessage")
            sample["currentStep"] = task_json.get("currentStep")
            sample["totalSteps"] = task_json.get("totalSteps")

        samples.append(sample)
        print(
            (
                f"[probe] status_code={sample['status_code']} "
                f"status={sample['status']} step={sample['currentStep']}/{sample['totalSteps']} "
                f"tokens={sample['tokensUsed']} checkpoint={sample['checkpointState']}"
            ),
            file=sys.stderr,
        )

        if time.monotonic() >= deadline:
            break
        sleep_for = min(poll_seconds, max(0, deadline - time.monotonic()))
        if sleep_for <= 0:
            break
        time.sleep(sleep_for)

    classification = classify_summary(samples, duration_seconds=duration_seconds)
    finished_at = utc_now()

    summary = {
        "task_id": args.task_id,
        "base_url": base_url,
        "started_at": started_at,
        "finished_at": finished_at,
        "token_env": args.token_env,
        "token_present": bool(token),
        "poll_seconds": poll_seconds,
        "duration_seconds": duration_seconds,
        "sample_count": len(samples),
        "sse_wake": sse_result,
        "classification": classification["classification"],
        "suggested_next_command": classification["suggested_next_command"],
        "progress": {
            "step_changed": classification.get("step_changed"),
            "tokens_changed": classification.get("tokens_changed"),
            "initial_step": to_int(samples[0]["currentStep"]) if samples else None,
            "final_step": to_int(samples[-1]["currentStep"]) if samples else None,
            "initial_tokens": to_int(samples[0]["tokensUsed"]) if samples else None,
            "final_tokens": to_int(samples[-1]["tokensUsed"]) if samples else None,
        },
        "samples": samples,
    }

    print(json.dumps(summary, indent=2))

    if summary["classification"] == "likely_stalled":
        return 10
    if summary["classification"] == "auth_or_permission_error":
        return 11
    if summary["classification"] == "task_not_found_or_route_error":
        return 12
    return 0


if __name__ == "__main__":
    sys.exit(main())
