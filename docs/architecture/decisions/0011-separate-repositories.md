# 0011 — Separate repositories for the API and the web app

**Status:** Accepted (2026-10-18). Supersedes [0003](0003-pnpm-workspaces-over-nx.md).

## Context

The code started as one pnpm workspace with three packages: the Angular app, the NestJS API and `@stayledger/contracts` (shared request and response types, catalogs and date maths). The team asked for the API and the web app to live in two separate repositories, so each can be cloned, built, released and deployed on its own.

The web app depends on the contracts for every API call, so the split has to keep both sides compiling against the same types.

## Decision

- **stayledger-api** holds the NestJS API and **owns** `contracts/`. The system documentation (product, architecture, billing, plan and decision records other than the web ones) lives here.
- **stayledger-web** holds the Angular app, the design system documentation and the web decision records (0006–0008). Its `contracts/` folder is an identical copy, updated with `pnpm contracts:sync` (copies `../stayledger-api/contracts`); `pnpm contracts:check` fails while the two differ.
- Each repository is a small pnpm workspace: the app is the root package and `contracts/` is a local package, so source files keep importing `@stayledger/contracts` unchanged. Each has its own lockfile, CI workflow, Dockerfile and Prettier, ESLint and editor settings.
- Docker: stayledger-api's compose file names its network `stayledger`; stayledger-web's compose file joins it, and its nginx image proxies `/api` to `API_UPSTREAM` (default `http://api:3000`), so the browser still sees one site.
- Decision record numbers are shared across both repositories.

## Alternatives considered

- **Keep one repository (status quo).** Atomic changes across API, contracts and web, one CI run. Rejected because separate repositories were requested; it remains the simpler option if the team changes its mind.
- **Publish contracts as a versioned package** (private registry or Git dependency). Gives exact versioning, but needs a registry and a release step for every contract change before the web app can use it. Worth revisiting when there is a deployment pipeline with a private registry.
- **Generate a web client from the API's OpenAPI document.** Removes the copy, but loses the shared runtime catalogs (plans, platforms, permissions, jurisdictions) and date maths that the web app uses directly.
- **Link the web app to `../stayledger-api/contracts`.** No copy, but the web repository would no longer build, test or run CI on its own.

## Consequences

- A contract change is two commits: one in stayledger-api, then `pnpm contracts:sync` and a commit in stayledger-web. Release the API first when a change is additive; both together when it is breaking.
- The copy can drift. `pnpm contracts:check` catches this when both repositories are cloned side by side; CI in stayledger-web cannot check it on its own, because it does not have the API repository.
- The API is tested against contracts by its own unit and e2e tests; the web app by its own unit tests. An end-to-end check across both repositories (for example a scheduled job that checks out both and runs `contracts:check`) is not set up yet.
