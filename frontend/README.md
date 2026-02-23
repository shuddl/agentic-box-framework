# AgentBox Frontend

## Development

```bash
npm install
npm run dev
```

Set environment variables:

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_API_URL`: frontend API base (recommended `/api/proxy` in deploys)
- `NEXT_PUBLIC_ENGINE_URL`: upstream Worker origin used by `/api/proxy`
- `NEXT_PUBLIC_DEV_USER_ID`: local development identity (ignored in production Access mode)

## Quality checks

```bash
npm run lint
npm run build
```
