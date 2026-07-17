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
npm run test:e2e           # playwright test — e2e suite (see "End-to-end testing" below)
```

## Architecture

- Next.js App Router, TypeScript, path alias `@/*` → `src/*`.
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/register/page.tsx`, `src/app/login/page.tsx`, `src/app/meetings/[id]/page.tsx`). `/` is a protected dashboard (redirects to `/login` if unauthenticated) listing the current user's meetings as clickable cards; `/register` and `/login` are public; `/meetings/[id]` is a protected meeting details page (same client-side auth-guard pattern as `/`) showing the meeting's title/date and its file list (name, size, upload date), with `«Файлы пока не загружены»` as the empty state. `403`/`404` responses from `GET /meetings/:id` render an in-page message (`«Доступ запрещён»`/`«Встреча не найдена»`) rather than using Next.js `not-found`/`error` boundaries, matching the rest of the app's client-side-only route protection.
- `/meetings/[id]` also renders an upload block ("Загрузить файл") above the file list, visible only when the current user is the meeting's organizer (`meeting.organizerId === currentUser.userId`). It's a plain `<input type="file">` (styled via `.uploadInput` in `page.module.css` to match the app's card/button look, since the browser default clashed visually and undershot the 44px touch-target minimum — flagged by `ui-ux-pro-max`) plus a HeroUI `Button`, `fetch`-`POST`ing a `FormData` (`file` field) to `${NEXT_PUBLIC_API_URL}/meetings/:id/files` with only the `Authorization` header set (no explicit `Content-Type` — the browser adds the multipart boundary). Upload state (`'idle' | 'uploading' | 'error'`) disables the input/button and swaps the button label to "Загрузка…" while in flight; there's no upload-percentage indicator since `fetch` doesn't expose upload progress and the app uses no `XMLHttpRequest` elsewhere. On success the returned `MeetingFile` is appended to local state (no re-`GET`) and the file input is reset via a `ref`. On failure the backend's JSON `message` (or a generic fallback) renders in the same `Alert status="danger"` pattern used elsewhere on the page; `401` clears the token and redirects to `/login`, matching the rest of the app.
- Each file in the list is wrapped in a plain `<button>` (`.fileButton` in `page.module.css`, which resets default button chrome and reuses `--field-border-focus` for a `:focus-visible` outline — not `--field-border`, which resolves to a near-transparent token meant for unfocused borders) instead of an `<a href>`, since `GET /meetings/:id/files/:fileId` requires an `Authorization` header that a plain link navigation can't carry. Clicking fetches the endpoint with the bearer token, reads the response as a `Blob`, and triggers a save via a detached `<a download>`/`URL.createObjectURL` (revoked immediately after `click()`) — this works for both organizer and participants, matching the endpoint's shared access rule with `GET /meetings/:id/files`. Download state is tracked **per file id** — `downloadingFileIds` (a `Set<string>`) and `downloadErrors` (a `Record<string, string>`) — rather than as a single shared value, so downloading multiple files concurrently doesn't clobber each other's in-flight/error state (an earlier single-value version had exactly this bug: the `finally` block cleared the shared "downloading" flag unconditionally, so a fast file finishing would wipe the loading indicator of a still-in-flight one). Each file's error renders inline below its row in the same `Alert status="danger"` pattern used elsewhere on the page; `401` clears the token and redirects to `/login` as elsewhere. See `meeting-file-actions.e2e-spec.ts`'s "does not clear the in-progress indicator of another" test for the regression guard.
- ESLint config (`eslint.config.mjs`) is flat-config based: `eslint-config-next` (`core-web-vitals` + `typescript`) plus `eslint-config-prettier` to disable stylistic rules that conflict with Prettier.
- UI library: **HeroUI v3** (`@heroui/react`, `@heroui/styles`), built on **Tailwind CSS v4** (`tailwindcss`, `@tailwindcss/postcss`, `postcss.config.mjs`). `src/app/globals.css` imports `tailwindcss` then `@heroui/styles` (order matters). No `HeroUIProvider` is needed (v3 requires none). HeroUI components use the compound-component pattern (`Card.Header`, `Form`, `TextField` + `Label`/`Input`/`FieldError`, etc.) and `onPress` instead of `onClick`; fetch component docs before adding new ones rather than relying on v2-era assumptions.
- Client-side pages that call the API (e.g. `register`) read `process.env.NEXT_PUBLIC_API_URL` (configured in `.env.local`; see `.env.example` as a template and root `CLAUDE.md` for details) and `fetch` the Nest.js backend directly from the browser; no server actions or route handlers are used yet.
- No global state management has been introduced; auth state is a plain `localStorage` token (`accessToken`) read/write in the page component that needs it. `src/lib/auth.ts` centralizes reading/clearing the token and decoding the current user (`{ userId, email }`) from the JWT payload client-side (no `/auth/me` endpoint exists — the JWT already carries `sub`/`email`, see `apps/api/src/auth/auth.service.ts`). Route protection (e.g. on `/`, `/meetings/[id]`) is a client-side `useEffect` check on mount that redirects to `/login` via `router.replace` when no valid token is found — there is no middleware or cookie-based auth, since the token lives in `localStorage`, which the server cannot read before render.
- `src/lib/format.ts` centralizes locale-aware formatting shared across pages: `formatMeetingDate(isoDate)` (`Intl`/`toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })`) and `formatFileSize(bytes)` (Russian unit labels `Б`/`КБ`/`МБ`/`ГБ`, one decimal place above 1024 bytes). Both `/` (meeting dates) and `/meetings/[id]` (meeting date, file upload dates/sizes) import from here rather than duplicating formatting logic.

## End-to-end testing

- `@playwright/test` (added in phase 4) is the e2e runner; there is no other test runner in `apps/web`. Run with `npm run test:e2e` (from `apps/web`, or `--workspace=apps/web` from the repo root) — this starts `next dev` itself via Playwright's `webServer` config (`playwright.config.ts`) and requires the Chromium browser installed once via `npx playwright install chromium`.
- Tests live in `apps/web/tests/*.e2e-spec.ts` (a custom `testMatch` in `playwright.config.ts` recognizes this suffix; Playwright's default pattern only matches `*.spec.ts`/`*.test.ts`, not the hyphenated `*.e2e-spec.ts` convention shared with `apps/api`).
- Tests that exercise a page fetching from `apps/api` mock the network via Playwright's `page.route()` against `NEXT_PUBLIC_API_URL` (e.g. `http://localhost:3001/meetings/...`) rather than running a real backend/Postgres — see `apps/web/tests/meeting-details.e2e-spec.ts` for the pattern (`buildFakeAccessToken`/`signIn` seed `localStorage` directly, bypassing the login form, since these tests target a downstream page rather than auth itself).
- `meeting-file-actions.e2e-spec.ts` covers both the upload block (phase 5) and the download-on-click behavior (phase 6) for `/meetings/[id]` in one file, since they're two actions on the same file list rather than separate features — file listing/empty-state rendering stays in `meeting-details.e2e-spec.ts`. Its `mockMeeting` helper takes an options object (`files`, `onUploadRequest`, `onDownloadRequest`) so both flows share one mock setup instead of duplicating `MEETING`/`signIn`/route wiring across files.
- **Important:** the npm script is deliberately named `test:e2e`, not `test`. The root `.husky/pre-commit` hook runs `npm test` at the repo root (`npm run test --workspaces --if-present`), which would otherwise run this Playwright suite (spinning up a dev server + browser) on every commit in the whole monorepo, including commits that don't touch `apps/web`.

## UI change verification (mandatory)

Any change that affects UI (markup, styles, layout, components, pages) is **not considered complete** until both of the following are done:

1. **Visual testing via Playwright MCP.** The dev server is assumed to already be running — do not start it yourself. Navigate to the affected page(s) with the Playwright MCP tools, exercise the changed behavior (including relevant states: empty, error, loading, hover/focus where applicable), and take screenshots to confirm the change renders and behaves as intended.
2. **Review against the `ui-ux-pro-max` skill.** Check the change against its guidance (layout, color, typography, accessibility, UX patterns) before declaring the task done.

Skipping either step means the task is not finished, even if the code compiles and lints cleanly.

## Keeping documentation current

When routing conventions, data-fetching patterns, state management, or other architectural decisions are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.

All screenshots save to /screenshots folder
