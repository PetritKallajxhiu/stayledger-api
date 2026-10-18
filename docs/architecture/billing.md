# Billing: current state and integration plan

No payment provider is integrated. This document records what exists and where billing plugs in, so it can be added without restructuring.

## What exists today

- **Plans as data** — `contracts/src/plans.ts` defines `PLANS` (trial, free, host, pro) with provisional per-property prices and **entitlements**: `maxProperties`, `maxMembers`, `complianceTracking`, `limitEnforcement`, `minSyncIntervalMinutes`. The public pricing page renders from the same constant.
- **Organization plan** — each organization stores `plan: { tier, trialEndsAt }`. New workspaces start on `trial` (Pro entitlements, capped at 25 properties) for `TRIAL_DAYS` (30).
- **One enforcement point** — `src/organizations/entitlements.service.ts`. Feature code asks it (`assertCanAddProperty`, `assertCanInvite`, `entitlements()`); nothing else reads `PLANS` for decisions. Demo data never counts toward limits.
- **No trial expiry enforcement**: when the trial ends nothing is downgraded, because customers cannot pay yet. The UI shows the trial end date and states that billing is not live.

## Integration plan (when billing is introduced)

1. **Provider:** a merchant of record (Paddle, Lemon Squeezy) or Stripe Billing + Stripe Tax. EU customers and VAT make a merchant of record attractive for a small team.
2. **Data:** add `billing` to the organization: `{ customerId, subscriptionId, status: 'trialing' | 'active' | 'past_due' | 'canceled', currentPeriodEnd, interval: 'month' | 'year', quantity }`. Keep `plan.tier` as the entitlement source of truth, updated only from verified webhooks.
3. **Checkout:** `POST /orgs/:orgId/billing/checkout-session` (owner only) returns the provider's hosted checkout URL; `POST /orgs/:orgId/billing/portal-session` for self-service changes and invoices. No card data touches our servers.
4. **Webhooks:** `POST /api/v1/billing/webhooks` (public, signature-verified, idempotent by event id stored in a `billing_events` collection) maps subscription state to `plan.tier` and `billing.status`.
5. **Usage-based quantity:** per-property pricing = active non-demo properties. Report quantity changes from `EntitlementsService` when properties are created, archived or restored (debounced daily).
6. **Enforcement:** extend `EntitlementsService` with status rules (e.g. `past_due` → read-only after a grace period; trial ended without subscription → `free` entitlements, extra properties become read-only rather than deleted).
7. **History:** billing history comes from the provider's portal; mirror invoices only if accounting needs it.

Nothing in the feature modules needs to change: they already depend only on entitlements.
