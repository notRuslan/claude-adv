# Auth: Login & Registration — Design

Date: 2026-07-08
Scope: `apps/api` (Nest.js backend)
Approach: Test-driven development — e2e tests are written first, against the
API contract below, before any implementation exists.

## Goal

Provide two endpoints, `POST /auth/register` and `POST /auth/login`, both
accepting an email/password pair and returning a JWT access token. Login
never creates a user; it only looks one up. Registration always creates a
new user (rejecting duplicates).

## Architecture

- `AuthModule` (`apps/api/src/auth/`) — `AuthController`, `AuthService`.
- `UsersModule` (`apps/api/src/users/`) — `User` TypeORM entity backed by the
  Postgres instance defined in the repo's `docker-compose.yml`.
  - Fields: `id`, `email` (unique), `passwordHash`, `createdAt`.
- `AuthService`:
  - `register(email, password)` — rejects if a user with `email` already
    exists; otherwise hashes the password (bcrypt), persists the user, issues
    a JWT.
  - `login(email, password)` — looks up the user by `email`; if not found or
    password hash doesn't match, rejects. Never creates a user.
- JWT issuance via `@nestjs/jwt`, secret from `JWT_SECRET` env var (not
  validated by tests — e2e tests only check token _shape_, not signature).

## API contract

### `POST /auth/register`

- Body: `{ email: string, password: string }`
- Validation (class-validator, `whitelist: true`, `forbidNonWhitelisted: true`):
  - `email`: `@IsEmail()`
  - `password`: `@IsString()`, `@MinLength(8)`
  - Missing/invalid fields → `400`
- Success → `201`, body `{ accessToken: string }`
- Email already registered → `409`

### `POST /auth/login`

- Body: `{ email: string, password: string }`
- Same format validation as register → `400` on invalid shape
- Success → `200`, body `{ accessToken: string }`
- User not found OR password mismatch → `401` (single generic error, does
  not reveal which part failed)

## Testing strategy

- File: `apps/api/test/auth.e2e-spec.ts`, using `supertest` against a Nest
  app built via `Test.createTestingModule` (same pattern as the existing
  `app.e2e-spec.ts`).
- Database: real Postgres from `docker-compose.yml` — assumed already
  running (same as local dev). Connection config via env vars / `.env.test`
  to be introduced during implementation.
- Isolation: `beforeEach` truncates the `user` table via the `DataSource`/
  `Repository` obtained from the testing module, so tests are independent
  and can reuse a fixed email like `test@example.com`.
- JWT assertion: shape-only — `expect(token).toMatch(/^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/)`.
  No signature verification at this stage.

### Scenarios

**Registration**

1. Successful registration → `201`, `accessToken` matches JWT shape, user
   row exists in DB afterward.
2. Duplicate email → `409`.
3. Invalid email format → `400`.
4. Password shorter than 8 characters → `400`.
5. Missing email or password → `400`.

**Login** 6. Successful login of an existing user → `200`, `accessToken` matches JWT
shape. 7. Login with a non-existent email → `401`, and no user is created as a
side effect. 8. Login with wrong password → `401`. 9. Invalid email format → `400`. 10. Missing email or password → `400`. 11. Cross-check: after scenario 7, a repeat login with the same credentials
is still `401` — confirms login never created the user.

## Out of scope (this iteration)

- Token signature verification / decoding payload contents.
- Password complexity beyond minimum length.
- Rate limiting, account lockout, email verification, password reset.
- Refresh tokens.
