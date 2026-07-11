# Login Page and Protected Home Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/login` page and rework the home page (`/`) into a protected dashboard that shows the signed-in user's email, all their meetings, and their 3 most recent past meetings.

**Architecture:** Two new/reworked client components (`'use client'`) in `apps/web`, following the existing `/register` page's patterns (HeroUI `Card`/`Form`, `localStorage` token, `NEXT_PUBLIC_API_URL`). A new shared helper module decodes the JWT stored in `localStorage` to get the current user's id/email without adding a backend endpoint. Route protection on `/` is a client-side check on mount (no middleware, no cookies — matches the existing `localStorage`-token architecture). No backend changes.

**Tech Stack:** Next.js App Router (TypeScript), HeroUI v3 (`@heroui/react`), Tailwind CSS v4, `fetch` against `apps/api` (Nest.js) at `NEXT_PUBLIC_API_URL`.

## Global Constraints

- No backend changes — `apps/api` is untouched. Consume only `POST /auth/login` (returns `{ accessToken }`) and `GET /meetings` (protected by `Authorization: Bearer <token>`, returns `Meeting[]`).
- `GET /meetings` response shape (confirmed from `apps/api/src/meetings/meetings.service.ts` + `prisma/schema.prisma`): each item is `{ id: string, title: string, date: string (ISO datetime), organizerId: string, createdAt: string, participants: { id: string, email: string }[] }`. There is **no** nested `organizer` object — only `organizerId`. Role (organizer vs participant) must be derived by comparing `organizerId` to the current user's id (JWT `sub`).
- JWT payload (from `apps/api/src/auth/auth.service.ts` `issueToken`): `{ sub: string, email: string }` (plus standard `iat`/`exp` added by `@nestjs/jwt`).
- Token storage key is `accessToken` in `localStorage` — must match what `/register` already uses (`apps/web/src/app/register/page.tsx:60`).
- All new UI text is in Russian, matching `/register`.
- Per `apps/web/CLAUDE.md`, no UI change is complete without (1) Playwright MCP visual testing of every state and (2) a check against the `ui-ux-pro-max` skill. The dev server is assumed already running — do not start it.
- No test runner is configured for `apps/web` (per `apps/web/CLAUDE.md`); use `npx tsc --noEmit` and `npm run lint --workspace=apps/web` as the automated correctness gate for each task, and Playwright MCP as the behavioral gate in the final task.

---

## File Structure

- Create `apps/web/src/lib/auth.ts` — token/JWT helpers shared by `/login` and `/`.
- Create `apps/web/src/app/login/page.tsx` — login form (mirrors `register/page.tsx`).
- Create `apps/web/src/app/login/page.module.css` — mirrors `register/page.module.css`.
- Create `apps/web/src/app/login/layout.tsx` — sets `metadata.title = 'Вход'` (mirrors `register/layout.tsx`).
- Modify `apps/web/src/app/register/page.tsx` — fix the existing `/login` link (already present at line 153) to confirm it still points correctly; no functional change expected, verified not edited unless found broken.
- Modify `apps/web/src/app/page.tsx` — replace the Next.js boilerplate with the protected dashboard.
- Modify `apps/web/src/app/page.module.css` — replace boilerplate styles with dashboard styles.
- Modify `apps/web/CLAUDE.md` — document the two new routes, the client-side route-protection pattern, and the JWT-decoding helper.

---

## Task 1: JWT/token helper module

**Files:**
- Create: `apps/web/src/lib/auth.ts`

**Interfaces:**
- Produces: `ACCESS_TOKEN_STORAGE_KEY: string`, `getAccessToken(): string | null`, `clearAccessToken(): void`, `type CurrentUser = { userId: string; email: string }`, `getCurrentUser(token: string): CurrentUser | null`.
- Consumed by: Task 2 (`/login`), Task 3 (`/`).

- [ ] **Step 1: Write the helper module**

```typescript
// apps/web/src/lib/auth.ts

const ACCESS_TOKEN_STORAGE_KEY = 'accessToken';

export type CurrentUser = {
  userId: string;
  email: string;
};

type AccessTokenPayload = {
  sub: string;
  email: string;
};

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function getCurrentUser(token: string): CurrentUser | null {
  const payload = decodeAccessTokenPayload(token);
  if (!payload) {
    return null;
  }
  return { userId: payload.sub, email: payload.email };
}

function decodeAccessTokenPayload(token: string): AccessTokenPayload | null {
  const segments = token.split('.');
  if (segments.length !== 3) {
    return null;
  }

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((char) => '%' + char.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
    const parsed: unknown = JSON.parse(json);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as Record<string, unknown>).sub === 'string' &&
      typeof (parsed as Record<string, unknown>).email === 'string'
    ) {
      return parsed as AccessTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}
```

`ACCESS_TOKEN_STORAGE_KEY` is intentionally not exported — it's an implementation detail of this module; every caller goes through `getAccessToken`/`clearAccessToken`.

- [ ] **Step 2: Type-check and lint**

Run: `npm run lint --workspace=apps/web -- src/lib/auth.ts` and `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: both exit with no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/auth.ts
git commit -m "feat(web): add JWT token helper for client-side auth state"
```

---

## Task 2: `/login` page

**Files:**
- Create: `apps/web/src/app/login/page.tsx`
- Create: `apps/web/src/app/login/page.module.css`
- Create: `apps/web/src/app/login/layout.tsx`

**Interfaces:**
- Consumes: nothing from Task 1 directly for submission (login only needs to *set* the token, not decode it) — but reuses the same `localStorage` key. To avoid a magic string, this task imports no helper for writing (there isn't one — see note below) and instead writes `localStorage.setItem('accessToken', ...)` exactly as `register/page.tsx:60` does, for consistency with the existing (unmodified) register page. This is a deliberate duplication of a single literal, matching the existing codebase convention rather than refactoring `/register` out of scope.
- Produces: route `/login`, reachable and linked from `/register`.

- [ ] **Step 1: Create the layout with page title**

```typescript
// apps/web/src/app/login/layout.tsx
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Вход',
};

export default function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
```

- [ ] **Step 2: Create the page styles (identical to register's, reused verbatim)**

```css
/* apps/web/src/app/login/page.module.css */
.page {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 2rem 1rem;
  background:
    radial-gradient(circle at top, rgba(99, 102, 241, 0.12), transparent 60%),
    var(--background);
}

.card {
  width: 100%;
  max-width: 26rem;
}

.footerLink {
  text-align: center;
  font-size: 0.875rem;
}

.passwordToggle {
  margin: -0.625rem -0.75rem;
  padding: 0.625rem 0.75rem;
  border: none;
  background: transparent;
  color: var(--field-placeholder);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.25;
  cursor: pointer;
  white-space: nowrap;
}

.passwordToggle:hover {
  color: var(--field-foreground);
}

.passwordToggle:focus-visible {
  outline: 2px solid var(--field-border-focus);
  outline-offset: -2px;
  border-radius: 0.25rem;
}
```

- [ ] **Step 3: Create the login page component**

```typescript
// apps/web/src/app/login/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Button,
  Card,
  FieldError,
  Form,
  Input,
  InputGroup,
  Label,
  Link,
  TextField,
} from '@heroui/react';

import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type LoginResponse = {
  accessToken: string;
};

function isEmailValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function LoginPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const validateEmail = (value: string) =>
    isEmailValid(value) ? null : 'Введите корректный email';

  const validatePassword = (value: string) =>
    value.length >= 8 ? null : 'Пароль должен содержать не менее 8 символов';

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get('email') ?? '');
    const password = String(formData.get('password') ?? '');

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (response.status === 200) {
        const data: LoginResponse = await response.json();
        localStorage.setItem('accessToken', data.accessToken);
        router.push('/');
        return;
      }

      if (response.status === 401) {
        setSubmitError('Неверный email или пароль');
      } else {
        setSubmitError(
          'Не удалось войти. Проверьте данные и попробуйте снова.',
        );
      }
    } catch {
      setSubmitError(
        'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <Card className={styles.card}>
        <Card.Header>
          <Card.Title>Вход</Card.Title>
          <Card.Description>
            Войдите, указав email и пароль от вашего аккаунта
          </Card.Description>
        </Card.Header>
        <Form onSubmit={onSubmit}>
          <Card.Content className="flex flex-col gap-4">
            <TextField
              isRequired
              name="email"
              type="email"
              validate={validateEmail}
            >
              <Label>Email</Label>
              <Input
                autoComplete="email"
                placeholder="you@example.com"
                variant="secondary"
              />
              <FieldError />
            </TextField>
            <TextField
              isRequired
              minLength={8}
              name="password"
              validate={validatePassword}
            >
              <Label>Пароль</Label>
              <InputGroup variant="secondary">
                <InputGroup.Input
                  autoComplete="current-password"
                  placeholder="Минимум 8 символов"
                  type={isPasswordVisible ? 'text' : 'password'}
                />
                <InputGroup.Suffix>
                  <button
                    aria-label={
                      isPasswordVisible ? 'Скрыть пароль' : 'Показать пароль'
                    }
                    className={styles.passwordToggle}
                    onClick={() => setIsPasswordVisible((visible) => !visible)}
                    type="button"
                  >
                    {isPasswordVisible ? 'Скрыть' : 'Показать'}
                  </button>
                </InputGroup.Suffix>
              </InputGroup>
              <FieldError />
            </TextField>
            {submitError ? (
              <Alert aria-live="assertive" role="alert" status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{submitError}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
          </Card.Content>
          <Card.Footer className="mt-4 flex flex-col gap-3">
            <Button
              className="w-full"
              isPending={isSubmitting}
              size="lg"
              type="submit"
            >
              {isSubmitting ? 'Вход...' : 'Войти'}
            </Button>
            <span className={styles.footerLink}>
              Нет аккаунта? <Link href="/register">Зарегистрироваться</Link>
            </span>
          </Card.Footer>
        </Form>
      </Card>
    </div>
  );
}
```

Note the `autoComplete="current-password"` (vs register's `"new-password"`) — this is the one intentional deviation from a pure copy, since it's a login form for an existing password.

- [ ] **Step 4: Type-check and lint**

Run: `npm run lint --workspace=apps/web -- src/app/login` and `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: both exit with no errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/login
git commit -m "feat(web): add login page"
```

---

## Task 3: Protected home page (`/`)

**Files:**
- Modify: `apps/web/src/app/page.tsx` (full rewrite, replacing the Next.js boilerplate)
- Modify: `apps/web/src/app/page.module.css` (full rewrite, replacing the boilerplate styles)

**Interfaces:**
- Consumes: `getAccessToken`, `clearAccessToken`, `getCurrentUser`, `type CurrentUser` from `@/lib/auth` (Task 1).
- Produces: route `/` — protected, redirects unauthenticated visitors to `/login`.

- [ ] **Step 1: Replace `page.module.css` with dashboard styles**

```css
/* apps/web/src/app/page.module.css */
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
  gap: 2rem;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.userEmail {
  font-size: 1rem;
  font-weight: 500;
  color: var(--field-foreground);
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

.meetingList {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.meetingDate {
  font-size: 0.875rem;
  color: var(--field-placeholder);
}

.meetingParticipants {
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

- [ ] **Step 2: Replace `page.tsx` with the dashboard component**

```typescript
// apps/web/src/app/page.tsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Badge, Button, Card } from '@heroui/react';

import { clearAccessToken, getAccessToken, getCurrentUser } from '@/lib/auth';
import type { CurrentUser } from '@/lib/auth';
import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const RECENT_MEETINGS_LIMIT = 3;

type Meeting = {
  id: string;
  title: string;
  date: string;
  organizerId: string;
  participants: { id: string; email: string }[];
};

function formatMeetingDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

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
    .join(', ');

  return (
    <Card>
      <Card.Content className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{meeting.title}</span>
          <Badge color={isOrganizer ? 'primary' : 'neutral'}>
            {isOrganizer ? 'Организатор' : 'Участник'}
          </Badge>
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
  );
}

export default function HomePage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const user = getCurrentUser(token);
    if (!user) {
      clearAccessToken();
      router.replace('/login');
      return;
    }

    setCurrentUser(user);

    const loadMeetings = async () => {
      try {
        const response = await fetch(`${API_URL}/meetings`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (!response.ok) {
          setLoadError('Не удалось загрузить встречи. Попробуйте позже.');
          return;
        }

        const data: Meeting[] = await response.json();
        setMeetings(data);
      } catch {
        setLoadError(
          'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
        );
      }
    };

    void loadMeetings();
  }, [router]);

  const onLogout = () => {
    clearAccessToken();
    router.push('/login');
  };

  if (!currentUser) {
    return <div className={styles.loadingState} />;
  }

  const sortedByDateAscending = meetings
    ? [...meetings].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      )
    : null;

  const now = Date.now();
  const recentPastMeetings = meetings
    ? [...meetings]
        .filter((meeting) => new Date(meeting.date).getTime() < now)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, RECENT_MEETINGS_LIMIT)
    : null;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <span className={styles.userEmail}>{currentUser.email}</span>
          <Button onPress={onLogout} size="sm" variant="secondary">
            Выйти
          </Button>
        </header>

        {loadError ? (
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{loadError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Все встречи</h2>
          {sortedByDateAscending === null ? null : sortedByDateAscending.length ===
            0 ? (
            <p className={styles.emptyState}>У вас пока нет встреч</p>
          ) : (
            <ul className={styles.meetingList}>
              {sortedByDateAscending.map((meeting) => (
                <li key={meeting.id}>
                  <MeetingItem
                    currentUserId={currentUser.userId}
                    meeting={meeting}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {recentPastMeetings && recentPastMeetings.length > 0 ? (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Последние встречи</h2>
            <ul className={styles.meetingList}>
              {recentPastMeetings.map((meeting) => (
                <li key={meeting.id}>
                  <MeetingItem
                    currentUserId={currentUser.userId}
                    meeting={meeting}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
```

This matches the spec's decision: if the overall list is empty, the "Последние встречи" section is omitted entirely (no redundant empty state).

- [ ] **Step 3: Confirm `Badge` is a real HeroUI v3 export**

Before running the app, verify `Badge` exists in `@heroui/react` (the plan assumes it based on typical HeroUI naming, but it hasn't been used elsewhere in this codebase yet).

Run: `node -e "console.log(Object.keys(require('@heroui/react')).filter(k => /badge/i.test(k)))"` from `apps/web`
Expected: prints an array containing `"Badge"`. If it does not, replace every `<Badge ...>...</Badge>` usage in Step 2 with a plain `<span>` styled via a new `.roleBadge` class in `page.module.css` (small pill: `padding: 0.125rem 0.5rem; border-radius: 9999px; font-size: 0.75rem; font-weight: 500; background: var(--button-secondary-hover); color: var(--field-foreground);`) before proceeding, since an unresolved import breaks the whole page.

- [ ] **Step 4: Type-check and lint**

Run: `npm run lint --workspace=apps/web -- src/app/page.tsx src/app/page.module.css` and `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: both exit with no errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/page.tsx apps/web/src/app/page.module.css
git commit -m "feat(web): turn home page into a protected meetings dashboard"
```

---

## Task 4: Update `apps/web/CLAUDE.md`

**Files:**
- Modify: `apps/web/CLAUDE.md`

**Interfaces:**
- Consumes: nothing (documentation only).
- Produces: nothing consumed by later tasks — this is the terminal documentation task.

- [ ] **Step 1: Read the current file to get exact line numbers for the edit**

Run: read `apps/web/CLAUDE.md` (already read earlier in this session — the "Architecture" bullet list is at lines 18–25).

- [ ] **Step 2: Update the Architecture section**

Edit the bullet at line 21 (`Routes/pages live under...`) and the bullet at line 25 (`No global state management...`) to reflect the new routes and the shared auth helper. Replace:

```markdown
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/register/page.tsx`).
```

with:

```markdown
- Routes/pages live under `src/app` (`src/app/layout.tsx`, `src/app/page.tsx`, `src/app/register/page.tsx`, `src/app/login/page.tsx`). `/` is a protected dashboard (redirects to `/login` if unauthenticated), `/register` and `/login` are public.
```

and replace:

```markdown
- No global state management has been introduced; auth state is a plain `localStorage` token read/write in the page component that needs it.
```

with:

```markdown
- No global state management has been introduced; auth state is a plain `localStorage` token (`accessToken`) read/write in the page component that needs it. `src/lib/auth.ts` centralizes reading/clearing the token and decoding the current user (`{ userId, email }`) from the JWT payload client-side (no `/auth/me` endpoint exists — the JWT already carries `sub`/`email`, see `apps/api/src/auth/auth.service.ts`). Route protection (e.g. on `/`) is a client-side `useEffect` check on mount that redirects to `/login` via `router.replace` when no valid token is found — there is no middleware or cookie-based auth, since the token lives in `localStorage`, which the server cannot read before render.
```

- [ ] **Step 3: Verify the edit renders correctly**

Read the file back and confirm no markdown is broken and the bullets read naturally in context.

- [ ] **Step 4: Commit**

```bash
git add apps/web/CLAUDE.md
git commit -m "docs(web): document login route and client-side auth helper"
```

---

## Task 5: End-to-end visual verification (Playwright MCP) + UX review

This task has no source changes — it is the mandatory verification gate from `apps/web/CLAUDE.md` ("Any change that affects UI ... is not considered complete until" Playwright MCP testing and a `ui-ux-pro-max` review both happen). The dev server is assumed to already be running at `http://localhost:3000`; do not start it.

**Files:** none (verification only).

- [ ] **Step 1: Register a fresh test user via the UI**

Navigate to `http://localhost:3000/register`, submit a unique email (e.g. `login-e2e-<timestamp>@example.com`) and an 8+ character password. Confirm redirect to `/`.

- [ ] **Step 2: Verify the empty-dashboard state**

On `/`, confirm: the just-registered email is shown in the header, a "Выйти" button is present, "Все встречи" shows the empty state ("У вас пока нет встреч"), and the "Последние встречи" section is entirely absent (per Task 3's conditional rendering). Screenshot this state.

- [ ] **Step 3: Log out and verify route protection**

Click "Выйти". Confirm redirect to `/login`. Then navigate directly to `http://localhost:3000/` (address bar). Confirm it redirects back to `/login` (no dashboard flash of protected content). Screenshot the redirect result.

- [ ] **Step 4: Verify invalid-login error state**

On `/login`, submit the just-registered email with a wrong password. Confirm the "Неверный email или пароль" alert appears and the form remains usable. Screenshot this state.

- [ ] **Step 5: Log in successfully**

On `/login`, submit the correct credentials. Confirm redirect to `/`.

- [ ] **Step 6: Create meetings via the API to populate both dashboard sections**

The UI has no meeting-creation form (out of scope). Use `POST /meetings` directly (with the `accessToken` obtained from `localStorage` in the browser dev tools, or by reading it via Playwright's JS evaluation) to create at least: one future meeting (`date` a few days ahead) and two past meetings (`date` a few days and a few weeks in the past), all with `participants: []`. Example:

```bash
curl -X POST http://localhost:3001/meetings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token-from-localStorage>" \
  -d '{"title":"Future sync","date":"2026-07-20T10:00:00.000Z","participants":[]}'
```

Repeat with past dates and different titles for the other two.

- [ ] **Step 7: Verify the populated dashboard**

Reload `/`. Confirm "Все встречи" lists all three meetings sorted with the future one appearing after... actually ascending by date means the furthest-past meeting is first and the future meeting is last — confirm that ordering. Confirm "Последние встречи" shows only the two past meetings, most-recent-past first, and the future meeting is excluded from it. Confirm each item shows title, formatted date, and an "Организатор" badge (since the test user created all of them). Screenshot this state.

- [ ] **Step 8: Review against `ui-ux-pro-max`**

Invoke the `ui-ux-pro-max` skill and check the `/login` and `/` screens against its layout/color/typography/accessibility guidance (contrast, focus states, `aria-live` on alerts, spacing consistency with `/register`). Fix any flagged issues and re-screenshot the affected state.

- [ ] **Step 9: Clean up test data (optional but recommended)**

If the Postgres dev database is meant to stay clean, delete the test user and their meetings directly via Prisma Studio (`npx prisma studio --workspace=apps/api` or `cd apps/api && npx prisma studio`) or leave a note for the user — do not run destructive SQL without confirming first.

- [ ] **Step 10: Final commit (if Step 8 produced fixes)**

```bash
git add apps/web/src/app/login apps/web/src/app/page.tsx apps/web/src/app/page.module.css
git commit -m "fix(web): address ui-ux-pro-max review findings on login/home"
```

Skip this step if Step 8 found nothing to fix.

---

## Self-Review Notes

- **Spec coverage:** `/login` (Task 2), shared JWT decode / token storage (Task 1), protected `/` with email + logout (Task 3), "Все встречи" sorted ascending by date (Task 3), "Последние встречи" top-3 past meetings sorted descending (Task 3), empty states (Task 3 + verified in Task 5 Step 2), 401-triggered logout-and-redirect on `/` (Task 3), error alerts for network failures (Task 2 + Task 3), mutual `/register` ↔ `/login` links (Task 2 Step 3; `/register` already links to `/login`), mandatory Playwright + `ui-ux-pro-max` verification (Task 5), doc updates (Task 4). No gaps found.
- **Placeholder scan:** none found — every step has literal code/commands.
- **Type consistency:** `CurrentUser = { userId: string; email: string }` (Task 1) matches the destructuring used in Task 3 (`currentUser.userId`, `currentUser.email`). `Meeting` type fields (`id`, `title`, `date`, `organizerId`, `participants: { id; email }[]`) match the confirmed `apps/api` response shape in Global Constraints. `getAccessToken`/`clearAccessToken`/`getCurrentUser` names are used identically in Task 3's import.
