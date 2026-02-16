# AgentBox Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        AGENTBOX PLATFORM                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐      │
│  │   Task       │    │   Agent      │    │   Delivery   │      │
│  │   Intake     │───▶│   Orchestrator│───▶│   Engine     │      │
│  │              │    │              │    │              │      │
│  └──────────────┘    └──────────────┘    └──────────────┘      │
│         │                   │                   │               │
│         ▼                   ▼                   ▼               │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    SANDBOX LAYER                         │   │
│  │  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐        │   │
│  │  │ Compute     │ │ Storage     │ │ Tools       │        │   │
│  │  │ (Workers)   │ │ (R2 + D1)   │ │ (MCP + APIs)│        │   │
│  │  └─────────────┘ └─────────────┘ └─────────────┘        │   │
│  └─────────────────────────────────────────────────────────┘   │
│                              │                                  │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │                    MEMORY LAYER                          │   │
│  │  • User context    • Task history    • Learned patterns │   │
│  │  • Preferences     • Deliverables    • Tool configs     │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Task Intake
- Natural language task specification
- Structured templates for common workflows
- File/document upload with context extraction
- API endpoints for programmatic submission

### 2. Agent Orchestrator
- Multi-step planning engine
- LLM-agnostic (Claude, GPT, Gemini, open-source)
- Automatic tool selection and chaining
- Progress tracking and checkpoint system
- Error recovery and retry logic

### 3. Sandbox Environment
**Compute (Cloudflare Workers + Durable Objects)**
- Isolated execution per task
- Stateful long-running processes
- Code execution (JS, Python, Shell)
- Browser automation capability

**Storage (R2 + D1)**
- Persistent file system per workspace
- Structured data for task state
- Asset management for deliverables
- Version control for iterations

**Tools (MCP + Direct APIs)**
- Web search and scraping
- Document generation (Office, PDF)
- Image generation and manipulation
- Database operations
- Custom integrations (CRM, ERP, etc.)

### 4. Memory Layer
- Cross-task context retention
- User preference learning
- Deliverable library
- Pattern recognition for optimization

### 5. Delivery Engine
- Production-ready file generation
- Multi-format export
- Quality validation checks
- Human review queue (optional)
- Direct integrations (email, Slack, Drive)

## Technical Stack

| Layer | Technology | Rationale |
|-------|------------|-----------|
| Compute | Cloudflare Workers | Serverless, global edge, cost-efficient |
| Orchestration | Durable Objects | Stateful workflows, long-running tasks |
| Storage | R2 + D1 | Object storage + SQL, Cloudflare native |
| LLM | Anthropic API (primary) | Best reasoning, tool use, long context |
| Auth | Cloudflare Access | Fast internal gating and policy control |
| Frontend | Next.js on Pages | Fast iteration, SSR capabilities |
| Payments | Stripe | Usage-based billing ready |

## Differentiation from Manus

| Feature | Manus | AgentBox |
|---------|-------|----------|
| Access | Waitlist/closed | Internal pilot (Access-gated) |
| LLM | Proprietary | BYO or provided |
| Customization | None | Full API + templates |
| Enterprise | No | Yes (SSO, audit, compliance) |
| Pricing | Unknown | Usage-based, transparent |
| Integrations | Limited | Extensible MCP framework |
| On-prem option | No | Planned |

## MVP Scope (4-6 weeks)

### Must Have
- [ ] Single-agent task execution
- [ ] Web search + document generation
- [ ] Persistent workspace per user
- [ ] Basic task templates (research, content, analysis)
- [ ] File delivery (download + email)

### Nice to Have
- [ ] Multi-agent collaboration
- [ ] Custom tool integration
- [ ] Team workspaces
- [ ] API access

### Out of Scope (v1)
- On-premise deployment
- Complex workflow builder
- White-label offering
