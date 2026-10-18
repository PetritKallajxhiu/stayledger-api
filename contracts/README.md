# @stayledger/contracts

Framework-free API contracts: request and response types, catalogs (platforms, plans, roles and permissions, jurisdictions) and date maths. The API and the web app both import them as `@stayledger/contracts`.

**stayledger-api owns this package.** stayledger-web keeps an identical copy in its own `contracts/` folder:

- Change contracts here, in stayledger-api, together with the API change that needs them.
- Then, in stayledger-web, run `pnpm contracts:sync` (copies `../stayledger-api/contracts`) and commit the result with the matching web change. `pnpm contracts:check` fails while the copies differ.

Both apps compile the TypeScript sources directly during development and tests (the `@stayledger/source` export condition). The API's production build runs on the compiled `dist/` (`pnpm contracts:build`).
