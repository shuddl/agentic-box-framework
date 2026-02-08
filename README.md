# AgentBox

**Autonomous AI agents that execute complete tasks and deliver production-ready results.**

[![Deploy to Cloudflare](https://img.shields.io/badge/Deploy-Cloudflare-orange)](https://developers.cloudflare.com/workers/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## What is AgentBox?

Traditional AI tools require constant supervision. You guide them step by step, then piece together the results yourself. 

**AgentBox works differently.** It operates with a complete sandbox environment—web access, persistent file system, and the ability to create deliverables. You describe the task. It plans, executes, and delivers.

**Example:**
```
Input:  "Research the top 5 CRM tools and create a comparison spreadsheet"
Output: competitor-analysis.xlsx (delivered in ~90 seconds)
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      AGENTBOX ENGINE                         │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────┐   ┌──────────────┐   ┌─────────────────────┐   │
│  │  API    │──▶│ Orchestrator │──▶│ Claude + Web Search │   │
│  │ Worker  │◀──│ Durable Obj  │◀──│                     │   │
│  └─────────┘   └──────────────┘   └─────────────────────┘   │
│       │              │                      │               │
│       ▼              ▼                      ▼               │
│  ┌─────────┐   ┌──────────┐         ┌─────────────┐        │
│  │   D1    │   │    R2    │         │  Artifacts  │        │
│  │ SQLite  │   │ Storage  │         │ .xlsx .md   │        │
│  └─────────┘   └──────────┘         └─────────────┘        │
│       │              │                                      │
│       ▼              ▼                                      │
│  ┌──────────────────────────┐                               │
│  │     Live Previews        │                               │
│  │  /preview/:id/* (R2)     │                               │
│  └──────────────────────────┘                               │
└─────────────────────────────────────────────────────────────┘
```

**Stack:**
- **Compute:** Cloudflare Workers + Durable Objects
- **Database:** Cloudflare D1 (SQLite)
- **Storage:** Cloudflare R2
- **AI:** Claude Sonnet 4 with web search
- **Frontend:** Next.js + Tailwind + shadcn/ui

---

## Quick Start

### 1. Clone & Setup

```bash
git clone https://github.com/yourusername/agentbox.git
cd agentbox
```

### 2. Deploy Backend

```bash
cd backend
npm install

# Add your Anthropic API key
npx wrangler secret put ANTHROPIC_API_KEY

# Run migrations
npm run db:migrate

# Deploy
npm run deploy
```

### 3. Deploy Landing Page

```bash
cd ../landing
npx wrangler pages deploy . --project-name=agentbox-landing
```

### 4. Test

```bash
# Health check
curl https://agentbox-engine.<subdomain>.workers.dev/api/health

# Create a task
curl -X POST https://agentbox-engine.<subdomain>.workers.dev/api/tasks \
  -H "Content-Type: application/json" \
  -H "x-user-id: test" \
  -d '{"instruction": "List the top 3 AI frameworks with pros and cons"}'
```

---

## API Reference

### Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/tasks` | Create new task |
| GET | `/api/tasks` | List tasks |
| GET | `/api/tasks/:id` | Get task details |
| GET | `/api/tasks/:id/stream` | SSE progress stream |
| DELETE | `/api/tasks/:id` | Cancel task |

### Templates

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/templates` | List templates |
| GET | `/api/templates/:slug` | Get template |

### Files

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/files/upload` | Upload files |
| GET | `/api/files/:id` | Download file |
| GET | `/api/workspace/files` | List workspace |

### Live Previews

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/previews` | List user's previews |
| GET | `/api/previews/:id` | Get preview details |
| PATCH | `/api/previews/:id` | Update preview |
| DELETE | `/api/previews/:id` | Stop/delete preview |
| GET | `/preview/:id/*` | Serve preview files (public) |

---

## Task Execution Flow

```
1. POST /api/tasks          → Task created, returns task_id
2. TaskOrchestrator.plan()  → Claude analyzes, creates step plan
3. TaskOrchestrator.execute() → Each step: search/analyze/write
4. SSE stream               → Real-time progress to client
5. R2 upload                → Artifacts stored
6. Complete                 → Download URLs returned
```

---

## Development Workflow

AgentBox enforces **vertical-slice development**: every backend change must ship with a corresponding frontend surface. This is enforced at three levels:

1. **AI Rules** — [`.github/copilot-instructions.md`](.github/copilot-instructions.md) defines non-negotiable rules applied to every Copilot interaction.
2. **PR Checklist** — [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) requires confirmation of FE/BE parity, assumption documentation, and security checks.
3. **CI Enforcement** — [`scripts/check-fe-be-parity.sh`](scripts/check-fe-be-parity.sh) runs on every PR and fails if backend changes lack frontend counterparts.

For full details, prompt patterns, and hidden-footgun mitigations, see [**docs/DEVELOPMENT_RULES.md**](docs/DEVELOPMENT_RULES.md).

### Feature Folders

New features use co-located vertical slices:

```
features/<feature-name>/
├── backend/      # API handlers, models, jobs
├── frontend/     # UI components, pages, hooks
└── shared/       # Shared types, contracts, feature flags
```

See [`features/README.md`](features/README.md) for the full guide.

---

## Project Structure

```
agentbox/
├── .github/
│   ├── copilot-instructions.md     # Hard rules for AI agents
│   ├── PULL_REQUEST_TEMPLATE.md    # PR checklist enforcing parity
│   └── workflows/
│       └── fe-be-parity.yml        # CI check for FE/BE pairing
├── backend/
│   ├── src/
│   │   ├── index.ts                # API routes + preview serving
│   │   └── orchestrator/
│   │       └── TaskOrchestrator.ts  # Durable Object + build_frontend
│   ├── migrations/
│   │   ├── schema.sql              # D1 schema
│   │   └── 002_previews.sql        # Previews table
│   ├── wrangler.toml
│   └── package.json
├── frontend/                       # Main SPA / Next.js app
├── landing/
│   ├── index.html                  # Waitlist page
│   └── _headers
├── features/                       # Vertical slice feature folders
│   └── README.md                   # Feature folder guide
├── scripts/
│   └── check-fe-be-parity.sh       # CI lint for FE/BE drift
└── docs/
    ├── DEVELOPMENT_RULES.md        # Dev workflow & rules
    ├── EXECUTION.md                # Deployment playbook
    ├── engine-spec.md              # Technical spec
    └── frontend-spec.md            # UI components
```

---

## Environment Variables

**Backend (via `wrangler secret`):**
```
ANTHROPIC_API_KEY=sk-ant-...
```

**Frontend (.env.local):**
```
NEXT_PUBLIC_API_URL=https://agentbox-engine.<subdomain>.workers.dev
```

---

## License

MIT © 2026 Spencer Dent
