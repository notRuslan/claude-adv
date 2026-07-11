# Auth/Users CQRS Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split `apps/api`'s `AuthModule` into a token-only `AuthModule` and a new `UsersModule` that owns the `User` entity, with `@nestjs/cqrs` `CommandBus`/`QueryBus` as the only channel between them.

**Architecture:** `UsersModule` gets three CQRS handlers (`CreateUserHandler`, `FindUserByEmailHandler`, `ValidateUserCredentialsHandler`) that wrap the existing Prisma/bcrypt logic and return only `{ id, email }`. `AuthService` is rewritten to dispatch `CreateUserCommand`/`ValidateUserCredentialsQuery` instead of touching `PrismaService`/`bcrypt` directly. External HTTP contract (`POST /auth/register`, `POST /auth/login`) is unchanged.

**Tech Stack:** NestJS 11, `@nestjs/cqrs` (new dependency), Prisma 7, Jest, Supertest.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-11-auth-users-cqrs-split-design.md`.
- `MeetingsService` is NOT touched — it keeps querying `User` via `PrismaService` directly. Out of scope.
- The external HTTP contract of `POST /auth/register` and `POST /auth/login` (URLs, request/response bodies, status codes) must not change. `apps/api/test/auth.e2e-spec.ts` and `apps/api/test/meetings.e2e-spec.ts` must not be modified — they are the regression guard.
- `passwordHash` never leaves `UsersModule`. Every command/query payload and return value crossing the `Auth`↔`Users` boundary uses only `{ email, password }` (in) or `PublicUser { id: string; email: string }` (out).
- `AuthModule` and `UsersModule` never import each other directly; they only share `CqrsModule` and are both imported by `AppModule`.
- All commands below assume `cwd` = `apps/api` unless stated otherwise. The e2e suite needs the root Postgres container: `docker compose up -d` from the repo root before running `npm run test:e2e`.
- After every task: run `npm run test` and `npm run test:e2e` in `apps/api`, confirm both are green, before committing and before starting the next task.

---

### Task 1: Install `@nestjs/cqrs`, scaffold `UsersModule`, wire `CqrsModule` into `AuthModule`

**Files:**

- Modify: `apps/api/package.json` (via `npm install`)
- Create: `apps/api/src/users/users.module.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/src/auth/auth.module.ts`

**Interfaces:**

- Produces: an importable (empty) `UsersModule` at `apps/api/src/users/users.module.ts`; `CommandBus`/`QueryBus` become injectable inside `AuthModule` (via its `CqrsModule` import) for later tasks.

- [ ] **Step 1: Confirm the dev database is up**

```bash
docker compose up -d
```

Run from the repo root. Expected: `purple-claude-expert-postgres` container is `Running`/`Up`.

- [ ] **Step 2: Baseline — run unit tests and confirm green**

```bash
cd apps/api
npm run test
```

Expected: all suites PASS (no failing tests) — this is the pre-refactor baseline requested for this task.

- [ ] **Step 3: Baseline — run e2e tests and confirm green**

```bash
npm run test:e2e
```

Expected: all suites PASS (`test/app.e2e-spec.ts`, `test/auth.e2e-spec.ts`, `test/meetings.e2e-spec.ts`).

- [ ] **Step 4: Install `@nestjs/cqrs`**

```bash
cd ..
npm install @nestjs/cqrs --workspace=apps/api
```

Run from the repo root (per root `CLAUDE.md` conventions). Expected: `@nestjs/cqrs` appears under `dependencies` in `apps/api/package.json`, and the root `package-lock.json` is updated.

- [ ] **Step 5: Create the empty `UsersModule`**

Create `apps/api/src/users/users.module.ts`:

```ts
import { Module } from "@nestjs/common";

@Module({
  providers: [],
})
export class UsersModule {}
```

- [ ] **Step 6: Wire `UsersModule` into `AppModule`**

Modify `apps/api/src/app.module.ts` — add the import and register it:

```ts
import "dotenv/config";
import { Module, ValidationPipe } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { MeetingsModule } from "./meetings/meetings.module";

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, MeetingsModule],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
```

- [ ] **Step 7: Import `CqrsModule` into `AuthModule`**

Modify `apps/api/src/auth/auth.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

@Module({
  imports: [
    CqrsModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: "1h" },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard],
})
export class AuthModule {}
```

- [ ] **Step 8: Re-run unit and e2e tests — confirm still green**

```bash
cd apps/api
npm run test
npm run test:e2e
```

Expected: identical PASS results to Steps 2–3 — no behavior changed yet.

- [ ] **Step 9: Commit**

```bash
git add apps/api/package.json package-lock.json apps/api/src/users/users.module.ts apps/api/src/app.module.ts apps/api/src/auth/auth.module.ts
git commit -m "feat(api): scaffold UsersModule and wire CqrsModule into AuthModule"
```

---

### Task 2: `CreateUserCommand` + `CreateUserHandler`

**Files:**

- Create: `apps/api/src/users/types/public-user.ts`
- Create: `apps/api/src/users/commands/create-user.command.ts`
- Create: `apps/api/src/users/commands/handlers/create-user.handler.ts`
- Test: `apps/api/src/users/commands/handlers/create-user.handler.spec.ts`
- Modify: `apps/api/src/users/users.module.ts`

**Interfaces:**

- Consumes: `PrismaService` (`apps/api/src/prisma/prisma.service.ts`) — shape used: `prisma.user.findUnique({ where: { email } })`, `prisma.user.create({ data: { email, passwordHash } })`, both returning/expecting a Prisma `User` record with at least `{ id: string; email: string; passwordHash: string }`.
- Produces: `PublicUser { id: string; email: string }` (`apps/api/src/users/types/public-user.ts`); `CreateUserCommand(email: string, password: string)`; `CreateUserHandler` — `execute(command: CreateUserCommand): Promise<PublicUser>`, throws `ConflictException` if the email is already registered.

- [ ] **Step 1: Create the `PublicUser` type**

Create `apps/api/src/users/types/public-user.ts`:

```ts
export interface PublicUser {
  id: string;
  email: string;
}
```

- [ ] **Step 2: Create the `CreateUserCommand`**

Create `apps/api/src/users/commands/create-user.command.ts`:

```ts
export class CreateUserCommand {
  constructor(
    public readonly email: string,
    public readonly password: string,
  ) {}
}
```

- [ ] **Step 3: Write the failing test for `CreateUserHandler`**

Create `apps/api/src/users/commands/handlers/create-user.handler.spec.ts`:

```ts
import { ConflictException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../../prisma/prisma.service";
import { CreateUserCommand } from "../create-user.command";
import { CreateUserHandler } from "./create-user.handler";

jest.mock("bcrypt");

describe("CreateUserHandler", () => {
  let handler: CreateUserHandler;
  let prisma: { user: { findUnique: jest.Mock; create: jest.Mock } };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    handler = new CreateUserHandler(prisma as unknown as PrismaService);
    (bcrypt.hash as jest.Mock).mockResolvedValue("hashed-password");
  });

  it("creates a user with a hashed password and returns public fields", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: "user-1",
      email: "test@example.com",
      passwordHash: "hashed-password",
    });

    const result = await handler.execute(
      new CreateUserCommand("test@example.com", "password123"),
    );

    expect(bcrypt.hash).toHaveBeenCalledWith("password123", 10);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: { email: "test@example.com", passwordHash: "hashed-password" },
    });
    expect(result).toEqual({ id: "user-1", email: "test@example.com" });
  });

  it("throws ConflictException when the email is already registered", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "existing-user" });

    await expect(
      handler.execute(new CreateUserCommand("test@example.com", "password123")),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

```bash
npx jest src/users/commands/handlers/create-user.handler.spec.ts
```

Expected: FAIL — `create-user.handler.ts` does not exist yet (module not found).

- [ ] **Step 5: Implement `CreateUserHandler`**

Create `apps/api/src/users/commands/handlers/create-user.handler.ts`:

```ts
import { ConflictException, Injectable } from "@nestjs/common";
import { CommandHandler, ICommandHandler } from "@nestjs/cqrs";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../../prisma/prisma.service";
import { PublicUser } from "../../types/public-user";
import { CreateUserCommand } from "../create-user.command";

const BCRYPT_SALT_ROUNDS = 10;

@Injectable()
@CommandHandler(CreateUserCommand)
export class CreateUserHandler implements ICommandHandler<CreateUserCommand> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(command: CreateUserCommand): Promise<PublicUser> {
    const existing = await this.prisma.user.findUnique({
      where: { email: command.email },
    });
    if (existing) {
      throw new ConflictException("Email is already registered");
    }

    const passwordHash = await bcrypt.hash(
      command.password,
      BCRYPT_SALT_ROUNDS,
    );
    const user = await this.prisma.user.create({
      data: { email: command.email, passwordHash },
    });

    return { id: user.id, email: user.email };
  }
}
```

- [ ] **Step 6: Run the test to verify it passes**

```bash
npx jest src/users/commands/handlers/create-user.handler.spec.ts
```

Expected: PASS (2 tests).

- [ ] **Step 7: Register the handler in `UsersModule`**

Modify `apps/api/src/users/users.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { CreateUserHandler } from "./commands/handlers/create-user.handler";

@Module({
  providers: [CreateUserHandler],
})
export class UsersModule {}
```

- [ ] **Step 8: Run full unit and e2e suites**

```bash
npm run test
npm run test:e2e
```

Expected: all PASS (new handler test included; e2e unchanged since nothing dispatches this command yet).

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/users
git commit -m "feat(api): add CreateUserCommand and CreateUserHandler to UsersModule"
```

---

### Task 3: `FindUserByEmailQuery` + `FindUserByEmailHandler`

**Files:**

- Create: `apps/api/src/users/queries/find-user-by-email.query.ts`
- Create: `apps/api/src/users/queries/handlers/find-user-by-email.handler.ts`
- Test: `apps/api/src/users/queries/handlers/find-user-by-email.handler.spec.ts`
- Modify: `apps/api/src/users/users.module.ts`

**Interfaces:**

- Consumes: `PublicUser` (Task 2, `apps/api/src/users/types/public-user.ts`); `PrismaService`.
- Produces: `FindUserByEmailQuery(email: string)`; `FindUserByEmailHandler` — `execute(query: FindUserByEmailQuery): Promise<PublicUser | null>`.

- [ ] **Step 1: Create the query**

Create `apps/api/src/users/queries/find-user-by-email.query.ts`:

```ts
export class FindUserByEmailQuery {
  constructor(public readonly email: string) {}
}
```

- [ ] **Step 2: Write the failing test**

Create `apps/api/src/users/queries/handlers/find-user-by-email.handler.spec.ts`:

```ts
import { PrismaService } from "../../../prisma/prisma.service";
import { FindUserByEmailQuery } from "../find-user-by-email.query";
import { FindUserByEmailHandler } from "./find-user-by-email.handler";

describe("FindUserByEmailHandler", () => {
  let handler: FindUserByEmailHandler;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() } };
    handler = new FindUserByEmailHandler(prisma as unknown as PrismaService);
  });

  it("returns the public fields of a matching user", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      email: "test@example.com",
      passwordHash: "hashed-password",
    });

    const result = await handler.execute(
      new FindUserByEmailQuery("test@example.com"),
    );

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: "test@example.com" },
    });
    expect(result).toEqual({ id: "user-1", email: "test@example.com" });
  });

  it("returns null when no user matches the email", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await handler.execute(
      new FindUserByEmailQuery("nobody@example.com"),
    );

    expect(result).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

```bash
npx jest src/users/queries/handlers/find-user-by-email.handler.spec.ts
```

Expected: FAIL — `find-user-by-email.handler.ts` does not exist yet.

- [ ] **Step 4: Implement `FindUserByEmailHandler`**

Create `apps/api/src/users/queries/handlers/find-user-by-email.handler.ts`:

```ts
import { Injectable } from "@nestjs/common";
import { IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import { PrismaService } from "../../../prisma/prisma.service";
import { PublicUser } from "../../types/public-user";
import { FindUserByEmailQuery } from "../find-user-by-email.query";

@Injectable()
@QueryHandler(FindUserByEmailQuery)
export class FindUserByEmailHandler implements IQueryHandler<FindUserByEmailQuery> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: FindUserByEmailQuery): Promise<PublicUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: query.email },
    });
    return user ? { id: user.id, email: user.email } : null;
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
npx jest src/users/queries/handlers/find-user-by-email.handler.spec.ts
```

Expected: PASS (2 tests).

- [ ] **Step 6: Register the handler in `UsersModule`**

Modify `apps/api/src/users/users.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { CreateUserHandler } from "./commands/handlers/create-user.handler";
import { FindUserByEmailHandler } from "./queries/handlers/find-user-by-email.handler";

@Module({
  providers: [CreateUserHandler, FindUserByEmailHandler],
})
export class UsersModule {}
```

- [ ] **Step 7: Run full unit and e2e suites**

```bash
npm run test
npm run test:e2e
```

Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/users
git commit -m "feat(api): add FindUserByEmailQuery and FindUserByEmailHandler to UsersModule"
```

---

### Task 4: `ValidateUserCredentialsQuery` + `ValidateUserCredentialsHandler`

**Files:**

- Create: `apps/api/src/users/queries/validate-user-credentials.query.ts`
- Create: `apps/api/src/users/queries/handlers/validate-user-credentials.handler.ts`
- Test: `apps/api/src/users/queries/handlers/validate-user-credentials.handler.spec.ts`
- Modify: `apps/api/src/users/users.module.ts`

**Interfaces:**

- Consumes: `PublicUser` (Task 2); `PrismaService`.
- Produces: `ValidateUserCredentialsQuery(email: string, password: string)`; `ValidateUserCredentialsHandler` — `execute(query: ValidateUserCredentialsQuery): Promise<PublicUser | null>` (`null` on missing user OR wrong password — indistinguishable to the caller).

- [ ] **Step 1: Create the query**

Create `apps/api/src/users/queries/validate-user-credentials.query.ts`:

```ts
export class ValidateUserCredentialsQuery {
  constructor(
    public readonly email: string,
    public readonly password: string,
  ) {}
}
```

- [ ] **Step 2: Write the failing test**

Create `apps/api/src/users/queries/handlers/validate-user-credentials.handler.spec.ts`:

```ts
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../../prisma/prisma.service";
import { ValidateUserCredentialsQuery } from "../validate-user-credentials.query";
import { ValidateUserCredentialsHandler } from "./validate-user-credentials.handler";

jest.mock("bcrypt");

describe("ValidateUserCredentialsHandler", () => {
  let handler: ValidateUserCredentialsHandler;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() } };
    handler = new ValidateUserCredentialsHandler(
      prisma as unknown as PrismaService,
    );
  });

  it("returns the public fields when the password matches", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      email: "test@example.com",
      passwordHash: "hashed-password",
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery("test@example.com", "password123"),
    );

    expect(bcrypt.compare).toHaveBeenCalledWith(
      "password123",
      "hashed-password",
    );
    expect(result).toEqual({ id: "user-1", email: "test@example.com" });
  });

  it("returns null when the password does not match", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      email: "test@example.com",
      passwordHash: "hashed-password",
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery("test@example.com", "wrong-password"),
    );

    expect(result).toBeNull();
  });

  it("returns null and skips the password check when no user matches", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await handler.execute(
      new ValidateUserCredentialsQuery("nobody@example.com", "password123"),
    );

    expect(bcrypt.compare).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

```bash
npx jest src/users/queries/handlers/validate-user-credentials.handler.spec.ts
```

Expected: FAIL — `validate-user-credentials.handler.ts` does not exist yet.

- [ ] **Step 4: Implement `ValidateUserCredentialsHandler`**

Create `apps/api/src/users/queries/handlers/validate-user-credentials.handler.ts`:

```ts
import { Injectable } from "@nestjs/common";
import { IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../../../prisma/prisma.service";
import { PublicUser } from "../../types/public-user";
import { ValidateUserCredentialsQuery } from "../validate-user-credentials.query";

@Injectable()
@QueryHandler(ValidateUserCredentialsQuery)
export class ValidateUserCredentialsHandler implements IQueryHandler<ValidateUserCredentialsQuery> {
  constructor(private readonly prisma: PrismaService) {}

  async execute(
    query: ValidateUserCredentialsQuery,
  ): Promise<PublicUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: query.email },
    });
    if (!user) {
      return null;
    }

    const passwordMatches = await bcrypt.compare(
      query.password,
      user.passwordHash,
    );
    return passwordMatches ? { id: user.id, email: user.email } : null;
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
npx jest src/users/queries/handlers/validate-user-credentials.handler.spec.ts
```

Expected: PASS (3 tests).

- [ ] **Step 6: Register the handler in `UsersModule`**

Modify `apps/api/src/users/users.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { CreateUserHandler } from "./commands/handlers/create-user.handler";
import { FindUserByEmailHandler } from "./queries/handlers/find-user-by-email.handler";
import { ValidateUserCredentialsHandler } from "./queries/handlers/validate-user-credentials.handler";

@Module({
  providers: [
    CreateUserHandler,
    FindUserByEmailHandler,
    ValidateUserCredentialsHandler,
  ],
})
export class UsersModule {}
```

- [ ] **Step 7: Run full unit and e2e suites**

```bash
npm run test
npm run test:e2e
```

Expected: all PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/users
git commit -m "feat(api): add ValidateUserCredentialsQuery and handler to UsersModule"
```

---

### Task 5: Switch `AuthService.register` to `CommandBus`

**Files:**

- Modify: `apps/api/src/auth/auth.service.ts`
- Test: `apps/api/src/auth/auth.service.spec.ts` (new)

**Interfaces:**

- Consumes: `CreateUserCommand` (Task 2, `apps/api/src/users/commands/create-user.command.ts`); `PublicUser` (Task 2); `CommandBus` from `@nestjs/cqrs` (injectable because `AuthModule` imports `CqrsModule`, Task 1).
- Produces: `AuthService.register(dto: RegisterDto): Promise<{ accessToken: string }>` now dispatches `CreateUserCommand` instead of touching `PrismaService`. `AuthService.login` is untouched in this task (still uses `PrismaService`/`bcrypt` directly).

- [ ] **Step 1: Write the failing test for `register`**

Create `apps/api/src/auth/auth.service.spec.ts`:

```ts
import { CommandBus } from "@nestjs/cqrs";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "./auth.service";
import { CreateUserCommand } from "../users/commands/create-user.command";
import { PrismaService } from "../prisma/prisma.service";

describe("AuthService", () => {
  let service: AuthService;
  let commandBus: { execute: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };
  let jwtService: JwtService;

  beforeEach(() => {
    commandBus = { execute: jest.fn() };
    prisma = { user: { findUnique: jest.fn() } };
    jwtService = new JwtService({ secret: "test-secret" });
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService,
      commandBus as unknown as CommandBus,
    );
  });

  describe("register", () => {
    it("dispatches a CreateUserCommand and returns a JWT for the created user", async () => {
      commandBus.execute.mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
      });

      const result = await service.register({
        email: "test@example.com",
        password: "password123",
      });

      expect(commandBus.execute).toHaveBeenCalledWith(
        new CreateUserCommand("test@example.com", "password123"),
      );
      const payload = jwtService.decode(result.accessToken) as {
        sub: string;
        email: string;
      };
      expect(payload).toEqual(
        expect.objectContaining({ sub: "user-1", email: "test@example.com" }),
      );
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
npx jest src/auth/auth.service.spec.ts
```

Expected: FAIL — TypeScript error, `AuthService`'s constructor currently takes 2 arguments (`prisma`, `jwtService`), not 3.

- [ ] **Step 3: Update `AuthService.register` to use `CommandBus`**

Replace the contents of `apps/api/src/auth/auth.service.ts`:

```ts
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import { CreateUserCommand } from "../users/commands/create-user.command";
import { PublicUser } from "../users/types/public-user";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly commandBus: CommandBus,
  ) {}

  async register(dto: RegisterDto): Promise<{ accessToken: string }> {
    const user = await this.commandBus.execute<CreateUserCommand, PublicUser>(
      new CreateUserCommand(dto.email, dto.password),
    );
    return { accessToken: this.issueToken(user.id, user.email) };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const passwordMatches = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return { accessToken: this.issueToken(user.id, user.email) };
  }

  private issueToken(userId: string, email: string): string {
    return this.jwtService.sign({ sub: userId, email });
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
npx jest src/auth/auth.service.spec.ts
```

Expected: PASS (1 test).

- [ ] **Step 5: Run full unit and e2e suites**

```bash
npm run test
npm run test:e2e
```

Expected: all PASS — `test/auth.e2e-spec.ts`'s register cases (success, 409 conflict, validation 400s) still pass because `CreateUserHandler` preserves the same behavior as the old inline code.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/auth/auth.service.ts apps/api/src/auth/auth.service.spec.ts
git commit -m "feat(api): dispatch CreateUserCommand from AuthService.register"
```

---

### Task 6: Switch `AuthService.login` to `QueryBus`, drop `PrismaService`/`bcrypt` from `AuthService`

**Files:**

- Modify: `apps/api/src/auth/auth.service.ts`
- Modify: `apps/api/src/auth/auth.service.spec.ts`

**Interfaces:**

- Consumes: `ValidateUserCredentialsQuery` (Task 4, `apps/api/src/users/queries/validate-user-credentials.query.ts`); `PublicUser` (Task 2); `QueryBus` from `@nestjs/cqrs`.
- Produces: final `AuthService` — constructor `(jwtService: JwtService, commandBus: CommandBus, queryBus: QueryBus)`, no `PrismaService`/`bcrypt` dependency.

- [ ] **Step 1: Write the failing tests for `login`**

Replace the contents of `apps/api/src/auth/auth.service.spec.ts`:

```ts
import { UnauthorizedException } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "./auth.service";
import { CreateUserCommand } from "../users/commands/create-user.command";
import { ValidateUserCredentialsQuery } from "../users/queries/validate-user-credentials.query";

describe("AuthService", () => {
  let service: AuthService;
  let commandBus: { execute: jest.Mock };
  let queryBus: { execute: jest.Mock };
  let jwtService: JwtService;

  beforeEach(() => {
    commandBus = { execute: jest.fn() };
    queryBus = { execute: jest.fn() };
    jwtService = new JwtService({ secret: "test-secret" });
    service = new AuthService(
      jwtService,
      commandBus as unknown as CommandBus,
      queryBus as unknown as QueryBus,
    );
  });

  describe("register", () => {
    it("dispatches a CreateUserCommand and returns a JWT for the created user", async () => {
      commandBus.execute.mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
      });

      const result = await service.register({
        email: "test@example.com",
        password: "password123",
      });

      expect(commandBus.execute).toHaveBeenCalledWith(
        new CreateUserCommand("test@example.com", "password123"),
      );
      const payload = jwtService.decode(result.accessToken) as {
        sub: string;
        email: string;
      };
      expect(payload).toEqual(
        expect.objectContaining({ sub: "user-1", email: "test@example.com" }),
      );
    });
  });

  describe("login", () => {
    it("dispatches a ValidateUserCredentialsQuery and returns a JWT on success", async () => {
      queryBus.execute.mockResolvedValue({
        id: "user-1",
        email: "test@example.com",
      });

      const result = await service.login({
        email: "test@example.com",
        password: "password123",
      });

      expect(queryBus.execute).toHaveBeenCalledWith(
        new ValidateUserCredentialsQuery("test@example.com", "password123"),
      );
      const payload = jwtService.decode(result.accessToken) as {
        sub: string;
        email: string;
      };
      expect(payload).toEqual(
        expect.objectContaining({ sub: "user-1", email: "test@example.com" }),
      );
    });

    it("throws UnauthorizedException when credentials are invalid", async () => {
      queryBus.execute.mockResolvedValue(null);

      await expect(
        service.login({ email: "test@example.com", password: "wrong" }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
npx jest src/auth/auth.service.spec.ts
```

Expected: FAIL — TypeScript error, `AuthService`'s constructor still takes `(prisma, jwtService, commandBus)`, not `(jwtService, commandBus, queryBus)`.

- [ ] **Step 3: Update `AuthService` to drop `PrismaService`/`bcrypt` and use `QueryBus` for `login`**

Replace the contents of `apps/api/src/auth/auth.service.ts`:

```ts
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { JwtService } from "@nestjs/jwt";
import { CreateUserCommand } from "../users/commands/create-user.command";
import { ValidateUserCredentialsQuery } from "../users/queries/validate-user-credentials.query";
import { PublicUser } from "../users/types/public-user";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  async register(dto: RegisterDto): Promise<{ accessToken: string }> {
    const user = await this.commandBus.execute<CreateUserCommand, PublicUser>(
      new CreateUserCommand(dto.email, dto.password),
    );
    return { accessToken: this.issueToken(user.id, user.email) };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const user = await this.queryBus.execute<
      ValidateUserCredentialsQuery,
      PublicUser | null
    >(new ValidateUserCredentialsQuery(dto.email, dto.password));

    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return { accessToken: this.issueToken(user.id, user.email) };
  }

  private issueToken(userId: string, email: string): string {
    return this.jwtService.sign({ sub: userId, email });
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
npx jest src/auth/auth.service.spec.ts
```

Expected: PASS (3 tests).

- [ ] **Step 5: Run full unit and e2e suites**

```bash
npm run test
npm run test:e2e
```

Expected: all PASS — `test/auth.e2e-spec.ts`'s login cases (success, wrong password, non-existent email, validation 400s) still pass because `ValidateUserCredentialsHandler` preserves the same behavior as the old inline code.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/auth/auth.service.ts apps/api/src/auth/auth.service.spec.ts
git commit -m "feat(api): dispatch ValidateUserCredentialsQuery from AuthService.login"
```

---

### Task 7: Update documentation and final verification

**Files:**

- Modify: `apps/api/CLAUDE.md`
- Modify: `CLAUDE.md` (repo root)

**Interfaces:**

- Consumes: final state of `AuthModule`/`UsersModule` from Tasks 1–6.
- Produces: docs reflecting the new module split; no code changes.

- [ ] **Step 1: Replace the "Auth module" section in `apps/api/CLAUDE.md`**

Find this block in `apps/api/CLAUDE.md`:

```markdown
### Auth module

- `AuthModule` (`src/auth/`) exposes `POST /auth/register` and `POST /auth/login`, both accepting `{ email, password }` and returning `{ accessToken }` (JWT via `@nestjs/jwt`).
- `register` creates a new `User` (bcrypt-hashed password), rejecting an already-registered email with `409`. `login` only looks up an existing user and never creates one, rejecting with `401` on a missing user or wrong password. Request bodies are validated with `class-validator` DTOs (`src/auth/dto/`).
- `AuthModule` also provides route protection for other modules: `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) is a hand-written `CanActivate` (no Passport dependency) that reads the `Authorization: Bearer <token>` header, verifies it via the shared `JwtService`, and attaches `{ userId, email }` to `request.user`. The `@CurrentUser()` param decorator (`src/auth/decorators/current-user.decorator.ts`) reads it back out. `AuthModule` exports both `JwtModule` and `JwtAuthGuard` so other modules can `imports: [AuthModule]` and use `@UseGuards(JwtAuthGuard)` + `@CurrentUser()` without redeclaring JWT config.
- e2e coverage: `test/auth.e2e-spec.ts`, truncating the `user` table (via `PrismaService`) between tests against the real dev Postgres.
```

Replace it with:

```markdown
### Auth module

- `AuthModule` (`src/auth/`) exposes `POST /auth/register` and `POST /auth/login`, both accepting `{ email, password }` and returning `{ accessToken }` (JWT via `@nestjs/jwt`). It owns token issuance/verification only — it has no direct dependency on `PrismaService` or the `User` table.
- `register` and `login` dispatch into the `UsersModule` via `@nestjs/cqrs`'s `CommandBus`/`QueryBus` (see "Users module" below) and wrap the result in a signed JWT. Request bodies are validated with `class-validator` DTOs (`src/auth/dto/`).
- `AuthModule` also provides route protection for other modules: `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) is a hand-written `CanActivate` (no Passport dependency) that reads the `Authorization: Bearer <token>` header, verifies it via the shared `JwtService`, and attaches `{ userId, email }` to `request.user`. The `@CurrentUser()` param decorator (`src/auth/decorators/current-user.decorator.ts`) reads it back out. `AuthModule` exports both `JwtModule` and `JwtAuthGuard` so other modules can `imports: [AuthModule]` and use `@UseGuards(JwtAuthGuard)` + `@CurrentUser()` without redeclaring JWT config.
- e2e coverage: `test/auth.e2e-spec.ts`, truncating the `user` table (via `PrismaService`) between tests against the real dev Postgres.

### Users module

- `UsersModule` (`src/users/`) is the sole owner of the `User` entity: creation, lookup, and credential verification. It has no controller — it's consumed only by other backend modules, currently `AuthModule`.
- Communication with `AuthModule` happens exclusively through `@nestjs/cqrs` (`CommandBus`/`QueryBus`); the two modules never import each other directly. Handlers are plain providers registered in `UsersModule`, discovered automatically by Nest's CQRS explorer once both `CqrsModule` (imported in `AuthModule`) and `UsersModule` (imported in `AppModule`) are part of the module graph.
- `CreateUserCommand { email, password }` (`src/users/commands/`) → `CreateUserHandler`: rejects an already-registered email with `ConflictException` (409), bcrypt-hashes the password, creates the `User`, and returns its public fields.
- `FindUserByEmailQuery { email }` (`src/users/queries/`) → `FindUserByEmailHandler`: looks up a user by email.
- `ValidateUserCredentialsQuery { email, password }` (`src/users/queries/`) → `ValidateUserCredentialsHandler`: looks up a user and bcrypt-compares the password, returning `null` on either a missing user or a wrong password (the two failure modes are indistinguishable to the caller, matching `AuthModule`'s `401` behavior).
- All three handlers return (or accept, for the two queries) only the public shape `PublicUser { id, email }` (`src/users/types/public-user.ts`) — `passwordHash` never leaves the module.
- Handler unit tests mock `PrismaService` directly; there is no e2e suite specific to `UsersModule` since its behavior is fully exercised through `test/auth.e2e-spec.ts`.
```

- [ ] **Step 2: Update the root `CLAUDE.md`**

Find this sentence in `CLAUDE.md` (repo root, in the "Architecture notes" bullet):

```markdown
`apps/api` has a custom `AuthModule` (login/registration, JWT) backed by Prisma/Postgres — see `apps/api/CLAUDE.md` for details.
```

Replace it with:

```markdown
`apps/api` splits auth concerns into a token-focused `AuthModule` (login/registration endpoints, JWT) and a `UsersModule` owning the `User` entity, communicating via `@nestjs/cqrs` `CommandBus`/`QueryBus` — both backed by Prisma/Postgres; see `apps/api/CLAUDE.md` for details.
```

- [ ] **Step 3: Final full verification — lint, unit, e2e**

```bash
cd apps/api
npm run lint
npm run test
npm run test:e2e
```

Expected: `lint` reports no errors (and no unformatted files), `test` and `test:e2e` both PASS in full.

- [ ] **Step 4: Commit**

```bash
git add apps/api/CLAUDE.md CLAUDE.md
git commit -m "docs: document Auth/Users CQRS split in CLAUDE.md"
```
