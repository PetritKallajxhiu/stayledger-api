# 0010 — MongoDB lease-based scheduler instead of a queue service

**Status:** Accepted (2026-10-18)

## Context

Every calendar connection must be fetched on an interval (10–30 minutes depending on the plan), with backoff after failures, without fetching the same feed twice concurrently when several API instances run.

## Decision

Each connection stores `nextSyncAt`, `leaseUntil` and `leaseOwner`. Every 30 seconds each API instance claims due connections one at a time with an atomic `findOneAndUpdate` (`nextSyncAt <= now` and the lease expired), processes up to `SYNC_CONCURRENCY` at once, and releases the lease. A crashed worker's lease expires after two minutes.

## Alternatives considered

- **BullMQ on Redis** or a managed queue: richer retry and observability tooling, but another stateful service to run, secure and back up. The work here is periodic polling whose state already lives in MongoDB.
- **A single cron process**: a single point of failure and no horizontal scaling.

## Consequences

- No extra infrastructure; scaling out means running more API instances.
- Throughput is bounded by MongoDB claim queries; at about 1 claim per connection per interval this is negligible below hundreds of thousands of connections. Beyond that, move polling to dedicated workers or a queue without changing the sync service.
- `SYNC_SCHEDULER_ENABLED=false` disables polling on an instance (used by tests and the seed script).
