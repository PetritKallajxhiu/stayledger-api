# 0005 — Shared collections scoped by `organizationId`

**Status:** Accepted (2026-10-18)

## Context

Organizations (workspaces) own properties, calendar connections, reservations, compliance settings, alerts and activity. Users can belong to several organizations with different roles. A user must never read or change another organization's data.

## Decision

- One MongoDB database; every tenant-owned document carries `organizationId`, and every compound index starts with it.
- Org-scoped routes have the form `/api/v1/orgs/:orgId/...`. The `TenantGuard` (applied with `@OrgScoped()`) resolves the signed-in user's membership for `:orgId`:
  - not a member, or the organization does not exist → **404** (other tenants' ids cannot be probed);
  - a member whose role lacks a permission declared with `@RequirePermission()` → **403**.
- The guard attaches a `TenantContext`. Services build every query with `scoped(tenant, filter)`, which adds `organizationId`.
- All schemas use `strictQuery: 'throw'`: a misspelled filter key throws instead of silently matching every tenant's documents.
- Secrets stored per tenant (calendar URLs, export tokens) are encrypted with the organization id as AES-GCM associated data, so a ciphertext copied into another tenant's document cannot be decrypted.
- Malformed ids are answered with 404, identical to ids that exist elsewhere.

## Alternatives considered

- **Database per tenant**: strongest isolation, but connection management, migrations and cross-tenant administration become expensive for thousands of small tenants.
- **Mongoose plugin that injects the tenant automatically**: less boilerplate, but implicit behaviour is easy to bypass (aggregations, raw collection access) and hard to review. Explicit `scoped()` calls are greppable and reviewed in tests.

## Consequences

- End-to-end tests cover cross-tenant access for every org route (404) and role checks (403).
- Platform-level administration must deliberately bypass tenant scoping and is not part of the MVP API.
