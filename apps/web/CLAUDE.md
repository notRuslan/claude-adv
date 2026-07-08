# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands (run from `apps/web`, or from repo root with `--workspace=apps/web`)

```bash
npm run dev              # next dev — local dev server
npm run build            # next build — production build
npm run start            # next start — serve the production build
npm run lint              # eslint
npm run format            # prettier --write .
npm run format:check       # prettier --check .
```

There is no test runner configured yet.

## Architecture

- Next.js App Router, TypeScript, path alias `@/*` → `src/*`.
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`).
- ESLint config (`eslint.config.mjs`) is flat-config based: `eslint-config-next` (`core-web-vitals` + `typescript`) plus `eslint-config-prettier` to disable stylistic rules that conflict with Prettier.
- This is currently the unmodified output of `create-next-app` — no custom architecture (routing conventions, data-fetching patterns, state management) has been introduced yet.

## Keeping documentation current

When routing conventions, data-fetching patterns, state management, or other architectural decisions are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.
