# Architecture decision records

Short records of decisions that shape the codebase, with the alternatives considered. A decision is changed by writing a new record that supersedes the old one.

Numbers are shared with stayledger-web: records about the web app (0006–0008) live in that repository's `docs/decisions/`.

| #                                         | Decision                                                                      | Status             |
| ----------------------------------------- | ----------------------------------------------------------------------------- | ------------------ |
| [0001](0001-ical-first-integrations.md)   | Integrate through iCal feeds and host exports, not OTA APIs                   | Accepted           |
| [0002](0002-modular-monolith.md)          | NestJS modular monolith with an in-process event bus                          | Accepted           |
| [0003](0003-pnpm-workspaces-over-nx.md)   | pnpm workspaces instead of Nx                                                 | Superseded by 0011 |
| [0004](0004-server-side-sessions.md)      | Server-side sessions in httpOnly cookies with double-submit CSRF              | Accepted           |
| [0005](0005-shared-collection-tenancy.md) | Shared collections scoped by `organizationId`                                 | Accepted           |
| 0006                                      | Prerendered marketing pages, client-rendered product                          | In stayledger-web  |
| 0007                                      | In-house design system on Tailwind CSS v4, Angular CDK and Angular Aria       | In stayledger-web  |
| 0008                                      | Typed Reactive Forms for product forms                                        | In stayledger-web  |
| [0009](0009-sync-semantics.md)            | iCal import semantics: cancellations, anomalies and echoes                    | Accepted           |
| [0010](0010-mongo-lease-scheduler.md)     | MongoDB lease-based scheduler instead of a queue service                      | Accepted           |
| [0011](0011-separate-repositories.md)     | Separate repositories for the API and the web app, contracts owned by the API | Accepted           |
