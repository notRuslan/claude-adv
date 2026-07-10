# Registration Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `/register` page to `apps/web` that collects email + password, submits to the existing `apps/api` `POST /auth/register` endpoint, and gives the user working, HeroUI-styled feedback (success → redirect, or inline error).

**Architecture:** `apps/api` gets one infrastructure change (CORS enabled) so the browser is allowed to call it from a different origin/port. `apps/web` gets an env-configured API base URL and a single new client-component route (`src/app/register/page.tsx`) built from HeroUI's `Form`/`TextField`/`Card`/`Button`/`Alert` components, calling `fetch` directly (no shared API client exists yet, and one isn't needed for a single endpoint).

**Tech Stack:** Next.js App Router (client component), HeroUI v3 (`@heroui/react`), `fetch`, `localStorage`; Nest.js `enableCors()`.

## Global Constraints

- API contract is fixed: `POST /auth/register` takes exactly `{ email, password }` and returns `{ accessToken }` on `201`, `409` if the email is taken, `400` on validation failure (`apps/api/src/auth/dto/register.dto.ts`, `apps/api/src/auth/auth.controller.ts`).
- No password-confirmation field — only email + password (decided in spec).
- Token goes to `localStorage`, not a cookie (decided in spec).
- Route is `/register`; the existing `/` page (unmodified `create-next-app` output) is left as-is.
- `apps/web` has no test runner configured (`apps/web/CLAUDE.md`) — verification of the page is manual (documented per-task below), not automated.
- Follow existing HeroUI v3 compound-component patterns already used in the repo (`Card.Header`, `onPress` not `onClick`, `'use client'` on components with handlers) — see `apps/web/CLAUDE.md`.

---

### Task 1: Enable CORS on the API

**Files:**
- Modify: `apps/api/src/main.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by later tasks directly, but Task 4 depends on this being in place to actually get a successful response from the browser.

- [ ] **Step 1: Add `app.enableCors()` to the bootstrap**

Edit `apps/api/src/main.ts` to read:

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
```

- [ ] **Step 2: Verify manually with the dev server**

This is an infrastructure one-liner with no business logic to unit test, and the existing e2e suite boots the app via `Test.createTestingModule` (bypassing `main.ts` entirely), so it wouldn't exercise this line anyway. Verify by hand instead:

Run (from `apps/api`, with the Postgres container up per `apps/api/CLAUDE.md`):
```bash
npm run start:dev
```
In another terminal:
```bash
curl -i -X OPTIONS http://localhost:3000/auth/register \
  -H "Origin: http://localhost:3001" \
  -H "Access-Control-Request-Method: POST"
```
Expected: response includes `Access-Control-Allow-Origin: *` (or the request's origin) header. Stop the dev server (Ctrl+C) once confirmed.

- [ ] **Step 3: Run the existing test suite to confirm no regression**

Run: `npm run test --workspace=apps/api`
Expected: all existing suites still PASS (this change only affects the real HTTP bootstrap, not the Nest testing module the unit/e2e specs use).

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/main.ts
git commit -m "feat(api): enable CORS so browser clients on other ports can call the API"
```

---

### Task 2: Configure API port and web-side API base URL

**Files:**
- Create: `apps/web/.env.local` (gitignored — not committed)
- Create: `apps/web/.env.example`
- Modify: `apps/web/.gitignore`

**Interfaces:**
- Consumes: nothing.
- Produces: `process.env.NEXT_PUBLIC_API_URL`, consumed by Task 3's `page.tsx`.

- [ ] **Step 1: Ensure the API listens on a different port than the web app in dev**

`apps/web`'s dev server defaults to port 3000 (`next dev`), which is also `apps/api`'s default (`process.env.PORT ?? 3000` in `main.ts`). Add (or confirm) `PORT=3001` in `apps/api/.env` (create the file if it doesn't exist yet; it's gitignored, alongside the already-documented `DATABASE_URL`/`JWT_SECRET` per `apps/api/CLAUDE.md`). Do not print or commit its contents.

- [ ] **Step 2: Create `apps/web/.env.local`**

```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

- [ ] **Step 3: Create `apps/web/.env.example`**

```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

- [ ] **Step 4: Allow `.env.example` past the `apps/web/.gitignore` blanket `.env*` rule**

`apps/web/.gitignore` currently has a bare `.env*` line (unlike the root `.gitignore`, which only ignores `.env`/`.env.local`/`.env.*.local`), so `.env.example` would otherwise never be committable. Read the current file first, then add a negation line directly after the `.env*` entry:

```gitignore
# env files (can opt-in for committing if needed)
.env*
!.env.example
```

- [ ] **Step 5: Verify `.env.example` is trackable and `.env.local` is not**

Run: `git status --short apps/web/.env.example apps/web/.env.local apps/web/.gitignore`
Expected: `apps/web/.env.example` and `apps/web/.gitignore` show as untracked/modified (stageable); `apps/web/.env.local` does NOT appear at all (still ignored).

- [ ] **Step 6: Commit**

```bash
git add apps/web/.env.example apps/web/.gitignore
git commit -m "chore(web): add NEXT_PUBLIC_API_URL config for the API base URL"
```

Note: `apps/web/.env.local` is intentionally not committed (it's the local dev override, same pattern as `apps/api/.env`).

---

### Task 3: Build the registration page

**Files:**
- Create: `apps/web/src/app/register/page.tsx`
- Create: `apps/web/src/app/register/page.module.css`

**Interfaces:**
- Consumes: `process.env.NEXT_PUBLIC_API_URL` (Task 2); `POST {NEXT_PUBLIC_API_URL}/auth/register` accepting `{ email: string; password: string }`, returning `{ accessToken: string }` on `201` (Task 1 makes this callable cross-origin).
- Produces: the `/register` route. Nothing else in the app depends on this page.

- [ ] **Step 1: Create the layout stylesheet**

Create `apps/web/src/app/register/page.module.css`:

```css
.page {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 2rem 1rem;
  background: radial-gradient(circle at top, rgba(99, 102, 241, 0.12), transparent 60%),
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
```

- [ ] **Step 2: Write the page component**

Create `apps/web/src/app/register/page.tsx`:

```tsx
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
  Label,
  Link,
  TextField,
} from '@heroui/react';

import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type RegisterResponse = {
  accessToken: string;
};

function isEmailValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default function RegisterPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const validateEmail = (value: string) => (isEmailValid(value) ? null : 'Введите корректный email');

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
      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (response.status === 201) {
        const data: RegisterResponse = await response.json();
        localStorage.setItem('accessToken', data.accessToken);
        router.push('/');
        return;
      }

      if (response.status === 409) {
        setSubmitError('Пользователь с таким email уже зарегистрирован');
      } else {
        setSubmitError('Не удалось зарегистрироваться. Проверьте данные и попробуйте снова.');
      }
    } catch {
      setSubmitError('Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <Card className={styles.card}>
        <Card.Header>
          <Card.Title>Регистрация</Card.Title>
          <Card.Description>Создайте аккаунт, указав email и пароль</Card.Description>
        </Card.Header>
        <Form onSubmit={onSubmit}>
          <Card.Content className="flex flex-col gap-4">
            <TextField isRequired name="email" type="email" validate={validateEmail}>
              <Label>Email</Label>
              <Input placeholder="you@example.com" variant="secondary" />
              <FieldError />
            </TextField>
            <TextField isRequired minLength={8} name="password" type="password" validate={validatePassword}>
              <Label>Пароль</Label>
              <Input placeholder="Минимум 8 символов" variant="secondary" />
              <FieldError />
            </TextField>
            {submitError ? (
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{submitError}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
          </Card.Content>
          <Card.Footer className="mt-4 flex flex-col gap-3">
            <Button className="w-full" isPending={isSubmitting} type="submit">
              {isSubmitting ? 'Регистрация...' : 'Зарегистрироваться'}
            </Button>
            <span className={styles.footerLink}>
              Уже есть аккаунт? <Link href="/login">Войти</Link>
            </span>
          </Card.Footer>
        </Form>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Verify types and lint**

Run: `npm run lint --workspace=apps/web`
Expected: no errors (fix any reported issues before continuing — e.g. unused imports).

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: no type errors.

- [ ] **Step 4: Manual verification — happy path**

With the Postgres container up, `apps/api` running (`npm run start:dev --workspace=apps/api`, listening on port 3001 per Task 2), and `apps/web` running (`npm run dev --workspace=apps/web`, port 3000):

1. Open `http://localhost:3000/register`.
2. Enter a fresh email (e.g. `newuser@example.com`) and a password with 8+ characters, submit.
3. Expected: browser redirects to `/`; `localStorage.getItem('accessToken')` (check via devtools console) contains a JWT-shaped string (`header.payload.signature`).

- [ ] **Step 5: Manual verification — duplicate email**

1. On `/register`, submit the same email used in Step 4 again with any valid password.
2. Expected: form stays on `/register`, a danger `Alert` appears reading "Пользователь с таким email уже зарегистрирован".

- [ ] **Step 6: Manual verification — client-side validation**

1. On `/register`, type an invalid email (e.g. `notanemail`) and a password under 8 characters, then submit.
2. Expected: the form does not submit (native HTML validation blocks it per `Form`'s default `validationBehavior="native"`); inline `FieldError` messages appear under each invalid field ("Введите корректный email" / "Пароль должен содержать не менее 8 символов").

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/app/register
git commit -m "feat(web): add registration page wired to the auth API"
```

---

### Task 4: Update documentation

**Files:**
- Modify: `apps/web/CLAUDE.md`
- Modify: `CLAUDE.md` (root)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing (documentation only).

- [ ] **Step 1: Update `apps/web/CLAUDE.md`**

Add a new subsection after the existing "Architecture" bullets (read the file first to match current structure), documenting:
- The `/register` route and that it's the first client component calling the API.
- The `NEXT_PUBLIC_API_URL` env var convention (`.env.local` for local dev, `.env.example` committed as a template) — this is the first data-fetching convention introduced in `apps/web`.

- [ ] **Step 2: Update root `CLAUDE.md`**

In the "Architecture notes" section, add a line noting that `apps/web` now makes its first cross-app call to `apps/api` (`POST /auth/register`), configured via `apps/web/.env.local` → `NEXT_PUBLIC_API_URL`, and that `apps/api` has CORS enabled to allow it.

- [ ] **Step 3: Commit**

```bash
git add apps/web/CLAUDE.md CLAUDE.md
git commit -m "docs: document the web-to-api registration integration"
```
