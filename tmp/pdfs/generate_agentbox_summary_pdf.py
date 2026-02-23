from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.pdfgen import canvas
from reportlab.lib.units import inch
import os

out_path = "output/pdf/agentbox-app-summary.pdf"
os.makedirs(os.path.dirname(out_path), exist_ok=True)

PAGE_W, PAGE_H = letter
m = 0.55 * inch
line_h = 12
c = canvas.Canvas(out_path, pagesize=letter)

# Typography & Colors
FONT = "Helvetica"
FONT_B = "Helvetica-Bold"
COLOR_HEADLINE = colors.HexColor("#0B1220")
COLOR_HEADING = colors.HexColor("#0F172A")
COLOR_BODY = colors.HexColor("#111827")
COLOR_META = colors.HexColor("#4B5563")
COLOR_FOOTER = colors.HexColor("#6B7280")

x = m
y = PAGE_H - m
content_w = PAGE_W - 2 * m


def draw_wrapped(text, x0, y0, size=10, font=FONT, leading=12):
    c.setFont(font, size)
    words = text.split()
    lines = []
    cur = ""
    for w in words:
        trial = (cur + " " + w).strip()
        if c.stringWidth(trial, font, size) <= content_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    yy = y0
    for line in lines:
        c.drawString(x0, yy, line)
        yy -= leading
    return yy


def heading(text, yy):
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(FONT_B, 11)
    c.drawString(x, yy, text)
    return yy - 14


def body(text, yy):
    c.setFillColor(colors.HexColor("#111827"))
    return draw_wrapped(text, x, yy, size=9.5, font=FONT, leading=11)


def bullet(text, yy):
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont(FONT, 9.5)
    bullet_x = x + 2
    text_x = x + 12
    c.drawString(bullet_x, yy, "-")
    words = text.split()
    lines = []
    cur = ""
    max_w = content_w - 12
    for w in words:
        trial = (cur + " " + w).strip()
        if c.stringWidth(trial, FONT, 9.5) <= max_w:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    cur_y = yy
    for i, ln in enumerate(lines):
        c.drawString(text_x, cur_y, ln)
        cur_y -= 11
    return cur_y - 1

# Header
c.setFillColor(colors.HexColor("#0B1220"))
c.setFont(FONT_B, 16)
c.drawString(x, y, "AgentBox: One-Page App Summary")
y -= 18
c.setFont(FONT, 8.5)
c.setFillColor(colors.HexColor("#4B5563"))
c.drawString(x, y, "Evidence source: repository docs and code (README, backend, frontend, wrangler config)")
y -= 16

# What it is
y = heading("What it is", y)
y = body(
    "AgentBox is an autonomous execution layer for founder-operators: users define a goal, "
    "the system plans and executes it, streams progress, requests approvals when blocked, and returns outputs.",
    y,
)
y -= 6

# Who it's for
y = heading("Who it's for", y)
y = bullet("Primary persona: founder-operator shipping product, growth, and ops outcomes quickly.", y)
y = bullet("Secondary persona: solo builder teams running lightweight delivery loops.", y)
y -= 4

# What it does
y = heading("What it does", y)
feature_bullets = [
    "Goal orchestration end-to-end through /api/tasks with durable orchestration state.",
    "Live task timeline streaming over SSE via /api/tasks/:id/stream.",
    "Checkpoint-driven control with comments/replan endpoints and human-task approval loop.",
    "Artifact + preview lifecycle, including deliverables endpoints and preview route serving.",
    "Encrypted provider secret profile management with status/audit APIs and build-start gating.",
    "Agent graph decomposition, per-agent memory/message APIs, and coordinator/cost telemetry endpoints.",
]
for b in feature_bullets:
    y = bullet(b, y)
y -= 2

# How it works
y = heading("How it works (repo-evidence architecture)", y)
arch_bullets = [
    "Frontend: Next.js app calls backend APIs from src/lib/api.ts, attaching x-user-id and optional Clerk bearer token.",
    "API edge layer: Cloudflare Worker router in backend/src/index.ts handles task, preview, secrets, sandbox, and ops routes.",
    "Orchestration: TaskOrchestrator Durable Object runs stateful long-running execution flows.",
    "Data/storage: Cloudflare D1 (DB binding) stores state/metadata; Cloudflare R2 (WORKSPACES binding) stores artifacts/previews.",
    "Data flow: UI submits tasks -> Worker validates/auths and persists -> orchestrator emits events -> UI consumes stream and fetches artifacts.",
    "Queue broker/runtime internals beyond these bindings: Not found in repo.",
]
for b in arch_bullets:
    y = bullet(b, y)
y -= 2

# How to run
y = heading("How to run (minimal)", y)
run_steps = [
    "Backend: cd backend && npm install && npx wrangler secret put ANTHROPIC_API_KEY && npm run db:migrate.",
    "Backend runtime: use npm run dev for local development (or npm run deploy for cloud deployment).",
    "Frontend: cd frontend && npm install && cp .env.example .env.local.",
    "Frontend runtime: npm run dev (or npm run build for production build).",
]
for s in run_steps:
    y = bullet(s, y)

if y < m:
    raise RuntimeError(f"Content overflowed single page; y={y:.2f}, margin={m:.2f}")

c.setFillColor(colors.HexColor("#6B7280"))
c.setFont(FONT, 8)
c.drawRightString(PAGE_W - m, m - 6, "Generated from repository evidence only")

c.showPage()
c.save()
print(out_path)
