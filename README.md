# Stayledger API

**One calm ledger of every stay.** Stayledger is a multi-tenant SaaS for short-term-rental hosts and small property managers who list the same homes on several platforms (Airbnb, Booking.com, Vrbo, Agoda, Holidu and more). It:

- pulls every platform's **iCal calendar** into one timeline,
- **detects double bookings** and overlaps across platforms and alerts the team,
- **monitors calendar feeds** (failing, stale or suspiciously emptied feeds) with a full sync history,
- publishes **hub export feeds** so each platform blocks dates booked elsewhere (with echo prevention),
- **counts nights per home across every platform** against local limits (London 90, Paris 90, Amsterdam 30/15) and tracks registration numbers, optionally closing every platform when the limit is reached.

It is deliberately **not** a channel manager: direct API access to Airbnb, Booking.com and Vrbo is limited to approved partners (see [integration feasibility](docs/product/integration-feasibility.md)). Stayledger uses the calendar links every host already has: no passwords, no scraping. It detects and alerts; it cannot prevent double bookings, because each platform reads calendars on its own schedule (Airbnb about every 3 hours).

This repository holds the **NestJS API**, the shared **API contracts** (`contracts/`) and the product and architecture documentation. The Angular web app is in **stayledger-web**, normally cloned next to this one ([why two repositories](docs/architecture/decisions/0011-separate-repositories.md)).

## Status

MVP under active development. See the [implementation plan](docs/plan/implementation-plan.md). No payment provider is integrated; pricing is provisional ([billing plan](docs/architecture/billing.md)).

## Documentation

|                         |                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Product discovery       | [docs/product/discovery.md](docs/product/discovery.md)                             |
| Integration feasibility | [docs/product/integration-feasibility.md](docs/product/integration-feasibility.md) |
| Architecture overview   | [docs/architecture/overview.md](docs/architecture/overview.md)                     |
| Decision records        | [docs/architecture/decisions/](docs/architecture/decisions/README.md)              |
| Design system           | `docs/design/design-system.md` in stayledger-web                                   |
| Implementation plan     | [docs/plan/implementation-plan.md](docs/plan/implementation-plan.md)               |

## Tech stack

NestJS 12 (ESM) · MongoDB 8 with Mongoose 9 · TypeScript 6.0 · pnpm 12 · Vitest · ESLint + Prettier · Docker. (Web: Angular 22, in stayledger-web.)

```
src/         NestJS REST API (/api/v1)
test/        End-to-end tests (real app + MongoDB replica set)
contracts/   @stayledger/contracts: shared API types, catalogs and date maths
docs/        Product, architecture, decisions, billing and plan
```

### Contracts

This repository owns `contracts/`. The web app keeps an identical copy: after changing contracts here, run `pnpm contracts:sync` in stayledger-web and commit it there with the matching web change. See [contracts/README.md](contracts/README.md).

## Getting started

### Prerequisites

- Node.js **24.15 or newer on the 24.x line** (`.nvmrc` pins 24.22.0): `nvm install && nvm use`
- pnpm 12 via Corepack: `corepack enable pnpm`
- MongoDB 8: a local `mongod` on `127.0.0.1:27017`, **or** Docker (`docker compose up -d mongo mailpit`)

### Install and configure

```bash
pnpm install
```

```bash
cp .env.example .env
```

Then set `DATA_ENCRYPTION_KEY` and `DATA_HMAC_KEY` in `.env` to two different values from `openssl rand -base64 32`.

### Run

```bash
pnpm dev
```

This builds the contracts, then runs the contracts watcher and the API on http://localhost:3000 (OpenAPI docs at http://localhost:3000/api/docs). To use the product in a browser, start the web app from stayledger-web (`pnpm dev`, http://localhost:4200), which proxies `/api` to this API.

With `MAIL_TRANSPORT=log` (the default), verification and invitation emails are printed in the API log, so you can follow the links (the verification page asks for the password you signed up with). With Mailpit (`docker compose up -d mailpit`, `MAIL_TRANSPORT=smtp`, `SMTP_URL=smtp://127.0.0.1:1025`) they appear at http://localhost:8025.

### Demo data

Every workspace can load realistic demo data from the onboarding screen (four homes in Amsterdam, London, Paris and Lisbon with platform calendars, a double booking, a failing feed and night-cap alerts). Demo data is generated in-process and never touches the network; it can be removed with one click.

To create a local user and workspace with demo data from the command line:

```bash
pnpm seed
```

The seed prints the sign-in email and, unless you set `SEED_USER_PASSWORD`, a generated password for local use.

## Scripts

| Command                             | What it does                                              |
| ----------------------------------- | --------------------------------------------------------- |
| `pnpm dev`                          | Contracts watcher + API in watch mode                     |
| `pnpm build`                        | Builds contracts and the API                              |
| `pnpm typecheck`                    | TypeScript checks (API, tests, contracts)                 |
| `pnpm lint`                         | ESLint (API and contracts)                                |
| `pnpm test`                         | Unit tests (API and contracts)                            |
| `pnpm test:e2e`                     | End-to-end tests against an in-memory MongoDB replica set |
| `pnpm format` / `pnpm format:check` | Prettier                                                  |
| `pnpm seed`                         | Local demo user, workspace and data                       |
| `pnpm db:sync-indexes`              | Applies MongoDB index changes (run on deploy)             |

## Testing

- **Unit tests** cover pure logic: date maths, crypto, iCal parsing and classification, conflict detection and compliance calculations.
- **End-to-end API tests** boot the real application with the production HTTP pipeline (CSRF, sessions, validation, problem details) against a MongoDB replica set (`mongodb-memory-server`), with one database per test file. They cover authentication flows, tenant isolation (404 for foreign workspaces on every route), role permissions, sync behaviour against a local feed server, export feeds, conflicts, compliance and demo data. Set `MONGODB_TEST_URI` to use an existing MongoDB instead of the in-memory one.

## Docker

```bash
docker compose up -d
```

starts MongoDB (single-node replica set) and Mailpit. To run the API in a container too:

```bash
DATA_ENCRYPTION_KEY="$(openssl rand -base64 32)" DATA_HMAC_KEY="$(openssl rand -base64 32)" docker compose --profile app up -d --build
```

Then, for the whole product, run `docker compose up --build` in stayledger-web and open http://localhost:8080. The web container joins this project's `stayledger` network and proxies `/api` to the API.

## Security

See the security model in the [architecture overview](docs/architecture/overview.md#5-security-model). In short: httpOnly session cookies with CSRF protection, Argon2id passwords, email verification, lockout and rate limiting, tenant isolation enforced on the server, encrypted calendar URLs, revocable export feed tokens, SSRF-safe feed fetching, redacted structured logs, and data minimisation (no guest phone digits or payment data stored).

## Known limitations

- iCal feeds carry dates only; guest names, counts and prices are entered manually.
- Booking.com and Vrbo do not offer iCal to properties managed through a channel manager.
- Platform feed formats are undocumented; behaviour must be confirmed with live listings before launch (see the live-feed test list in the integration feasibility document).
- No billing, MFA or CSV imports yet.
