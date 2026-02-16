# Staging Migration + Smoke Evidence (2026-02-16)

## Attempted Staging Command

- `npx wrangler d1 execute agentbox-core --env staging --command "SELECT 1 as ok"`

## Result

Wrangler warning indicates no staging environment exists in configuration:

- "No environment found in configuration with name `staging`"

The command executed only against local `.wrangler` D1 state (not remote staging).

## Blockers to Complete Staging Smoke

1. Add `[env.staging]` section to `backend/wrangler.toml` with staging bindings/vars.
2. Provision staging Worker + D1 + R2 resources.
3. Configure staging Cloudflare Access app and test identity path.
4. Re-run staging migrations with `--env staging --remote` and execute full smoke run.
