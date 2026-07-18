# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands (run from `apps/api`, or from repo root with `--workspace=apps/api`)

```bash
npm run start              # nest start
npm run start:dev           # nest start --watch
npm run start:debug          # nest start --debug --watch
npm run start:prod            # node dist/main (after build)
npm run build              # nest build

npm run lint              # eslint "{src,apps,libs,test}/**/*.ts" --fix
npm run format            # prettier --write "src/**/*.ts" "test/**/*.ts"

npm run test               # jest — all unit tests
npm run test:watch          # jest --watch
npm run test:cov             # jest --coverage
npm run test:debug            # jest with --inspect-brk, for attaching a debugger
npm run test:e2e             # jest --config ./test/jest-e2e.json --runInBand — e2e tests
```

To run a single unit test file: `npx jest src/app.controller.spec.ts`. To run a single e2e test file: `npx jest --config ./test/jest-e2e.json test/app.e2e-spec.ts`.

`test:e2e` runs Jest with `--runInBand`: every `*.e2e-spec.ts` file boots its own `AppModule` against the same real dev Postgres and truncates shared tables in `beforeEach`. Running spec files in parallel workers (Jest's default) races those truncations across files and produces spurious failures; `--runInBand` forces suites to run one at a time so each file's setup/teardown against the shared database stays isolated.

## Architecture

- Standard Nest.js module structure: `AppModule` (`src/app.module.ts`) wires together controllers and providers; `main.ts` bootstraps the app via `NestFactory`.
- Unit tests (`*.spec.ts`) live next to the source file they test; the Jest `rootDir` is `src`. E2e tests live in `test/` with their own Jest config (`test/jest-e2e.json`).
- ESLint (flat config, `eslint.config.mjs`) uses `typescript-eslint` plus `eslint-plugin-prettier`/`eslint-config-prettier`, so `npm run lint` also enforces Prettier formatting (via `--fix`).
- Validation is enforced globally via a `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) registered as an `APP_PIPE` provider in `AppModule` — applies to both the real bootstrap (`main.ts`) and Nest testing modules (e2e tests), so no per-test setup is needed.
- `.env` (gitignored, not committed) holds `DATABASE_URL`, `JWT_SECRET`, `PORT` (set to `3001` in development to avoid colliding with `apps/web`'s default port 3000; `apps/web`'s `.env.example` assumes the API runs on port 3001), `UPLOADS_DIR` (filesystem path where uploaded meeting files are stored, e.g. `./uploads`), and `MAX_FILE_SIZE_BYTES` (per-file upload cap enforced by multer, currently `10485760` / 10 MiB — a placeholder chosen so e2e tests stay fast; there's no separate test-env config yet, so dev and e2e share this value, and the real product-sized limit for video/audio recordings, likely in the hundreds of MB, is a follow-up decision); it's loaded via `import 'dotenv/config'` at the top of `app.module.ts`, which must stay the first import in that file so env vars are populated before other modules (e.g. `AuthModule`'s `JwtModule.register(...)`) read `process.env` during module evaluation. There is no `ConfigModule`/`ConfigService` — env vars are read directly via `process.env`. Because `MAX_FILE_SIZE_BYTES` is read once into a module-level constant in `meetings.controller.ts` (multer's `limits` option isn't request-scoped), changing it requires a process restart. Parsing is fail-fast: `parseMaxFileSizeBytes` (`src/meetings/parse-max-file-size-bytes.ts`) throws at module-load time if the value is missing or not a positive number, so the app crashes on startup instead of silently uploading with no size limit (a `Number(undefined)` → `NaN` passed to multer's `fileSize` would otherwise never trigger, since every comparison against `NaN` is `false`).

### Database — Prisma

- ORM is Prisma (`prisma/schema.prisma`), targeting the Postgres instance defined in the repo-root `docker-compose.yml`. Prisma 7 requires `prisma.config.ts` (not the schema file) for CLI datasource config, and a driver adapter (`@prisma/adapter-pg`) for the runtime `PrismaClient` — see `src/prisma/prisma.service.ts`.
- `PrismaModule` (`src/prisma/`) is `@Global()` and exports `PrismaService` (a `PrismaClient` subclass that connects/disconnects with the Nest module lifecycle).
- Migrations: `npx prisma migrate dev --name <name>` (requires the `postgres` container from the root `docker-compose.yml` running). Regenerate the client with `npx prisma generate` after schema changes.

### Auth module

- `AuthModule` (`src/auth/`) exposes `POST /auth/register` and `POST /auth/login`, both accepting `{ email, password }` and returning `{ accessToken }` (JWT via `@nestjs/jwt`). It owns token issuance/verification only — it has no direct dependency on `PrismaService` or the `User` table.
- `register` and `login` dispatch into the `UsersModule` via `@nestjs/cqrs`'s `CommandBus`/`QueryBus` (see "Users module" below) and wrap the result in a signed JWT. Request bodies are validated with `class-validator` DTOs (`src/auth/dto/`).
- `AuthModule` also provides route protection for other modules: `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) is a hand-written `CanActivate` (no Passport dependency) that reads the `Authorization: Bearer <token>` header, verifies it via the shared `JwtService`, and attaches `{ userId, email }` to `request.user`. The `@CurrentUser()` param decorator (`src/auth/decorators/current-user.decorator.ts`) reads it back out. `AuthModule` exports both `JwtModule` and `JwtAuthGuard` so other modules can `imports: [AuthModule]` and use `@UseGuards(JwtAuthGuard)` + `@CurrentUser()` without redeclaring JWT config.
- e2e coverage: `test/auth.e2e-spec.ts`, truncating the `user` table (via `PrismaService`) between tests against the real dev Postgres.

### Users module

- `UsersModule` (`src/users/`) is the sole owner of the `User` entity: creation, lookup, credential verification, and the caller's own profile (read and update). It also owns `UsersController`, exposing `GET /users/me` and `PATCH /users/me` — the module's only controller so far; it's otherwise consumed by other backend modules, currently `AuthModule`.
- Communication with `AuthModule` happens exclusively through `@nestjs/cqrs` (`CommandBus`/`QueryBus`); the two modules never import each other directly, except that `UsersModule` imports `AuthModule` (for `JwtAuthGuard`) to protect `UsersController`'s routes — this is a one-way dependency (`UsersModule` → `AuthModule`), not a cycle, since `AuthModule` never imports `UsersModule`. Handlers are plain providers registered in `UsersModule`, discovered automatically by Nest's CQRS explorer once `CqrsModule` and `UsersModule` are part of the module graph; `UsersModule` imports `CqrsModule` directly (rather than relying on `AuthModule`'s import of it) since Nest only makes a module's providers injectable to modules that import it directly, and `AuthModule` doesn't export `CqrsModule`.
- `CreateUserCommand { email, password }` (`src/users/commands/`) → `CreateUserHandler`: rejects an already-registered email with `ConflictException` (409), bcrypt-hashes the password, creates the `User`, and returns its public fields.
- `FindUserByEmailQuery { email }` (`src/users/queries/`) → `FindUserByEmailHandler`: looks up a user by email.
- `ValidateUserCredentialsQuery { email, password }` (`src/users/queries/`) → `ValidateUserCredentialsHandler`: looks up a user and bcrypt-compares the password, returning `null` on either a missing user or a wrong password (the two failure modes are indistinguishable to the caller, matching `AuthModule`'s `401` behavior).
- `GetUserProfileQuery { userId }` (`src/users/queries/`) → `GetUserProfileHandler`: looks up a user by id and returns `UserProfile { name, email, avatarUrl }` (`src/users/types/user-profile.ts`), throwing `NotFoundException` (404) if the id doesn't match any user. Backs `GET /users/me`, called via `UsersController` with the `userId` from `@CurrentUser()` (populated by `JwtAuthGuard`) — so a caller can only ever fetch their own profile, never an arbitrary user's.
- `UpdateUserNameCommand { userId, name }` (`src/users/commands/`) → `UpdateUserNameHandler`: updates the caller's `name` and returns the resulting `UserProfile`, throwing `NotFoundException` (404) if the id doesn't match any user (detected via Prisma's `PrismaClientKnownRequestError` code `P2025` from `user.update`, rather than a separate existence check). Backs `PATCH /users/me`, validated by `UpdateUserNameDto` (`src/users/dto/update-user-name.dto.ts`): a `@Transform` trims surrounding whitespace before `@IsString() @MinLength(1)` runs, so both an empty and a whitespace-only name are rejected with `400` before the handler runs, and the persisted name is always trimmed.
- The three lookup/verification handlers return (or accept, for the queries) only the public shape `PublicUser { id, email }` (`src/users/types/public-user.ts`) — `passwordHash` never leaves the module.
- `ChangePasswordCommand { userId, currentPassword, newPassword }` (`src/users/commands/`) → `ChangePasswordHandler`: looks up the user by id (`NotFoundException`/404 if missing), bcrypt-compares `currentPassword` against the stored `passwordHash` (`UnauthorizedException`/401 if it doesn't match), then bcrypt-hashes `newPassword` and persists it, returning nothing. Backs `PATCH /users/me/password`, validated by `ChangePasswordDto` (`src/users/dto/change-password.dto.ts`): `currentPassword` must be a non-empty string, `newPassword` must be at least 8 characters (matching `RegisterDto`'s password policy). The route returns `204 No Content` on success (the handler returns nothing).
- Handler unit tests mock `PrismaService` directly. `test/users.e2e-spec.ts` covers `GET`/`PATCH /users/me` (authenticated success, including the default `name` derived from the email's local part; `401` without/with an invalid token; name trimming/persistence; `400` on empty/whitespace-only names) and `PATCH /users/me/password` (`204` on success plus a follow-up login proving the new password works and the old one no longer does; `401` on a wrong `currentPassword` or missing token; `400` on a `newPassword` under 8 characters).

### Meetings module

- `MeetingsModule` (`src/meetings/`) exposes `POST /meetings`, `GET /meetings`, and `GET /meetings/:id`, all protected by `JwtAuthGuard` — every route requires a valid `Authorization: Bearer <token>` header (`401` otherwise) and acts on the current user via `@CurrentUser()`.
- `POST /meetings` accepts `{ title, date, participants }` (`CreateMeetingDto`; `date` is an ISO date string, `participants` is a list of participant emails). The caller becomes the `Meeting`'s organizer. Every participant email must belong to an existing `User`, or the request is rejected with `400`.
- `GET /meetings` returns meetings where the current user is either the organizer or a participant.
- `GET /meetings/:id` returns `404` if the meeting doesn't exist, `403` if it exists but the current user is neither its organizer nor a participant, otherwise the meeting.
- Data model: `Meeting` (`prisma/schema.prisma`) has an `organizer` (`User`, required) and a `participants` many-to-many relation to `User`; both relations are Prisma-named (`OrganizedMeetings` / `MeetingParticipants`) since they both point at `User`.
- `POST /meetings/:id/files` lets the meeting organizer upload a file: `404` if the meeting doesn't exist, `403` if the caller isn't the organizer, `400` if no file is attached or its extension isn't whitelisted, `413` if it exceeds `MAX_FILE_SIZE_BYTES`, otherwise the file is streamed to disk (via `FileInterceptor`/`multer` `diskStorage`, `UPLOADS_DIR`) under a server-generated random filename (`randomUUID() + extname(originalname)`) and its metadata is persisted as a `MeetingFile` row. If the organizer check fails after multer has already written the file, the orphaned file is deleted before the error response is sent. Only `originalName`, `size`, and `mimeType` (as reported by multer) are trusted from the client for metadata — the on-disk filename is never derived from user input, closing path-traversal/collision risks.
- File type validation is an **extension whitelist only** (`ALLOWED_FILE_EXTENSIONS` in `meetings.controller.ts`: `mp4, mov, webm, mp3, m4a, wav, pdf, docx, xlsx, pptx, txt`), enforced via multer's `fileFilter` before any bytes are written to disk (so a rejected extension never touches the filesystem). It does **not** inspect file content/magic bytes — a renamed file with a spoofed extension currently passes. `413`/`400` status codes come from Nest's built-in multer error mapping (`MulterError` → `PayloadTooLargeException`/`BadRequestException`), not custom exception handling; multer itself aborts and discards the partial file on a `LIMIT_FILE_SIZE` error, so no manual disk cleanup is needed for that case (verified empirically — see the file-size-limit e2e test).
- Data model: `MeetingFile` (`prisma/schema.prisma`) belongs to a `Meeting` (`onDelete: Cascade` — deleting a meeting deletes its files) and records who uploaded it (`uploadedBy`/`User`, required); indexed on `meetingId` for the file-listing endpoint.
- `GET /meetings/:id/files` lists a meeting's files, ordered by `uploadedAt` ascending: `404` if the meeting doesn't exist, `403` if the caller is neither the organizer nor a participant (same access rule as `GET /meetings/:id`, reused via `MeetingsService.findOne`), otherwise `200` with an array projected to `{ id, originalName, size, mimeType, uploadedAt, meetingId }` — the internal `storedName` (on-disk filename) and `uploadedById` are never exposed to API clients.
- `GET /meetings/:id/files/:fileId` downloads a single file's content: same `404`/`403` access rule as listing, plus `404` if the file doesn't exist or belongs to a different meeting. The response streams the file from `UPLOADS_DIR` via `StreamableFile`/`fs.createReadStream`, setting `Content-Type` from the stored `mimeType` and a `Content-Disposition` header built by `buildContentDisposition` (`src/meetings/content-disposition.ts`): an ASCII `filename="..."` fallback (quotes/backslashes stripped) plus an RFC 6266 `filename*=UTF-8''...` extended value (percent-encoded), so the client-facing name is always the original upload name — untrusted, since it's client-supplied at upload time — rather than the server-generated `storedName`, and can't break out of the header's quoted-string.
- e2e coverage: `test/meetings.e2e-spec.ts` (create/list/get), `test/meeting-files.e2e-spec.ts` (upload, auth/ownership), `test/meeting-file-validation.e2e-spec.ts` (extension whitelist, size limit), and `test/meeting-file-access.e2e-spec.ts` (listing/download, organizer + participant access), truncating `meetingFile`, then `meeting`, then `user` between tests against the real dev Postgres — see the note below on running e2e tests serially.

## Keeping documentation current

When new modules, providers, or cross-cutting conventions (guards, interceptors, DTOs/validation, auth) are introduced or changed here, update this file (and the root `CLAUDE.md` if it affects cross-app structure) in the same change.
