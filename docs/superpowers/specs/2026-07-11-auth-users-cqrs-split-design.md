# Разделение AuthModule на Auth + Users через CQRS

**Дата:** 2026-07-11
**Статус:** Approved

## Контекст

`AuthModule` (`apps/api/src/auth/`) сейчас отвечает и за токены (JWT-выпуск/проверка, `JwtAuthGuard`, `@CurrentUser()`), и за модель `User` (создание, поиск по email, проверка пароля через bcrypt) — напрямую через `PrismaService`. Это смешивает две разные ответственности в одном модуле.

## Цель

Разделить `AuthModule` на:

- **`AuthModule`** — логика токенов: генерация JWT, проверка, guard, декоратор. Не знает про Prisma/`User`-таблицу.
- **`UsersModule`** — владелец сущности `User`: создание, поиск, проверка учётных данных.

Взаимодействие между модулями — только через CQRS (`@nestjs/cqrs`, `CommandBus`/`QueryBus`). Модули не импортируют друг друга напрямую.

## Вне скопа

- `MeetingsService` продолжает искать пользователей по email напрямую через `PrismaService` — не переводится на `UsersModule` в рамках этой задачи.
- HTTP-контракт `POST /auth/register` и `POST /auth/login` (URL, тела запросов/ответов, коды ошибок) не меняется.

## Дизайн

### Пакет

Добавляется `@nestjs/cqrs` (совместим с уже используемой в проекте major-версией `@nestjs/core@^11`).

### UsersModule (`apps/api/src/users/`)

Владеет `User`: создание, поиск, проверка пароля. Наружу отдаёт только `{ id, email }` — `passwordHash` никогда не покидает модуль.

**Command:**

- `CreateUserCommand { email, password }` → `CreateUserHandler`:
  - проверяет уникальность email, при конфликте — `ConflictException('Email is already registered')`;
  - хеширует пароль (bcrypt, `BCRYPT_SALT_ROUNDS = 10`, как сейчас);
  - создаёт `User` через `PrismaService`;
  - возвращает `{ id, email }`.

**Queries:**

- `FindUserByEmailQuery { email }` → `FindUserByEmailHandler`: возвращает `{ id, email } | null`. Реализует «поиск пользователя» как отдельную возможность модуля (сейчас потребителей вне модуля нет, но контракт публичный).
- `ValidateUserCredentialsQuery { email, password }` → `ValidateUserCredentialsHandler`: ищет пользователя, делает `bcrypt.compare`; возвращает `{ id, email } | null` без уточнения, какая часть проверки не прошла (email не найден vs неверный пароль — неразличимо, как и в текущем поведении).

**Структура файлов:**

```
src/users/
  users.module.ts
  commands/
    create-user.command.ts
    handlers/create-user.handler.ts
    handlers/create-user.handler.spec.ts
  queries/
    find-user-by-email.query.ts
    validate-user-credentials.query.ts
    handlers/find-user-by-email.handler.ts
    handlers/find-user-by-email.handler.spec.ts
    handlers/validate-user-credentials.handler.ts
    handlers/validate-user-credentials.handler.spec.ts
  types/public-user.ts   # export interface PublicUser { id: string; email: string }
```

`UsersModule` регистрирует все три хендлера как providers. `PrismaModule` уже `@Global()`, отдельный импорт не нужен.

### AuthModule (`apps/api/src/auth/`)

Импортирует `CqrsModule` (для инъекции `CommandBus`/`QueryBus`). Больше не импортирует/использует `PrismaService` и `bcrypt`.

`AuthService`:

```ts
async register(dto: RegisterDto) {
  const user = await this.commandBus.execute(new CreateUserCommand(dto.email, dto.password));
  return { accessToken: this.issueToken(user.id, user.email) };
}

async login(dto: LoginDto) {
  const user = await this.queryBus.execute(
    new ValidateUserCredentialsQuery(dto.email, dto.password),
  );
  if (!user) {
    throw new UnauthorizedException('Invalid credentials');
  }
  return { accessToken: this.issueToken(user.id, user.email) };
}
```

`issueToken`, `JwtAuthGuard`, `@CurrentUser()`, DTO-валидация запросов — без изменений.

### AppModule

Импортирует `UsersModule` рядом с `AuthModule` и `MeetingsModule`, чтобы Nest-эксплорер увидел CQRS-хендлеры.

## Тестирование

- Unit-тесты на каждый handler в `UsersModule` (мок `PrismaService`), покрывающие: успешный кейс, конфликт email (`CreateUserHandler`), «пользователь не найден» (`FindUserByEmailHandler`, `ValidateUserCredentialsHandler`), «неверный пароль» (`ValidateUserCredentialsHandler`).
- Новый unit-тест `AuthService` (мок `CommandBus`/`QueryBus`): `register` пробрасывает результат команды в `issueToken`, `login` бросает `UnauthorizedException` при `null` от `queryBus`.
- `test/auth.e2e-spec.ts` и `test/meetings.e2e-spec.ts` — без изменений, проверяют, что внешнее поведение (статусы, тела ответов) не сломано.

## Пошаговый план (тесты — unit + e2e — после каждого шага)

0. Baseline: `npm run test` и `npm run test:e2e` в `apps/api` — зелёные.
1. Установить `@nestjs/cqrs`; создать пустой `UsersModule`; подключить `CqrsModule` в `AppModule` и `AuthModule` — без изменения поведения.
2. `CreateUserCommand` + handler + unit-тест.
3. `FindUserByEmailQuery` + handler + unit-тест.
4. `ValidateUserCredentialsQuery` + handler + unit-тест.
5. Переключить `AuthService.register` на `CommandBus`.
6. Переключить `AuthService.login` на `QueryBus`; убрать неиспользуемые `PrismaService`/`bcrypt` импорты из `AuthService`.
7. Добавить/обновить unit-тест `AuthService`.
8. Обновить `apps/api/CLAUDE.md` (разделить раздел "Auth module" на "Auth module" и "Users module", описать CQRS-контракт) и корневой `CLAUDE.md`, если он ссылается на устаревшую структуру.
9. Финальный прогон: unit + e2e + lint.

После каждого шага (2–9) — `npm run test` и `npm run test:e2e`; если что-то падает, чинить перед переходом к следующему шагу.
