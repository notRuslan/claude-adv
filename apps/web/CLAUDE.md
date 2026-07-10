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
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/register/page.tsx`).
- ESLint config (`eslint.config.mjs`) is flat-config based: `eslint-config-next` (`core-web-vitals` + `typescript`) plus `eslint-config-prettier` to disable stylistic rules that conflict with Prettier.
- UI library: **HeroUI v3** (`@heroui/react`, `@heroui/styles`), built on **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/postcss`, `postcss.config.mjs`). `src/app/globals.css` imports `tailwindcss` then `@heroui/styles` (order matters). No `HeroUIProvider` is needed (v3 requires none). HeroUI components use the compound-component pattern (`Card.Header`, `Form`, `TextField` + `Label`/`Input`/`FieldError`, etc.) and `onPress` instead of `onClick`; fetch component docs before adding new ones rather than relying on v2-era assumptions.
- Client-side pages that call the API (e.g. `register`) read `process.env.NEXT_PUBLIC_API_URL` (configured in `.env.local`; see `.env.example` as a template and root `CLAUDE.md` for details) and `fetch` the Nest.js backend directly from the browser; no server actions or route handlers are used yet.
- No global state management has been introduced; auth state is a plain `localStorage` token read/write in the page component that needs it.

## Keeping documentation current

When routing conventions, data-fetching patterns, state management, or other architectural decisions are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.
