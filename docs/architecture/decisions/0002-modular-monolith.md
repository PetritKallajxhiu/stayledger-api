# 0002 — NestJS modular monolith with an in-process event bus

**Status:** Accepted (2026-10-18)

## Context

The MVP has a handful of domains (auth, organizations, properties, channels/sync, reservations/conflicts, compliance, alerts, dashboard) and a team of one to three engineers. Domains react to each other's changes: a sync that imports reservations must trigger conflict detection, compliance alerts and activity entries.

## Decision

- One deployable NestJS 12 application (ESM) with one module per business domain.
- Modules talk through exported services and two kinds of seams:
  - **Domain events** (`common/events`): a typed, in-process `EventBus`. Publishers await handlers, so an HTTP response returns only after conflicts and alerts are up to date. A failing handler is logged and does not stop the others.
  - **Ports** (`compliance/compliance-ports.ts`): abstract classes that let one module ask another for a capability without importing its implementation, which keeps the module graph acyclic.
- Cross-cutting services (alerts, activity, tenancy, crypto, clock, mail) live in global modules.

## Alternatives considered

- **Microservices**: independent scaling and deploys are not needed at this size; they would add network failure modes, distributed transactions and operational cost.
- **A message broker (Redis/BullMQ, RabbitMQ)**: useful when work must survive restarts or fan out across machines. Our event handlers are idempotent recomputations, and the sync scheduler persists its state in MongoDB (see [0010](0010-mongo-lease-scheduler.md)), so a broker would add infrastructure without fixing a real problem yet.

## Consequences

- Simple local development and deployment: one API process plus MongoDB.
- Event handlers must stay idempotent (they recompute from data), because an in-process event is lost if the process dies mid-handler; the next sync or edit recomputes.
- Extracting a module later is possible because modules already communicate through events and ports rather than reaching into each other's models.
