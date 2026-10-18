# 0003 — pnpm workspaces instead of Nx

**Status:** Superseded by [0011](0011-separate-repositories.md) (2026-10-18). The reasons for not using Nx still hold.

## Context

The repository holds three packages: `apps/web` (Angular 22), `apps/api` (NestJS 12) and `packages/contracts` (shared TypeScript types). Nx was suggested as a monorepo tool.

Checked on 2026-10-18:

- `@nx/nest` 23.3.0 (latest, and 24.0.0-beta.2) declares `@nestjs/core >=10 <12` and generates Nest 11 projects. It does not support Nest 12.
- `@nx/angular` 23.3 supports Angular 22.
- pnpm 12 provides topological `pnpm -r run`, `--filter`, catalogs for shared versions, and workspace protocol linking.

## Decision

Use plain pnpm 12 workspaces. Each app keeps its native CLI (Angular CLI, Nest CLI). Shared versions (TypeScript 6.0.3, Vitest, Prettier, `@types/node`) live in the pnpm catalog.

The contracts package is built to `dist` for production and exposes a custom export condition `@stayledger/source` that points at `src`. TypeScript, Vitest and the Angular build resolve that condition, so development never waits for a contracts build.

## Consequences

- No plugin lockstep: Angular and Nest can each upgrade on their own schedule.
- No affected-only builds or remote caching. With three packages, full CI runs in minutes; if that changes, Nx can be added in package-based mode (`nx init`) or Turborepo, without restructuring.
- TypeScript stays pinned to 6.0.x: Angular 22 requires `>=6.0 <6.1`, and the Nest CLI needs the compiler API that TypeScript 7 does not ship yet.
