# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

This application is called **Video Meetings**.

## Repository structure

This is an npm-workspaces monorepo with two independent applications:

- `apps/web` — Next.js frontend (App Router, TypeScript). See `apps/web/CLAUDE.md`.
- `apps/api` — Nest.js backend (TypeScript). See `apps/api/CLAUDE.md`.

Each app has its own `package.json`, ESLint config, and Prettier config — they are not shared at the root. Dependencies are hoisted to the root `node_modules` by npm workspaces.

## Commands (run from repo root)

```bash
npm install              # install deps for all workspaces

npm run dev:web           # next dev (apps/web)
npm run dev:api           # nest start --watch (apps/api)

npm run build              # build both apps
npm run build:web
npm run build:api

npm run lint                # lint both apps (--if-present)
npm run lint:web
npm run lint:api

npm run format               # format both apps (--if-present)
```

Any per-app script can also be run via `npm run <script> --workspace=apps/web` (or `apps/api`), or by `cd`-ing into the app directory directly.

## Architecture notes

- The two apps are fully independent — no shared package/lib between them yet. There is no cross-app import boundary to maintain.
- `apps/web` uses HeroUI v3 (`@heroui/react`) on Tailwind CSS v4 for UI, and has a `/register` page that makes the first cross-app call to `apps/api` (`POST /auth/register`). This integration is configured via `NEXT_PUBLIC_API_URL` env var (set in `apps/web/.env.local`, with `.env.example` as a template). `apps/api` has CORS enabled via `app.enableCors()` in `src/main.ts` to allow this cross-origin call. See `apps/web/CLAUDE.md` for details. `apps/api` splits auth concerns into a token-focused `AuthModule` (login/registration endpoints, JWT) and a `UsersModule` owning the `User` entity, communicating via `@nestjs/cqrs` `CommandBus`/`QueryBus` — both backed by Prisma/Postgres; see `apps/api/CLAUDE.md` for details. Consult each app's own CLAUDE.md for framework-specific conventions before adding code.
- The root `docker-compose.yml` runs a Postgres instance (`purple-claude-expert-postgres`) used by `apps/api` in development and for its e2e tests. Start it with `docker compose up -d` before running `apps/api` or its e2e suite.

## Keeping documentation current

Whenever a change introduces or alters architecture — new modules, shared packages, cross-app boundaries, routing/data-fetching conventions, state management, build/deploy topology — update this file and the relevant app-level `CLAUDE.md` in the same change. Stale docs are worse than no docs: don't leave this file describing a structure the code no longer has.
