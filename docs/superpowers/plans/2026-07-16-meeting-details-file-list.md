# Meeting Details Page and File List (Phase 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a meeting details page (`/meetings/[id]`) in `apps/web` that shows the meeting's file list (name, size, upload date) to the organizer and participants, reachable from the home page, with a new Playwright test-runner suite covering it.

**Architecture:** A client component page fetches `GET /meetings/:id` and `GET /meetings/:id/files` from the existing `apps/api` (already implemented in phases 1–3), reusing the auth/data-fetching conventions already established in `apps/web/src/app/page.tsx` (localStorage JWT, client-side route protection, HeroUI `Card` list items). A shared `src/lib/format.ts` centralizes date/size formatting so it can be reused by both the home page and the new page. Frontend e2e coverage is introduced for the first time via `@playwright/test`, with the backend network mocked through `page.route()` — no real `apps/api`/Postgres involved in these tests.

**Tech Stack:** Next.js App Router (TypeScript, client components), HeroUI v3 (`@heroui/react`), Tailwind CSS v4, `@playwright/test` (new), `fetch` against `apps/api` at `NEXT_PUBLIC_API_URL`.

## Global Constraints

- The web e2e test script **must not** be named `test` in `apps/web/package.json`. The root `.husky/pre-commit` hook runs `npm run lint` then `npm test`, and root `test` is `npm run test --workspaces --if-present` — naming the Playwright script `test` would make it run (spinning up a dev server + browser) on every single commit in this repo, including unrelated backend-only commits. Use `test:e2e` instead.
- `apps/web` currently has no test runner (`apps/web/CLAUDE.md`: "There is no test runner configured yet") — this plan introduces `@playwright/test` for the first time.
- Frontend e2e tests mock the backend via `page.route()`; they do not require `apps/api` or Postgres to be running. Real backend integration is already covered by `apps/api`'s own e2e suite.
- Per `apps/web/CLAUDE.md`, any change that affects UI is not complete until (1) visually verified via Playwright MCP against a running dev server, and (2) reviewed against the `ui-ux-pro-max` skill. Both are required before the final task's commit.
- Date formatting uses `Intl` via `toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })` (existing convention, see `formatMeetingDate` below). File size units are Russian abbreviations: `Б`, `КБ`, `МБ`, `ГБ`.
- Out of scope for this phase (do not implement): file upload UI (phase 5), click-to-download (phase 6), any backend changes.

---

### Task 1: Playwright test runner infrastructure

**Files:**

- Modify: `apps/web/package.json`
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/tests/home-redirect.e2e-spec.ts`

**Interfaces:**

- Consumes: existing route `/` (`apps/web/src/app/page.tsx`) and `/login` (`apps/web/src/app/login/page.tsx`) — used only to prove the test runner works end-to-end; no source changes.
- Produces: `npm run test:e2e` (in `apps/web`) runs Playwright against a `next dev` server it starts itself. `apps/web/tests/*.e2e-spec.ts` is the convention later tasks follow.

- [ ] **Step 1: Install `@playwright/test`**

Run from `apps/web`:

```bash
cd apps/web
npm install --save-dev @playwright/test@^1.61.1
```

- [ ] **Step 2: Install the Chromium browser binary**

```bash
npx playwright install chromium
```

Expected: downloads and installs a Chromium build for Playwright (one-time, machine-local; not committed).

- [ ] **Step 3: Add the `test:e2e` script**

Edit `apps/web/package.json`, add to `"scripts"` (do **not** name it `test` — see Global Constraints):

```json
    "test:e2e": "playwright test",
```

- [ ] **Step 4: Create the Playwright config**

Create `apps/web/playwright.config.ts`:

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
```

- [ ] **Step 5: Write a smoke test proving the runner works**

Create `apps/web/tests/home-redirect.e2e-spec.ts`:

```ts
import { test, expect } from "@playwright/test";

test("redirects to /login when no access token is present", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
});
```

- [ ] **Step 6: Run the smoke test**

```bash
npm run test:e2e
```

Expected: `1 passed` — Playwright starts `next dev` on port 3000, navigates to `/`, confirms redirect to `/login`.

- [ ] **Step 7: Commit**

```bash
git add apps/web/package.json apps/web/package-lock.json apps/web/playwright.config.ts apps/web/tests/home-redirect.e2e-spec.ts
git commit -m "chore(web): add Playwright test runner"
```

Note: `package-lock.json` here refers to the root lockfile (npm workspaces hoist to root `node_modules`); check `git status` and stage whichever lockfile actually changed (likely the repo-root `package-lock.json`).

---

### Task 2: Shared date/size formatting helpers

**Files:**

- Create: `apps/web/src/lib/format.ts`
- Modify: `apps/web/src/app/page.tsx` (remove local `formatMeetingDate`, import from `@/lib/format`)

**Interfaces:**

- Produces: `formatMeetingDate(isoDate: string): string`, `formatFileSize(bytes: number): string`, both exported from `apps/web/src/lib/format.ts`. Task 3 and Task 4 both import these.

- [ ] **Step 1: Create `src/lib/format.ts`**

Create `apps/web/src/lib/format.ts`:

```ts
export function formatMeetingDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

const FILE_SIZE_UNITS = ["КБ", "МБ", "ГБ"];

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} Б`;
  }

  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < FILE_SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(1)} ${FILE_SIZE_UNITS[unitIndex]}`;
}
```

- [ ] **Step 2: Update `page.tsx` to use the shared helper**

In `apps/web/src/app/page.tsx`, remove the local `formatMeetingDate` function (lines 22-27 as of this plan) and add an import instead:

```ts
import { formatMeetingDate } from "@/lib/format";
```

Everything else in `page.tsx` stays the same — `formatMeetingDate` is called with the same signature.

- [ ] **Step 3: Verify the build and lint still pass**

```bash
cd apps/web
npm run lint
npm run build
```

Expected: both succeed with no new errors (output is byte-identical to before — this is a pure refactor, so no new Playwright/MCP verification is needed for this task).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/format.ts apps/web/src/app/page.tsx
git commit -m "refactor(web): extract formatMeetingDate into shared src/lib/format.ts"
```

---

### Task 3: Red e2e tests for the meeting details page

**Files:**

- Create: `apps/web/tests/meeting-details.e2e-spec.ts`

**Interfaces:**

- Consumes: `formatMeetingDate`, `formatFileSize` from `apps/web/src/lib/format.ts` (Task 2) — used to compute the exact expected rendered text for size/date, so the test stays correct if formatting output changes. `apps/web/playwright.config.ts` (Task 1) — provides `testDir`/`baseURL`.
- Produces: a failing (red) spec exercising `/meetings/[id]`, which does not exist until Task 4.

- [ ] **Step 1: Write the failing e2e tests**

Create `apps/web/tests/meeting-details.e2e-spec.ts`:

```ts
import { test, expect, type Page } from "@playwright/test";
import { formatFileSize, formatMeetingDate } from "../src/lib/format";

const API_URL = "http://localhost:3001";
const MEETING_ID = "meeting-1";

const MEETING = {
  id: MEETING_ID,
  title: "Планёрка команды",
  date: "2026-07-20T10:00:00.000Z",
  organizerId: "user-organizer",
  participants: [{ id: "user-participant", email: "participant@example.com" }],
};

const FILES = [
  {
    id: "file-1",
    originalName: "agenda.pdf",
    size: 2048,
    mimeType: "application/pdf",
    uploadedAt: "2026-07-19T09:00:00.000Z",
    meetingId: MEETING_ID,
  },
  {
    id: "file-2",
    originalName: "recording.mp4",
    size: 3 * 1024 * 1024,
    mimeType: "video/mp4",
    uploadedAt: "2026-07-20T11:30:00.000Z",
    meetingId: MEETING_ID,
  },
];

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: "none", typ: "JWT" }),
  ).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

async function mockMeeting(page: Page, files: typeof FILES) {
  await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
    await route.fulfill({ status: 200, json: MEETING });
  });
  await page.route(`${API_URL}/meetings/${MEETING_ID}/files`, async (route) => {
    await route.fulfill({ status: 200, json: files });
  });
}

async function signIn(page: Page, userId: string, email: string) {
  const token = buildFakeAccessToken({ sub: userId, email });
  await page.addInitScript((value) => {
    window.localStorage.setItem("accessToken", value);
  }, token);
}

test.describe("meeting details page - file list", () => {
  test("organizer sees files with name, size and upload date", async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, "organizer@example.com");
    await mockMeeting(page, FILES);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(
      page.getByRole("heading", { name: MEETING.title }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Файлы встречи" }),
    ).toBeVisible();

    for (const file of FILES) {
      await expect(page.getByText(file.originalName)).toBeVisible();
      await expect(
        page.getByText(
          `${formatFileSize(file.size)} · ${formatMeetingDate(file.uploadedAt)}`,
        ),
      ).toBeVisible();
    }
  });

  test("organizer sees empty state when meeting has no files", async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, "organizer@example.com");
    await mockMeeting(page, []);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(page.getByText("Файлы пока не загружены")).toBeVisible();
  });

  test("participant sees files with name, size and upload date", async ({
    page,
  }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, FILES);

    await page.goto(`/meetings/${MEETING_ID}`);

    for (const file of FILES) {
      await expect(page.getByText(file.originalName)).toBeVisible();
    }
  });

  test("participant sees empty state when meeting has no files", async ({
    page,
  }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, []);

    await page.goto(`/meetings/${MEETING_ID}`);

    await expect(page.getByText("Файлы пока не загружены")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
cd apps/web
npm run test:e2e -- tests/meeting-details.e2e-spec.ts
```

Expected: `4 failed` — `/meetings/meeting-1` doesn't exist yet, so Next.js renders its default 404 page and none of the `getByRole`/`getByText` assertions find their targets (timeout).

- [ ] **Step 3: Commit**

```bash
git add apps/web/tests/meeting-details.e2e-spec.ts
git commit -m "test(web): add red e2e tests for meeting details file list (phase 4)"
```

---

### Task 4: Implement the meeting details page

**Files:**

- Create: `apps/web/src/app/meetings/[id]/page.tsx`
- Create: `apps/web/src/app/meetings/[id]/page.module.css`

**Interfaces:**

- Consumes: `getAccessToken`, `clearAccessToken`, `getCurrentUser` from `@/lib/auth` (existing, unchanged); `formatMeetingDate`, `formatFileSize` from `@/lib/format` (Task 2); backend `GET /meetings/:id` → `{ id, title, date, organizerId, participants: { id, email }[] }` (`401`/`403`/`404` as documented in `apps/api/CLAUDE.md`); `GET /meetings/:id/files` → `{ id, originalName, size, mimeType, uploadedAt, meetingId }[]`.
- Produces: route `/meetings/[id]`, rendering the file list. Task 5 links to this route from the home page.

- [ ] **Step 1: Create the page component**

Create `apps/web/src/app/meetings/[id]/page.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Card } from "@heroui/react";

import { clearAccessToken, getAccessToken, getCurrentUser } from "@/lib/auth";
import { formatFileSize, formatMeetingDate } from "@/lib/format";
import styles from "./page.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type Meeting = {
  id: string;
  title: string;
  date: string;
  organizerId: string;
  participants: { id: string; email: string }[];
};

type MeetingFile = {
  id: string;
  originalName: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  meetingId: string;
};

type PageStatus = "loading" | "not-found" | "forbidden" | "error" | "ready";

export default function MeetingDetailsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const meetingId = params.id;

  const [status, setStatus] = useState<PageStatus>("loading");
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [files, setFiles] = useState<MeetingFile[] | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    const user = getCurrentUser(token);
    if (!user) {
      clearAccessToken();
      router.replace("/login");
      return;
    }

    const loadMeeting = async () => {
      try {
        const [meetingResponse, filesResponse] = await Promise.all([
          fetch(`${API_URL}/meetings/${meetingId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/meetings/${meetingId}/files`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (meetingResponse.status === 401 || filesResponse.status === 401) {
          clearAccessToken();
          router.replace("/login");
          return;
        }

        if (meetingResponse.status === 404) {
          setStatus("not-found");
          return;
        }

        if (meetingResponse.status === 403) {
          setStatus("forbidden");
          return;
        }

        if (!meetingResponse.ok || !filesResponse.ok) {
          setStatus("error");
          return;
        }

        const meetingData: Meeting = await meetingResponse.json();
        const filesData: MeetingFile[] = await filesResponse.json();
        setMeeting(meetingData);
        setFiles(filesData);
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    };

    void loadMeeting();
  }, [meetingId, router]);

  if (status === "loading") {
    return <div className={styles.loadingState} />;
  }

  if (status === "not-found" || status === "forbidden") {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <p className={styles.emptyState}>
            {status === "not-found" ? "Встреча не найдена" : "Доступ запрещён"}
          </p>
        </div>
      </div>
    );
  }

  if (status === "error" || !meeting || !files) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                Не удалось загрузить встречу. Попробуйте позже.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Link className={styles.backLink} href="/">
          ← Назад
        </Link>

        <header className={styles.header}>
          <h1 className={styles.title}>{meeting.title}</h1>
          <span className={styles.meetingDate}>
            {formatMeetingDate(meeting.date)}
          </span>
        </header>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Файлы встречи</h2>
          {files.length === 0 ? (
            <p className={styles.emptyState}>Файлы пока не загружены</p>
          ) : (
            <ul className={styles.fileList}>
              {files.map((file) => (
                <li key={file.id}>
                  <Card>
                    <Card.Content className="flex min-w-0 flex-col gap-1">
                      <span className="min-w-0 truncate font-medium">
                        {file.originalName}
                      </span>
                      <span className={styles.fileMeta}>
                        {formatFileSize(file.size)} ·{" "}
                        {formatMeetingDate(file.uploadedAt)}
                      </span>
                    </Card.Content>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create the styles**

Create `apps/web/src/app/meetings/[id]/page.module.css`:

```css
.page {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 100%;
  padding: 2rem 1.5rem 3rem;
  background:
    radial-gradient(circle at top, rgba(99, 102, 241, 0.08), transparent 60%),
    var(--background);
}

.container {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 48rem;
  margin: 0 auto;
  gap: 1.5rem;
}

.backLink {
  align-self: flex-start;
  font-size: 0.875rem;
  color: var(--field-foreground);
}

.header {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.title {
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--field-foreground);
}

.meetingDate {
  font-size: 0.875rem;
  color: var(--field-placeholder);
}

.section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.sectionTitle {
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--field-foreground);
}

.fileList {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.fileMeta {
  font-size: 0.875rem;
  color: var(--field-placeholder);
}

.emptyState {
  font-size: 0.875rem;
  color: var(--field-placeholder);
}

.loadingState {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 100%;
}
```

- [ ] **Step 3: Run the phase 4 e2e tests and confirm they pass**

```bash
cd apps/web
npm run test:e2e -- tests/meeting-details.e2e-spec.ts
```

Expected: `4 passed`.

- [ ] **Step 4: Run the full e2e suite and lint**

```bash
npm run test:e2e
npm run lint
```

Expected: all e2e tests pass (including the Task 1 smoke test), lint has no new errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/meetings
git commit -m "feat(web): add meeting details page with file list"
```

---

### Task 5: Link meeting cards on the home page to the details page

**Files:**

- Modify: `apps/web/src/app/page.tsx` (`MeetingItem`)
- Modify: `apps/web/src/app/page.module.css`

**Interfaces:**

- Consumes: route `/meetings/[id]` (Task 4).
- Produces: clicking a meeting card on `/` navigates to `/meetings/[id]`.

- [ ] **Step 1: Wrap `MeetingItem`'s card in a link**

In `apps/web/src/app/page.tsx`, add the import:

```ts
import Link from "next/link";
```

Change the `MeetingItem` function body from returning a bare `<Card>` to wrapping it in a `Link`:

```tsx
function MeetingItem({
  meeting,
  currentUserId,
}: {
  meeting: Meeting;
  currentUserId: string;
}) {
  const isOrganizer = meeting.organizerId === currentUserId;
  const participantEmails = meeting.participants
    .map((participant) => participant.email)
    .join(", ");

  return (
    <Link className={styles.meetingCardLink} href={`/meetings/${meeting.id}`}>
      <Card>
        <Card.Content className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">
              {meeting.title}
            </span>
            <span
              className={`${styles.roleBadge} ${isOrganizer ? styles.roleBadgeOrganizer : ""}`}
            >
              {isOrganizer ? "Организатор" : "Участник"}
            </span>
          </div>
          <span className={styles.meetingDate}>
            {formatMeetingDate(meeting.date)}
          </span>
          {participantEmails ? (
            <span className={styles.meetingParticipants}>
              Участники: {participantEmails}
            </span>
          ) : null}
        </Card.Content>
      </Card>
    </Link>
  );
}
```

- [ ] **Step 2: Add hover/focus styles for the new link**

In `apps/web/src/app/page.module.css`, add:

```css
.meetingCardLink {
  display: block;
  text-decoration: none;
  color: inherit;
  border-radius: inherit;
  transition: opacity 0.15s ease;
}

.meetingCardLink:hover {
  opacity: 0.85;
}

.meetingCardLink:focus-visible {
  outline: 2px solid #6366f1;
  outline-offset: 2px;
}
```

- [ ] **Step 3: Verify lint and build**

```bash
cd apps/web
npm run lint
npm run build
```

Expected: both succeed with no new errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/page.tsx apps/web/src/app/page.module.css
git commit -m "feat(web): link meeting cards on the home page to the details page"
```

---

### Task 6: Manual UI verification, documentation, and phase closeout

**Files:**

- Modify: `apps/web/CLAUDE.md`
- Modify: `docs/plan-meeting-file-upload-storage-and-display.md`

**Interfaces:**

- Consumes: everything from Tasks 1-5 (this task only verifies and documents; no new application code).

- [ ] **Step 1: Playwright MCP visual walkthrough**

With the dev server running (`npm run dev` in `apps/web`, assumed already running per `apps/web/CLAUDE.md` — do not start it yourself if it's already up):

1. Register or log in as a test user who organizes a meeting with at least one file and one with none (or reuse existing seeded data if present).
2. From `/`, click a meeting card → confirm navigation to `/meetings/[id]`.
3. Confirm the meeting title, date, and file list (name/size/date) render correctly for a meeting with files.
4. Confirm the empty state (`«Файлы пока не загружены»`) renders for a meeting with no files.
5. Take screenshots (saved to `/screenshots` per `apps/web/CLAUDE.md`) of both states plus the home page with the new clickable cards.

- [ ] **Step 2: Review against `ui-ux-pro-max`**

Invoke the `ui-ux-pro-max` skill and check the new page and the updated home page cards against its guidance (layout, color, typography, accessibility — focus ring on the new card link, contrast of `fileMeta`/`emptyState` text). Fix anything it flags before proceeding.

- [ ] **Step 3: Update `apps/web/CLAUDE.md`**

Add to the routes bullet in the "Architecture" section: `/meetings/[id]` is a protected page (same client-side auth-guard pattern as `/`) showing a meeting's file list. Document `src/lib/format.ts` (`formatMeetingDate`, `formatFileSize`) as the shared formatting module, and add a new subsection documenting the Playwright test runner: command (`npm run test:e2e`, run from `apps/web`), test location (`apps/web/tests/*.e2e-spec.ts`), and the convention that these tests mock the backend via `page.route()` rather than hitting a real `apps/api`/Postgres.

- [ ] **Step 4: Check off phase 4 in the plan doc**

In `docs/plan-meeting-file-upload-storage-and-display.md`, mark all phase 4 checkboxes `[x]`:

```markdown
### Фаза 4: Frontend — страница встречи и список файлов

**Цель:** Организатор и участники видят список файлов встречи на странице встречи.
**Затрагивает:** frontend
**Задачи:**

- [x] Написать e2e-тесты (красные): рендер списка файлов с данными и в пустом состоянии для организатора и участника
- [x] Страница деталей встречи в `apps/web` (если ещё не существует)
- [x] Получение и отображение списка файлов (имя, размер, дата загрузки)
- [x] Отображение пустого состояния при отсутствии файлов
- [x] Прогнать e2e-тесты фазы и убедиться, что все стали зелёными
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/CLAUDE.md docs/plan-meeting-file-upload-storage-and-display.md screenshots
git commit -m "docs(web): document meeting details page, format.ts and Playwright runner; close phase 4"
```

Note: only `git add screenshots` if new screenshot files were actually produced in Step 1 and belong in the repo (check `git status` — follow existing repo convention for the `/screenshots` folder before staging).
