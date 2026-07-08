# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands (run from `apps/api`, or from repo root with `--workspace=apps/api`)

```bash
npm run start              # nest start
npm run start:dev           # nest start --watch
npm run start:debug          # nest start --debug --watch
npm run start:prod            # node dist/main (after build)
npm run build              # nest build

npm run lint              # eslint "{src,apps,libs,test}/**/*.ts" --fix
npm run format            # prettier --write "src/**/*.ts" "test/**/*.ts"

npm run test               # jest — all unit tests
npm run test:watch          # jest --watch
npm run test:cov             # jest --coverage
npm run test:debug            # jest with --inspect-brk, for attaching a debugger
npm run test:e2e             # jest --config ./test/jest-e2e.json — e2e tests
```

To run a single unit test file: `npx jest src/app.controller.spec.ts`. To run a single e2e test file: `npx jest --config ./test/jest-e2e.json test/app.e2e-spec.ts`.

## Architecture

- Standard Nest.js module structure: `AppModule` (`src/app.module.ts`) wires together controllers and providers; `main.ts` bootstraps the app via `NestFactory`.
- Unit tests (`*.spec.ts`) live next to the source file they test; the Jest `rootDir` is `src`. E2e tests live in `test/` with their own Jest config (`test/jest-e2e.json`).
- ESLint (flat config, `eslint.config.mjs`) uses `typescript-eslint` plus `eslint-plugin-prettier`/`eslint-config-prettier`, so `npm run lint` also enforces Prettier formatting (via `--fix`).
- This is currently the unmodified output of `nest new` — no custom modules, providers, or cross-cutting conventions (guards, interceptors, DTOs/validation) have been introduced yet.

## Keeping documentation current

When new modules, providers, or cross-cutting conventions (guards, interceptors, DTOs/validation, auth) are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.
