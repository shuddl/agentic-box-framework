# Feature Folders

This directory is the home for **vertical-slice feature development**. Each feature gets its own folder containing co-located backend, frontend, and shared contract code.

## Structure

```
features/
├── <feature-name>/
│   ├── backend/          # API handlers, models, jobs, events
│   ├── frontend/         # UI components, pages, hooks
│   └── shared/           # Shared types, contracts, schemas
│       └── types.ts      # TypeScript interfaces used by both sides
├── <another-feature>/
│   ├── backend/
│   ├── frontend/
│   └── shared/
└── README.md             # This file
```

## Rules

1. **Every feature gets all three folders.** If you're adding backend code, you must also create or update `frontend/`. If product details are missing, scaffold a minimal UI and document assumptions. If a feature genuinely has no frontend or no backend (e.g., a pure UI component or a pure data job), add a `.gitkeep` to the empty folder and note the exception in the PR description.

2. **Shared contracts are the source of truth.** Define request/response types, Zod schemas, or API contracts in `shared/`. Both backend and frontend import from there—never hand-code duplicate types.

3. **Feature flags live in `shared/`.** When a feature is not fully ready, add a flag definition in `shared/flags.ts` and evaluate it on both sides.

4. **CI enforces parity.** The `scripts/check-fe-be-parity.sh` script (run in CI) will fail if `backend/` has changes but `frontend/` does not within the same feature folder.

## When to Use Feature Folders vs. Top-Level

| Scope | Location |
|-------|----------|
| New product feature | `features/<name>/` |
| Core API infrastructure | `backend/src/` |
| Global UI shell/layout | `frontend/` |
| Landing/marketing pages | `landing/` |
| Cross-feature shared utils | `backend/src/shared/` or `frontend/lib/` |

## Example: Adding an "orders" Feature

```bash
mkdir -p features/orders/backend features/orders/frontend features/orders/shared

# 1. Define the contract
cat > features/orders/shared/types.ts << 'EOF'
export interface Order {
  id: string;
  userId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  items: OrderItem[];
  createdAt: string;
}

export interface OrderItem {
  name: string;
  quantity: number;
  priceInCents: number;
}

export interface CreateOrderRequest {
  items: OrderItem[];
}

export interface CreateOrderResponse {
  order: Order;
}
EOF

# 2. Build backend handler (imports from shared)
# 3. Build frontend component (imports from shared)
# 4. Both sides use the same types—never drift
```

## Naming Convention

- Use kebab-case for feature folder names: `user-settings`, `order-history`, `live-preview`
- Keep names short and descriptive
- Avoid generic names like `utils`, `helpers`, `common`
