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

- `NEXT_PUBLIC_API_URL`: backend worker origin
- `NEXT_PUBLIC_DEV_USER_ID`: local development identity (ignored in production Access mode)

## Quality checks

```bash
npm run lint
npm run build
```
