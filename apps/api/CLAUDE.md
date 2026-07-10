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
npm run test:e2e             # jest --config ./test/jest-e2e.json --runInBand — e2e tests
```

To run a single unit test file: `npx jest src/app.controller.spec.ts`. To run a single e2e test file: `npx jest --config ./test/jest-e2e.json test/app.e2e-spec.ts`.

`test:e2e` runs Jest with `--runInBand`: every `*.e2e-spec.ts` file boots its own `AppModule` against the same real dev Postgres and truncates shared tables in `beforeEach`. Running spec files in parallel workers (Jest's default) races those truncations across files and produces spurious failures; `--runInBand` forces suites to run one at a time so each file's setup/teardown against the shared database stays isolated.

## Architecture

- Standard Nest.js module structure: `AppModule` (`src/app.module.ts`) wires together controllers and providers; `main.ts` bootstraps the app via `NestFactory`.
- Unit tests (`*.spec.ts`) live next to the source file they test; the Jest `rootDir` is `src`. E2e tests live in `test/` with their own Jest config (`test/jest-e2e.json`).
- ESLint (flat config, `eslint.config.mjs`) uses `typescript-eslint` plus `eslint-plugin-prettier`/`eslint-config-prettier`, so `npm run lint` also enforces Prettier formatting (via `--fix`).
- Validation is enforced globally via a `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) registered as an `APP_PIPE` provider in `AppModule` — applies to both the real bootstrap (`main.ts`) and Nest testing modules (e2e tests), so no per-test setup is needed.
- `.env` (gitignored, not committed) holds `DATABASE_URL`, `JWT_SECRET`, and `PORT` (set to `3001` in development to avoid colliding with `apps/web`'s default port 3000; `apps/web`'s `.env.example` assumes the API runs on port 3001); it's loaded via `import 'dotenv/config'` at the top of `app.module.ts`, which must stay the first import in that file so env vars are populated before other modules (e.g. `AuthModule`'s `JwtModule.register(...)`) read `process.env` during module evaluation.

### Database — Prisma

- ORM is Prisma (`prisma/schema.prisma`), targeting the Postgres instance defined in the repo-root `docker-compose.yml`. Prisma 7 requires `prisma.config.ts` (not the schema file) for CLI datasource config, and a driver adapter (`@prisma/adapter-pg`) for the runtime `PrismaClient` — see `src/prisma/prisma.service.ts`.
- `PrismaModule` (`src/prisma/`) is `@Global()` and exports `PrismaService` (a `PrismaClient` subclass that connects/disconnects with the Nest module lifecycle).
- Migrations: `npx prisma migrate dev --name <name>` (requires the `postgres` container from the root `docker-compose.yml` running). Regenerate the client with `npx prisma generate` after schema changes.

### Auth module

- `AuthModule` (`src/auth/`) exposes `POST /auth/register` and `POST /auth/login`, both accepting `{ email, password }` and returning `{ accessToken }` (JWT via `@nestjs/jwt`).
- `register` creates a new `User` (bcrypt-hashed password), rejecting an already-registered email with `409`. `login` only looks up an existing user and never creates one, rejecting with `401` on a missing user or wrong password. Request bodies are validated with `class-validator` DTOs (`src/auth/dto/`).
- `AuthModule` also provides route protection for other modules: `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) is a hand-written `CanActivate` (no Passport dependency) that reads the `Authorization: Bearer <token>` header, verifies it via the shared `JwtService`, and attaches `{ userId, email }` to `request.user`. The `@CurrentUser()` param decorator (`src/auth/decorators/current-user.decorator.ts`) reads it back out. `AuthModule` exports both `JwtModule` and `JwtAuthGuard` so other modules can `imports: [AuthModule]` and use `@UseGuards(JwtAuthGuard)` + `@CurrentUser()` without redeclaring JWT config.
- e2e coverage: `test/auth.e2e-spec.ts`, truncating the `user` table (via `PrismaService`) between tests against the real dev Postgres.

### Meetings module

- `MeetingsModule` (`src/meetings/`) exposes `POST /meetings`, `GET /meetings`, and `GET /meetings/:id`, all protected by `JwtAuthGuard` — every route requires a valid `Authorization: Bearer <token>` header (`401` otherwise) and acts on the current user via `@CurrentUser()`.
- `POST /meetings` accepts `{ title, date, participants }` (`CreateMeetingDto`; `date` is an ISO date string, `participants` is a list of participant emails). The caller becomes the `Meeting`'s organizer. Every participant email must belong to an existing `User`, or the request is rejected with `400`.
- `GET /meetings` returns meetings where the current user is either the organizer or a participant.
- `GET /meetings/:id` returns `404` if the meeting doesn't exist, `403` if it exists but the current user is neither its organizer nor a participant, otherwise the meeting.
- Data model: `Meeting` (`prisma/schema.prisma`) has an `organizer` (`User`, required) and a `participants` many-to-many relation to `User`; both relations are Prisma-named (`OrganizedMeetings` / `MeetingParticipants`) since they both point at `User`.
- e2e coverage: `test/meetings.e2e-spec.ts`, truncating `meeting` then `user` between tests against the real dev Postgres — see the note below on running e2e tests serially.

## Keeping documentation current

When new modules, providers, or cross-cutting conventions (guards, interceptors, DTOs/validation, auth) are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.
