---
name: outcome-credit-ledger
description: Implement acceptance-triggered outcome credit charging with idempotent ledger semantics.
---

# Outcome Credit Ledger

## Rules
- No charge before outcome acceptance.
- First acceptance triggers one charge event.
- Duplicate acceptance must be idempotent.
- Keep reconciliation visibility in UI and API.
