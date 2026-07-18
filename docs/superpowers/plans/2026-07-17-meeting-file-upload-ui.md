# Meeting File Upload UI (Phase 5) Implementation Plan

**Design:** docs/superpowers/specs/2026-07-17-meeting-file-upload-ui-design.md
**Phase:** 5 of docs/plan-meeting-file-upload-storage-and-display.md

**Goal:** Add an organizer-only file upload block to `/meetings/[id]` in `apps/web`, calling the existing `POST /meetings/:id/files` endpoint, with an in-progress indicator, disabled re-upload while a request is in flight, and backend error display.

**Tech stack:** unchanged from phase 4 — Next.js App Router client component, HeroUI v3 (`Alert`, `Button`), `fetch`/`FormData` against `apps/api`, Playwright e2e with `page.route()` mocking.

## Tasks

### Task 1 — Red e2e tests

Create `apps/web/tests/meeting-file-upload.e2e-spec.ts`:

- organizer sees the upload block; participant does not.
- successful upload: mock `POST .../files` with a delayed `201` response returning a `MeetingFile`; assert the button/input disable during the request, then the new file appears in the list once it resolves.
- error upload: mock `POST .../files` with `400` `{ statusCode: 400, message: "...", error: "Bad Request" }`; assert the error text renders and the form is usable again.

Run `npm run test:e2e -- tests/meeting-file-upload.e2e-spec.ts` from `apps/web`, confirm failures (no upload UI exists yet), commit as `test(web): add red e2e tests for meeting file upload (phase 5)`.

### Task 2 — Implement the upload block

Modify `apps/web/src/app/meetings/[id]/page.tsx` (+ `page.module.css`):

- Store the decoded current user (`getCurrentUser(token)` result) in state so `organizerId` comparison is available at render time.
- Add `selectedFile`, `uploadStatus` (`'idle' | 'uploading' | 'error'`), `uploadError` state.
- Render the upload section only when `meeting.organizerId === currentUser.userId`, above the file list.
- `<input type="file">` + HeroUI `Button` ("Загрузить" / "Загрузка…" while uploading), both disabled during `uploading`.
- On submit: `FormData` with the selected file under key `file`, `fetch(POST .../files)` with `Authorization` header only (no explicit `Content-Type`). Handle `401` (redirect to `/login`), success (append to `files` state, reset selection), and error (parse JSON `message` if present, set `uploadStatus: 'error'`).
- Error rendered via the existing `Alert status="danger"` pattern, scoped to the upload section.

Run the phase 5 e2e spec + full suite + lint, confirm green, commit as `feat(web): add organizer-only file upload UI to meeting details page`.

### Task 3 — Visual verification, ui-ux-pro-max review, docs, phase closeout

- Playwright MCP walkthrough: organizer uploads a file and sees it appear; participant confirms no upload block is visible. Screenshots to `/screenshots`.
- Review against `ui-ux-pro-max`; fix findings.
- Update `apps/web/CLAUDE.md` (upload block, organizer-only, `POST /meetings/:id/files`).
- Check off phase 5 in `docs/plan-meeting-file-upload-storage-and-display.md`.
- Commit as `docs(web): document meeting file upload UI; close phase 5`.
