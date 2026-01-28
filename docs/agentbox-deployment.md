# AgentBox Deployment Guide

## Infrastructure Status ✅

| Resource | Status | ID/Name |
|----------|--------|---------|
| D1 Database | Created | `agentbox-core` (a6996478-36e2-4863-b3d8-93c1617a87a6) |
| R2 Bucket | Created | `agentbox-workspaces` |
| Schema | Deployed | waitlist, users, tasks, workspaces tables |

---

## Deployment Steps

### Step 1: Domain Setup

**Option A: Use existing domain**
- Add `agentbox.prettygood.work` as subdomain
- Point to Cloudflare Pages

**Option B: New domain**
- Register `agentbox.ai` or `useagentbox.com`
- Add to Cloudflare account
- Configure DNS

### Step 2: Deploy Landing Page (Cloudflare Pages)

```bash
# Navigate to landing page directory
cd agentbox-landing

# Deploy via Wrangler
npx wrangler pages deploy . --project-name=agentbox

# Or via Cloudflare Dashboard:
# 1. Go to Workers & Pages > Create
# 2. Select "Pages" > "Upload assets"
# 3. Upload the index.html file
# 4. Set project name: agentbox
```

### Step 3: Deploy API Worker

```bash
# From the agentbox-landing directory
npx wrangler deploy

# Verify deployment
curl https://agentbox-api.<your-subdomain>.workers.dev/api/health
```

### Step 4: Connect Domain to Worker

```bash
# Add custom domain route (update wrangler.toml first)
npx wrangler deploy

# Or via Dashboard:
# Workers & Pages > agentbox-api > Settings > Triggers > Add Custom Domain
```

### Step 5: Update Landing Page API Endpoint

Edit `index.html` line ~420:
```javascript
// Change from:
const response = await fetch('/api/waitlist', {

// To (if using separate domain for API):
const response = await fetch('https://api.agentbox.ai/api/waitlist', {
```

---

## Testing Checklist

- [ ] Landing page loads at target domain
- [ ] Form submission works (check D1 for entries)
- [ ] API health endpoint responds
- [ ] Mobile responsive layout verified
- [ ] Terminal animation plays on load

### Test Waitlist Submission

```bash
curl -X POST https://api.agentbox.ai/api/waitlist \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "name": "Test User",
    "company": "Test Co",
    "primary_use_case": "research"
  }'
```

### Check Waitlist Stats

```bash
curl https://api.agentbox.ai/api/waitlist
```

---

## Quick Commands Reference

```bash
# Check D1 database
npx wrangler d1 execute agentbox-core --command "SELECT * FROM waitlist"

# View R2 bucket contents
npx wrangler r2 object list agentbox-workspaces

# Tail worker logs
npx wrangler tail agentbox-api

# Update worker
npx wrangler deploy
```

---

## Next Steps After Deployment

1. **Send pilot outreach** — see `agentbox-pilot-outreach.md`
2. **Set up analytics** — add Plausible or simple Cloudflare Analytics
3. **Create pilot Slack/Discord** — for feedback loop
4. **Build task execution prototype** — next phase
