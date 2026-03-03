#!/usr/bin/env python3
"""Capture Cloudflare Worker tail logs for a bounded interval (macOS-safe).

This script intentionally does not rely on GNU `timeout`.
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import List


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def parse_status_flags(values: List[str]) -> List[str]:
    parsed: List[str] = []
    for raw in values:
        for item in raw.split(","):
            candidate = item.strip()
            if candidate:
                parsed.append(candidate)
    return parsed


def count_lines(path: Path) -> int:
    if not path.exists():
        return 0
    with path.open("rb") as handle:
        return sum(1 for _ in handle)


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Capture `wrangler tail` output for a bounded duration.",
    )
    parser.add_argument("--worker", default="agentbox-engine", help="Worker name or route.")
    parser.add_argument(
        "--seconds",
        type=int,
        default=30,
        help="Capture duration in seconds (default: 30).",
    )
    parser.add_argument(
        "--format",
        choices=["json", "pretty"],
        default="json",
        help="Wrangler tail format (default: json).",
    )
    parser.add_argument(
        "--out",
        default="",
        help="Output file path for tail logs (JSONL for --format json).",
    )
    parser.add_argument(
        "--search",
        default="",
        help="Optional wrangler --search filter.",
    )
    parser.add_argument(
        "--status",
        action="append",
        default=[],
        help="Optional status filter. Repeat flag or pass comma-separated values.",
    )
    return parser


def terminate_process(proc: subprocess.Popen[str]) -> str:
    """Terminate then kill if needed. Return stop reason."""
    if proc.poll() is not None:
        return "process_exited"

    proc.terminate()
    try:
        proc.wait(timeout=3)
        return "terminated_after_deadline"
    except subprocess.TimeoutExpired:
        proc.kill()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
        return "killed_after_terminate_timeout"


def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()

    duration = max(1, args.seconds)
    started_at = utc_now()

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    default_file = f"/tmp/wrangler-tail-{args.worker}-{timestamp}.jsonl"
    output_path = Path(args.out or default_file).expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    wrangler_bin = shutil.which("wrangler")
    if wrangler_bin:
        cmd = [wrangler_bin, "tail", args.worker, "--format", args.format]
    else:
        cmd = ["npx", "wrangler", "tail", args.worker, "--format", args.format]
    if args.search:
        cmd.extend(["--search", args.search])
    for status in parse_status_flags(args.status):
        cmd.extend(["--status", status])

    stderr_text = ""
    wrangler_exit_code = None
    stop_reason = "unknown"

    with output_path.open("w", encoding="utf-8") as tail_file:
        proc = subprocess.Popen(
            cmd,
            stdout=tail_file,
            stderr=subprocess.PIPE,
            text=True,
            preexec_fn=os.setsid if hasattr(os, "setsid") else None,
        )
        deadline = time.monotonic() + duration

        while time.monotonic() < deadline:
            if proc.poll() is not None:
                break
            time.sleep(0.2)

        if proc.poll() is None:
            # Stop the process group when available so child processes exit too.
            if hasattr(os, "killpg") and proc.pid:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                except PermissionError:
                    pass
            stop_reason = terminate_process(proc)
        else:
            stop_reason = "process_exited_before_deadline"

        wrangler_exit_code = proc.returncode
        if proc.stderr:
            try:
                stderr_text = proc.stderr.read()
            except Exception:
                stderr_text = ""

    finished_at = utc_now()
    line_count = count_lines(output_path)
    no_events = line_count == 0
    stderr_excerpt = (stderr_text or "").strip()[-1200:]
    stderr_lower = stderr_excerpt.lower()

    likely_auth_issue = any(
        marker in stderr_lower
        for marker in [
            "not logged in",
            "wrangler login",
            "authentication",
            "authorization",
            "api token",
        ]
    )
    likely_worker_issue = any(
        marker in stderr_lower
        for marker in [
            "unknown worker",
            "worker not found",
            "could not find worker",
            "couldn't find worker",
            "error 404",
        ]
    )

    if likely_auth_issue:
        next_command = "npx wrangler whoami && npx wrangler login"
    elif likely_worker_issue:
        next_command = "npx wrangler deployments list --name agentbox-engine"
    elif no_events:
        next_command = (
            "Re-run with a wake request in parallel: "
            "curl -N '<base>/api/tasks/<id>/stream' while tailing."
        )
    else:
        next_command = "Inspect JSONL events and correlate with probe_task_runtime.py output."

    summary = {
        "worker": args.worker,
        "command": cmd,
        "started_at": started_at,
        "finished_at": finished_at,
        "seconds_requested": duration,
        "stop_reason": stop_reason,
        "wrangler_exit_code": wrangler_exit_code,
        "out_file": str(output_path),
        "lines_written": line_count,
        "no_events": no_events,
        "likely_auth_issue": likely_auth_issue,
        "likely_worker_resolution_issue": likely_worker_issue,
        "stderr_excerpt": stderr_excerpt,
        "suggested_next_command": next_command,
    }

    print(json.dumps(summary, indent=2))

    if likely_auth_issue:
        return 3
    if likely_worker_issue:
        return 4
    if no_events and wrangler_exit_code not in (0, None):
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
