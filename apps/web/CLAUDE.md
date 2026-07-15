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
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/register/page.tsx`, `src/app/login/page.tsx`). `/` is a protected dashboard (redirects to `/login` if unauthenticated), `/register` and `/login` are public.
- ESLint config (`eslint.config.mjs`) is flat-config based: `eslint-config-next` (`core-web-vitals` + `typescript`) plus `eslint-config-prettier` to disable stylistic rules that conflict with Prettier.
- UI library: **HeroUI v3** (`@heroui/react`, `@heroui/styles`), built on **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/postcss`, `postcss.config.mjs`). `src/app/globals.css` imports `tailwindcss` then `@heroui/styles` (order matters). No `HeroUIProvider` is needed (v3 requires none). HeroUI components use the compound-component pattern (`Card.Header`, `Form`, `TextField` + `Label`/`Input`/`FieldError`, etc.) and `onPress` instead of `onClick`; fetch component docs before adding new ones rather than relying on v2-era assumptions.
- Client-side pages that call the API (e.g. `register`) read `process.env.NEXT_PUBLIC_API_URL` (configured in `.env.local`; see `.env.example` as a template and root `CLAUDE.md` for details) and `fetch` the Nest.js backend directly from the browser; no server actions or route handlers are used yet.
- No global state management has been introduced; auth state is a plain `localStorage` token (`accessToken`) read/write in the page component that needs it. `src/lib/auth.ts` centralizes reading/clearing the token and decoding the current user (`{ userId, email }`) from the JWT payload client-side (no `/auth/me` endpoint exists — the JWT already carries `sub`/`email`, see `apps/api/src/auth/auth.service.ts`). Route protection (e.g. on `/`) is a client-side `useEffect` check on mount that redirects to `/login` via `router.replace` when no valid token is found — there is no middleware or cookie-based auth, since the token lives in `localStorage`, which the server cannot read before render.

## UI change verification (mandatory)

Any change that affects UI (markup, styles, layout, components, pages) is **not considered complete** until both of the following are done:

1. **Visual testing via Playwright MCP.** The dev server is assumed to already be running — do not start it yourself. Navigate to the affected page(s) with the Playwright MCP tools, exercise the changed behavior (including relevant states: empty, error, loading, hover/focus where applicable), and take screenshots to confirm the change renders and behaves as intended.
2. **Review against the `ui-ux-pro-max` skill.** Check the change against its guidance (layout, color, typography, accessibility, UX patterns) before declaring the task done.

Skipping either step means the task is not finished, even if the code compiles and lints cleanly.

## Keeping documentation current

When routing conventions, data-fetching patterns, state management, or other architectural decisions are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.

All screenshots save to /screenshots folder
