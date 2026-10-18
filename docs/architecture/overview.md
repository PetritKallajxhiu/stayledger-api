# Architecture overview

Stayledger is a multi-tenant SaaS: an Angular 22 web app, a NestJS 12 API and MongoDB, in two TypeScript repositories, **stayledger-api** (the API, the shared contracts and these system docs) and **stayledger-web** (the web app, its decision records and the design system). This document describes how it fits together. Decisions and their alternatives are recorded in [decisions/](decisions/README.md); see [0011](decisions/0011-separate-repositories.md) for the repository split.

## 1. System context

```mermaid
flowchart LR
  subgraph Browser
    W[Angular app<br/>marketing: prerendered<br/>product: client-rendered]
  end
  subgraph "Same site (reverse proxy)"
    S[Static files<br/>CDN or nginx]
    A[NestJS API<br/>/api/v1]
  end
  DB[(MongoDB<br/>replica set)]
  M[SMTP provider]
  P1[Airbnb / Booking.com / Vrbo / …<br/>iCal export URLs]
  P2[Platforms importing<br/>our export feeds]

  W -->|HTML, JS| S
  W -->|JSON + session cookie| A
  A --> DB
  A -->|verification, invitations, alerts| M
  A -->|SSRF-safe polling| P1
  P2 -->|GET /api/v1/feeds/token.ics| A
```

The web app and the API share one site so session cookies stay first-party (`SameSite=Lax`) and no CORS is needed.

## 2. Repository layout

Two repositories, normally cloned side by side ([0011](decisions/0011-separate-repositories.md)):

```
stayledger-api/        NestJS 12 (ESM) REST API
  src/
    auth/              sign-up/in, sessions, email verification, password reset, /me
    organizations/     workspaces, members, invitations, plan entitlements
    tenancy/           TenantGuard, @OrgScoped, @RequirePermission, scoped()
    properties/        properties (rentable units)
    channels/          calendar connections, sync engine, feed sources, export feeds
    reservations/      reservations & blocks, calendar view, conflict detection
    compliance/        night caps, registration numbers, enforcement port
    alerts/            stateful alerts + activity trail (global)
    dashboard/         summary endpoint
    demo/              demo workspace loader/remover
    common/            errors, validation, crypto, event bus, clock, pagination
    config/ database/ logging/ mail/ security/ health/ bootstrap/ scripts/
  test/                end-to-end tests (real app + MongoDB replica set)
  contracts/           @stayledger/contracts: framework-free shared types, enums,
                       catalogs, date maths (owned here, mirrored into stayledger-web)
  docs/                product, architecture, decisions, billing, plan

stayledger-web/        Angular 22 app
  src/app/
    core/              API client layer, session store, org context, guards
    ui/                design system components
    shell/             authenticated app layout
    marketing/         prerendered public pages
    features/          auth, onboarding, dashboard, calendar, reservations,
                       properties, integrations, compliance, alerts, settings
  contracts/           copy of stayledger-api/contracts (pnpm contracts:sync)
  docs/                design system, web decision records
```

## 3. Backend

### Request pipeline

`helmet` (strict CSP for the API) → `cookie-parser` → CSRF middleware → throttler guard → session guard (deny by default; `@Public()` opts out) → tenant guard on `orgs/:orgId` routes → validation pipe (DTO classes with class-validator, `whitelist` + `forbidNonWhitelisted`) → controller → service → presenter → JSON.

Errors are always [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details (`application/problem+json`) with a stable `code` from `ERROR_CODES` and per-field `errors[]` for validation failures (HTTP 422). Unknown errors are logged with a request id and returned as `internal_error` without internals.

### API conventions

- Base path `/api/v1` (URI versioning). Org-scoped resources live under `/api/v1/orgs/:orgId/...`.
- Lists return `{ items, page, pageSize, total }`; `page` is 1-based, `pageSize` ≤ 100.
- IDs are 24-character hex strings. Malformed or foreign ids answer 404.
- Stay dates are `YYYY-MM-DD` strings in the property's time zone with an exclusive checkout; instants are ISO-8601 UTC.
- Request and response types come from `contracts/` (`@stayledger/contracts`, mirrored into stayledger-web); DTO classes `implements` them.
- OpenAPI: `/api/docs` (UI) and `/api/docs/openapi.json` outside production.

### Authentication and authorization

See [0004](decisions/0004-server-side-sessions.md) and [0005](decisions/0005-shared-collection-tenancy.md). Roles and permissions are defined once in `contracts/src/roles.ts`:

| Role    | Can do                                                  |
| ------- | ------------------------------------------------------- |
| owner   | everything; at least one per workspace                  |
| admin   | everything except being protected as last owner         |
| manager | properties, calendars, reservations, compliance, alerts |
| viewer  | read-only                                               |

Members can only grant roles up to their own rank and cannot change members ranked above them.

### Domain events

`reservations.changed`, `connection.synced`, `connection.removed`, `compliance.changed`, `property.archived`. Publishers await handlers, so after a manual edit the response reflects recomputed conflicts and alerts. Handlers recompute from stored data and are idempotent.

### Calendar sync

```mermaid
sequenceDiagram
  participant S as Scheduler (every 30 s)
  participant DB as MongoDB
  participant F as FeedSource (HTTP or demo)
  participant I as Importer
  participant B as EventBus
  S->>DB: claim due connection (atomic lease)
  S->>F: fetch (conditional GET, SSRF checks, 5 MB, 20 s)
  F-->>S: ICS body or 304 / typed error
  S->>I: parse → classify → upsert by UID
  I->>DB: reservations (added/updated/cancelled/kept)
  S->>DB: sync run + connection health + nextSyncAt
  S->>B: connection.synced, reservations.changed
  B->>B: conflicts, compliance alerts, activity
```

Semantics (cancellations after two consecutive absences, anomaly guard, echo handling) are in [0009](decisions/0009-sync-semantics.md). The SSRF-safe fetcher validates every resolved address (public unicast only), pins the socket to the validated address, re-validates each redirect (max 3) and caps time and size.

### Export feeds

`GET /api/v1/feeds/<token>.ics` (public, rate-limited) returns an RFC 5545 calendar of the property's reservations and, optionally, blocks — excluding events that came from the destination platform — plus a "Not available" block for the rest of the year when a night cap is reached and enforcement is on. No guest data is published. Tokens are 256-bit, looked up by hash, revocable.

### Compliance

Night counts include every confirmed reservation from every channel and source, split by calendar year in the property's time zone, plus nights the host declares from before tracking. Jurisdiction rules (London, Paris, France, Amsterdam, Spain, custom) live in `contracts/src/compliance.ts`, each with sources and a review date; members can override caps. This is an aid, not legal advice; the UI says so.

### Data model

| Collection          | Key fields                                                                                              | Notable indexes                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| users               | email (unique), passwordHash, emailVerifiedAt                                                           | email unique                                                    |
| sessions            | userId, tokenHash, expiresAt, lastSeenAt                                                                | tokenHash unique, TTL on expiresAt                              |
| auth_tokens         | userId, purpose, tokenHash, expiresAt, usedAt, signUp (name and password a verification link confirms)  | tokenHash unique, TTL                                           |
| sign_in_attempts    | key (HMAC of the email address), attempts, lockedUntil, expiresAt                                       | key unique, TTL                                                 |
| organizations       | name, slug, timezone, country, plan {tier, trialEndsAt}, hasDemoData                                    | slug unique                                                     |
| memberships         | organizationId, userId, role                                                                            | (organizationId, userId) unique                                 |
| invitations         | organizationId, email, role, tokenHash, status, expiresAt                                               | tokenHash unique; one pending per (org, email)                  |
| properties          | organizationId, name, address, timezone, unitType, status, isDemo                                       | (org, status, name)                                             |
| channel_connections | organizationId, propertyId, channel, urlEncrypted, urlFingerprint, health, nextSyncAt, lease            | (org, property, fingerprint) unique; (paused, nextSyncAt)       |
| sync_runs           | connectionId, trigger, status, stats, error                                                             | (org, startedAt); TTL 90 days                                   |
| export_feeds        | organizationId, propertyId, destination, tokenHash, tokenEncrypted                                      | tokenHash unique; (org, property, destination) unique           |
| reservations        | organizationId, propertyId, kind, status, source, channel, checkIn, checkOut, connectionId, externalUid | (org, connection, uid) unique partial; (org, property, checkIn) |
| conflicts           | organizationId, propertyId, key, type, status, overlap                                                  | (org, key) unique                                               |
| property_compliance | organizationId, propertyId, jurisdiction, capOverride, registrationNumber, priorNights                  | (org, property) unique                                          |
| alerts              | organizationId, key, type, severity, status, active                                                     | (org, key) unique where active                                  |
| activity_events     | organizationId, type, actor, summary, entity                                                            | (org, createdAt); TTL 400 days                                  |

All schemas use `strict: 'throw'` and `strictQuery: 'throw'`. No multi-document transactions are required: writes are idempotent and compensating where needed (e.g. workspace creation, or a property or membership that took the workspace past its plan limit). Indexes are created automatically outside production; in production they are applied deliberately (see [operations](#6-operations)).

### Secrets and personal data

- Calendar URLs: AES-256-GCM (key `DATA_ENCRYPTION_KEY`, organization id as associated data) + HMAC fingerprint (`DATA_HMAC_KEY`); only a non-secret hint is ever returned.
- Export tokens: SHA-256 hash for lookup, encrypted copy so members can copy the URL again.
- Logs: structured JSON via pino; cookies, authorization/CSRF headers, set-cookie, request bodies, passwords, tokens and URLs are redacted, and `/feeds/<token>` is masked in request URLs.
- Data minimisation: phone digits and descriptions from feeds are discarded; only dates, summary text and platform confirmation codes are stored.

## 4. Frontend

The web app lives in stayledger-web; its decision records 0006–0008 are in that repository's `docs/decisions/`.

- **Rendering:** 0006 (stayledger-web). Marketing routes are prerendered; the product is client-rendered.
- **Change detection:** zoneless with OnPush by default (Angular 22). State lives in signals; components read data with `resource()`/promises from the API services.
- **API layer:** `core/data/*-api.ts` — one typed service per domain, one method per endpoint, built on `HttpClient` with relative `/api/v1` URLs so XSRF headers are added automatically. `core/api/api.ts` turns problem details into `ApiError` (status, code, field errors).
- **Session & workspace:** `SessionStore` mirrors `GET /auth/session` (the cookie itself is httpOnly). `OrgContext` resolves `:orgId`, exposes the member's role and `can(permission)`. Guards: `authGuard`, `guestGuard`, `appEntryGuard`, `orgGuard`, `permissionGuard`. A 401 on an authenticated call clears the session and redirects to sign-in.
- **Routing:** lazy feature route files under `features/*`; the authenticated shell wraps `/app/:orgId/**`.
- **Forms:** typed Reactive Forms (0008, stayledger-web).
- **Design system:** 0007 and `docs/design/design-system.md` in stayledger-web.

## 5. Security model

| Threat                            | Mitigation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-tenant access (IDOR)        | TenantGuard membership check → 404; `scoped()` on every query; `strictQuery: 'throw'`; e2e tests per route                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Privilege escalation              | Permission map in contracts; role-rank checks for member changes; last-owner protection; pending invitations are revoked when their sender leaves or is demoted, and an invitation is only accepted while its sender may still grant its role; resending an invitation needs the same rank as sending it and makes the resender its sender                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Session theft via XSS             | httpOnly cookie; strict CSP on the API; Angular template escaping; no `innerHTML` with user data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| CSRF                              | SameSite=Lax + double-submit token on every unsafe method                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Brute force / credential stuffing | Per-IP throttling; per-address limit of 5 password checks (sign-in, email verification and password change), each reserved atomically before it runs and counted as failed unless the password is correct; the check that reaches the limit sets the 15-minute lock in the same write, so the lock also expires when that request never finishes; the guess that locks a password change also ends that session; constant-time dummy verify for unknown accounts                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Account enumeration               | Identical responses for sign-up, resend and forgot-password; sign-in failures and locks look the same for unknown addresses. Accepted risk: signing up and then signing in with the same password tells a verified account (401) from a new or unverified address (403 `email_not_verified`, which the sign-in page needs to offer a new link); each probe emails the address owner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Account pre-hijacking             | Until an address is verified, the latest sign-up replaces the name and password of earlier ones and their links stop working. Following a link asks for the password chosen at that sign-up, checked against the per-address attempt limit; a wrong one answers 422 and leaves the link usable. So a link alone, such as the one a later sign-up by someone else sends to the owner's inbox, confirms nothing; an owner who does not know the password resets it, which proves the inbox and replaces it. Verifying applies the name and password of the confirmed sign-up, ends all sessions and lifts any lock; on an address that is already verified, a valid link and the account's current password just sign in. A password reset sets the password and confirms the address in one write (a concurrent sign-up cannot replace it in between) and discards pending confirmation links |
| Plan-limit bypass                 | Property and seat limits checked again after the write (and undone when exceeded), on restore, invitation resend and acceptance; demo properties cannot carry real calendars or export feeds, and the hub links the demo creates are samples that answer 404, so a demo property cannot work as an extra listing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| SSRF via feed URLs                | Scheme allow-list, public-unicast-only resolved IPs, socket pinned to validated IP, re-validated redirects, size and time caps                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Hostile feed content (DoS)        | At most 5,000 events read; time zones defined in a feed accept only the yearly rule forms real zones use (BYMONTH, BYDAY and BYMONTHDAY with short lists, changing at most once a year), are cut off after 2105 and apply up to 2100; all of a feed's zones share one budget, counted in observances and in the years ical.js steps through, and charged before ical.js expands anything                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Injection                         | DTO validation with whitelisting; Mongoose casting; escaped regex for search; no raw query operators from input                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Credential leakage                | Encrypted calendar URLs and export tokens; hashed session/verification/reset/invitation tokens; log redaction                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Abuse of public feed endpoint     | 256-bit tokens, hashed lookup, rate limit, revocation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## 6. Operations

- **Deploy:** static web build on a CDN or the nginx image from stayledger-web; the API as a container (`Dockerfile` in stayledger-api); MongoDB Atlas (replica set) or self-managed replica set; SMTP provider for email.
- **Configuration:** environment variables validated at boot (`src/config/env.ts`); the process refuses to start on invalid configuration and enforces production rules (secure cookies, SMTP, no private feed fetching, rate limits on).
- **Indexes and schema changes:** `autoIndex` is off in production. Apply index changes with `pnpm db:sync-indexes` during deploy. Schema changes follow expand → migrate → contract: add fields with defaults, backfill with an idempotent script, then remove old fields in a later release.
- **Scaling:** stateless API instances behind a load balancer (`TRUST_PROXY_HOPS` for correct client IPs); the sync scheduler coordinates through MongoDB leases.
- **Health:** `GET /api/v1/health` (liveness) and `/api/v1/health/ready` (database ping).

## 7. Testing

- **Contracts:** unit tests for date maths.
- **API:** unit tests for pure logic (crypto, parsing, classification, conflict detection, compliance maths); end-to-end tests boot the real application with the production HTTP pipeline against a MongoDB replica set (mongodb-memory-server), one database per test file, and cover auth flows, tenant isolation, permissions, sync, export feeds, conflicts, compliance and demo data.
- **Web:** Vitest unit tests for services, formatters and components; build verifies prerendering.
