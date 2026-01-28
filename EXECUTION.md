# AgentBox - Execution Playbook
## From Zero to Live in 45 Minutes

---

## PHASE 1: Repository Structure (5 min)

Run these commands in your cloned repo:

```bash
# Create directory structure
mkdir -p backend/src/orchestrator
mkdir -p backend/migrations
mkdir -p landing
mkdir -p frontend
mkdir -p docs

# Verify structure
tree -L 3
```

Expected structure:
```
agentbox/
├── backend/
│   ├── src/
│   │   ├── index.ts
│   │   └── orchestrator/
│   │       └── TaskOrchestrator.ts
│   ├── migrations/
│   │   └── schema.sql
│   ├── wrangler.toml
│   ├── package.json
│   └── tsconfig.json
├── landing/
│   ├── index.html
│   └── _headers
├── frontend/
│   └── [Next.js app - Phase 3]
├── docs/
│   ├── engine-spec.md
│   ├── frontend-spec.md
│   └── pilot-outreach.md
├── .gitignore
├── LICENSE
└── README.md
```

---

## PHASE 2: Backend Deployment (15 min)

### Step 2.1: Copy Files
Copy all backend files from the deliverables into `backend/` directory.

### Step 2.2: Install & Configure

```bash
cd backend

# Install dependencies
npm install

# Add Anthropic API key (REQUIRED)
npx wrangler secret put ANTHROPIC_API_KEY
# When prompted, paste your Anthropic API key

# Verify D1 connection
npx wrangler d1 list
# Should show: agentbox-core

# Run schema migration (templates)
npx wrangler d1 execute agentbox-core --file=./migrations/schema.sql
```

### Step 2.3: Deploy

```bash
# Deploy worker
npx wrangler deploy

# Verify deployment
curl https://agentbox-engine.<your-subdomain>.workers.dev/api/health
# Expected: {"status":"ok","timestamp":"..."}
```

### Step 2.4: Test Task Creation

```bash
# Create a test task
curl -X POST https://agentbox-engine.<your-subdomain>.workers.dev/api/tasks \
  -H "Content-Type: application/json" \
  -H "x-user-id: test-user" \
  -d '{
    "instruction": "Research the top 3 CRM tools and create a comparison table with pricing and key features",
    "title": "CRM Comparison"
  }'

# Should return: {"id":"task_xxx","status":"pending","message":"Task created..."}
```

---

## PHASE 3: Landing Page Deployment (5 min)

### Step 3.1: Copy Files

```bash
cd ../landing
# Copy index.html and _headers from deliverables
```

### Step 3.2: Deploy to Cloudflare Pages

```bash
# Deploy landing page
npx wrangler pages deploy . --project-name=agentbox-landing

# Note the URL: https://agentbox-landing.pages.dev
```

### Step 3.3: Test Waitlist

```bash
# Submit test entry
curl -X POST https://agentbox-engine.<your-subdomain>.workers.dev/api/waitlist \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "name": "Test User",
    "primary_use_case": "research"
  }'

# Check stats
curl https://agentbox-engine.<your-subdomain>.workers.dev/api/waitlist
```

---

## PHASE 4: Frontend Scaffold (20 min)

### Step 4.1: Create Next.js App

```bash
cd ../frontend

# Create Next.js app with all options
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"

# Install dependencies
npm install zustand react-hook-form @hookform/resolvers zod lucide-react
npm install -D @types/node

# Install shadcn/ui
npx shadcn@latest init -d

# Add components
npx shadcn@latest add button card input textarea select badge skeleton toast progress
```

### Step 4.2: Environment Setup

Create `.env.local`:
```bash
cat > .env.local << 'EOF'
NEXT_PUBLIC_API_URL=https://agentbox-engine.<your-subdomain>.workers.dev
EOF
```

### Step 4.3: Core Files

I'll provide the key frontend files in the next deliverable.

---

## PHASE 5: Domain Setup (Optional but Recommended)

### Option A: Use prettygood.work subdomain
```bash
# In Cloudflare Dashboard:
# 1. DNS > Add Record
# 2. Type: CNAME, Name: agentbox, Target: agentbox-landing.pages.dev
# 3. Type: CNAME, Name: api.agentbox, Target: agentbox-engine.<subdomain>.workers.dev
```

### Option B: New domain
```bash
# 1. Register domain (Cloudflare Registrar or transfer)
# 2. Add to Cloudflare
# 3. Configure DNS as above
```

---

## PHASE 6: Validation Checklist

Run these tests to confirm everything works:

```bash
# 1. Health check
curl https://api.agentbox.prettygood.work/api/health

# 2. Create task
TASK_ID=$(curl -s -X POST https://api.agentbox.prettygood.work/api/tasks \
  -H "Content-Type: application/json" \
  -H "x-user-id: spencer" \
  -d '{"instruction": "List the top 5 AI agent frameworks", "title": "AI Agent Research"}' \
  | jq -r '.id')

echo "Task created: $TASK_ID"

# 3. Stream progress (in another terminal)
curl -N https://api.agentbox.prettygood.work/api/tasks/$TASK_ID/stream

# 4. Get task result
curl https://api.agentbox.prettygood.work/api/tasks/$TASK_ID

# 5. List templates
curl https://api.agentbox.prettygood.work/api/templates

# 6. Waitlist stats
curl https://api.agentbox.prettygood.work/api/waitlist
```

---

## IMMEDIATE NEXT ACTIONS

1. **Copy backend files** → `backend/` directory
2. **Run `npm install`** in backend
3. **Add Anthropic key** → `wrangler secret put ANTHROPIC_API_KEY`
4. **Deploy** → `npx wrangler deploy`
5. **Test** → curl health endpoint

Once backend is live, I'll provide the complete frontend components for the Next.js app.

---

## Timeline

| Phase | Time | Status |
|-------|------|--------|
| Backend files | 2 min | Copy from deliverables |
| Backend deploy | 5 min | npm install + wrangler deploy |
| Test backend | 3 min | curl commands |
| Landing deploy | 3 min | wrangler pages deploy |
| Frontend scaffold | 10 min | create-next-app + deps |
| Frontend build | 20 min | Components from spec |
| **Total** | **~45 min** | **Production ready** |
