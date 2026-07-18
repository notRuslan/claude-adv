# Ресерч: реализация загрузки, хранения и отдачи файлов встреч

**Дата:** 2026-07-14
**Контекст:** технологический ресерч перед реализацией `docs/plan-meeting-file-upload-storage-and-display.md` (PRD: `docs/prd-meeting-file-upload-storage-and-display.md`).
**Метод:** deep-research (108 суб-агентов, 6 углов поиска, 25 источников, 76 извлечённых утверждений, 25 прошли состязательную верификацию 3-голосованием → 19 подтверждено / 6 опровергнуто). Полные источники — в разделе «Источники» внизу.

Ресерч покрыл backend (NestJS/multer/Prisma) с высокой достоверностью через официальную документацию и OWASP; по фронтенд-паттернам (прогресс загрузки, авторизованное скачивание) и конкретным цифрам лимитов высокодостоверных первичных источников найдено не было — эти разделы помечены как **рекомендации на основе общепринятой практики экосистемы**, а не как верифицированные ресерчем факты.

---

## 1. Backend: загрузка файла (Фаза 1–2 плана)

### 1.1 Storage engine: `diskStorage`, не `memoryStorage`

Использовать `multer.diskStorage`, а не `memoryStorage`. `memoryStorage` буферизует весь файл в RAM — для видео/аудио файлов встреч это прямой риск OOM при параллельных загрузках. `diskStorage` пишет напрямую в файловую систему через поток с минимальным потреблением памяти. _(high confidence, подтверждено 3-0)_

```ts
MulterModule.registerAsync({
  useFactory: (config: ConfigService) => ({
    storage: diskStorage({
      destination: config.get("UPLOADS_DIR"),
      filename: (req, file, cb) =>
        cb(null, `${randomUUID()}${extname(file.originalname)}`),
    }),
    limits: { fileSize: config.get("MAX_FILE_SIZE_BYTES") },
  }),
  inject: [ConfigService],
});
```

### 1.2 Имена файлов на диске: случайный UUID, не оригинальное имя

Каждый загруженный файл переименовывать в случайный UUID/GUID на диске; **не доверять** `file.originalname` для построения пути. Это закрывает три риска разом: path traversal через спецсимволы в имени, коллизии имён при параллельных загрузках, XSS/инъекции через имя файла. Оригинальное имя сохраняется **только** как поле в БД (`MeetingFile.originalName`) — для отображения в UI и для заголовка `Content-Disposition` при скачивании. _(high confidence — OWASP File Upload Cheat Sheet, формулировка «essential»)_

### 1.3 Валидация размера

Задавать `limits.fileSize` в конфигурации multer — это дешёвый и ранний отказ (multer оборвёт поток до записи лишних байт на диск). Дополнительно — `ParseFilePipe` с `MaxFileSizeValidator` в контроллере для более информативного тела ошибки (структурированный JSON вместо голого multer-исключения), если нужен единообразный формат ошибок для фронтенда.

### 1.4 Валидация типа файла: два независимых слоя, не один

Ключевой вывод ресерча (unanimous, 3 первичных источника — OWASP Cheat Sheet, OWASP Unrestricted File Upload, OWASP WSTG): **ни расширению, ни `Content-Type`/MIME от клиента доверять нельзя по отдельности** — оба тривиально подделываются (переименованный файл, отредактированный заголовок через прокси, двойные расширения). Правильная схема — комбинация:

1. **Whitelist по расширению** (не blacklist — deny-листы обходятся двойными расширениями/спецсимволами-разделителями): `mp4, mov, webm, mp3, m4a, wav, pdf, docx, xlsx, pptx, txt`.
2. **Проверка по содержимому (magic bytes)** — реальная сигнатура файла должна соответствовать заявленному типу.

**Важная оговорка ресерча (не проверять на веру, а протестировать эмпирически в этом репо):** утверждение, что встроенный в NestJS `ParseFilePipe`/`FileTypeValidator` сам делает независимую проверку по magic bytes, было **опровергнуто** при верификации (1-2 голоса) — есть основания подозревать, что в части версий он всё ещё опирается на `mimetype`, репортнутый multer'ом (то есть на клиентский заголовок), а не на реальное содержимое файла. **Перед тем как полагаться только на `FileTypeValidator`, стоит эмпирически проверить**: переименовать `.txt` в `.mp4` и убедиться, что pipe его всё равно отклоняет. Если пропускает — использовать пакет [`file-type`](https://www.npmjs.com/package/file-type) напрямую в кастомном pipe/interceptor после того, как multer уже записал файл на диск.

**Технический нюанс:** `file-type` начиная с версии, актуальной на момент ресерча (v22+), **ESM-only** — при использовании из CJS-контекста NestJS будет `ERR_REQUIRE_ESM`. Проверить, собран ли `apps/api` как ESM или CJS (`tsconfig.json`/`package.json` `type`), и либо использовать динамический `import()`, либо зафиксировать более старую CJS-совместимую версию пакета.

### 1.5 Конфигурация через `.env`

Паттерн `ConfigModule`/`ConfigService` (как уже используется в `apps/api` для `DATABASE_URL`/`JWT_SECRET`/`PORT`, см. `apps/api/CLAUDE.md`) — добавить `UPLOADS_DIR` и `MAX_FILE_SIZE_BYTES` туда же, с валидацией через Joi/схему при старте (уже устоявшийся паттерн в NestJS-экосистеме для fail-fast на отсутствующих переменных).

**Лимит размера (рекомендация, не из верифицированных источников — ресерч явно отметил это открытым вопросом):** PRD допускает видео (mp4/mov/webm) и аудио — это потенциально большие файлы записей встреч. Разумная отправная точка — **500 MB–1 GB** как верхний предел на файл, с явным сообщением об ошибке при превышении. Точное число — продуктовое решение (сколько занимает типичная запись встречи 30–60 минут в разумном качестве), но задавать его нужно осознанно, а не оставлять multer-дефолт (по умолчанию multer лимита не ставит вовсе).

---

## 2. Backend: модель Prisma `MeetingFile` (Фаза 1)

```prisma
model MeetingFile {
  id           String   @id @default(uuid())
  originalName String
  storedName   String   // UUID-имя файла на диске
  size         Int
  mimeType     String
  uploadedAt   DateTime @default(now())

  meetingId    String
  meeting      Meeting  @relation(fields: [meetingId], references: [id], onDelete: Cascade)

  uploadedById String
  uploadedBy   User     @relation(fields: [uploadedById], references: [id])

  @@index([meetingId])
}
```

**Ключевой момент, подтверждённый первичным источником (Prisma docs, high confidence):** для **обязательной** (не-опциональной) связи Prisma по умолчанию ставит `onDelete: Restrict`, **не** `Cascade`. Если не указать `onDelete: Cascade` явно на связи `MeetingFile → Meeting`, удаление `Meeting` с существующими файлами будет заблокировано ошибкой FK-constraint. В скоупе PRD удаление встреч не упоминается явно, но семантически файл полностью принадлежит встрече — `Cascade` здесь оправдан продуктовой логикой (в отличие от общего правила «cascade — это best practice everywhere», которое ресерч explicitly опроверг как избыточное обобщение — применять cascade только там, где это оправдано семантикой конкретной связи).

**Путь на диске:** хранить в БД только `storedName` (UUID + расширение) — **не** абсолютный путь. Абсолютный/базовый путь (`UPLOADS_DIR`) берётся из `.env` во время выполнения и склеивается с `storedName` на сервере. Это даёт: (а) переносимость между окружениями (dev/staging/prod с разными абсолютными путями), (б) невозможность path traversal через данные из БД, так как путь строится сервером из доверенного корня + доверенного (сгенерированного сервером) имени файла — клиентский ввод в построении пути не участвует вообще.

Индекс на `meetingId` — стандартная практика для FK, по которому идёт постоянная выборка (`GET /meetings/:id/files`); отдельное общее правило «индексировать все FK всегда» ресерч не подтвердил как универсальное, но здесь индекс оправдан конкретным паттерном доступа (список файлов по встрече — самый частый запрос).

---

## 3. Backend: скачивание файла (Фаза 3)

Отдавать файл потоково — `StreamableFile` (обёртка над `fs.createReadStream` в NestJS) — вместо чтения всего файла в буфер и отправки одним куском. Для видео/аудио файлов это принципиально: чтение в память масштабируется линейно с размером файла и параллельными запросами, поток — нет.

```ts
@Get(':id/files/:fileId')
async download(@Param('id') meetingId: string, @Param('fileId') fileId: string, @Res({ passthrough: true }) res: Response) {
  // ...проверка прав доступа (404/403) как в остальном MeetingsModule...
  const file = await this.filesService.findOrThrow(meetingId, fileId);
  const absolutePath = path.join(this.uploadsRoot, file.storedName); // storedName — доверенное UUID-имя из БД, не из запроса
  res.set({
    'Content-Type': file.mimeType,
    'Content-Disposition': `attachment; filename="${encodeURIComponent(file.originalName)}"`,
  });
  return new StreamableFile(fs.createReadStream(absolutePath));
}
```

**Path traversal:** путь к файлу на диске строится **исключительно** из (а) доверенного корня из `.env` и (б) `storedName` — UUID, сгенерированного сервером при загрузке и хранящегося в БД. Ни один сегмент пути никогда не приходит напрямую из HTTP-запроса (ни `:fileId` — это первичный ключ БД для lookup, а не имя файла, ни любой другой параметр). Это делает traversal структурно невозможным без отдельных проверок вида `path.normalize`/allowlist символов — сама архитектура (косвенный доступ через БД, а не прямой доступ по имени из запроса) уже закрывает вектор. _(Ресерч подтвердил общий принцип «путь не должен строиться из недоверенного ввода» на 3 первичных источниках; конкретный код-рецепт с `path.normalize` + проверкой «resolved path within root» как отдельная защита не был подтверждён как отдельно валидированный best practice — но он не противоречит и является стандартной defense-in-depth практикой, если решите добавить его как дополнительный слой сверх архитектурной защиты выше.)_

`Content-Disposition` — обязательно санитизировать/энкодить `originalName` (через `encodeURIComponent`) при подстановке в заголовок, чтобы избежать header injection через специальные символы в оригинальном имени файла.

---

## 4. Frontend: загрузка с прогрессом (Фаза 5)

_Ресерч не нашёл высокодостоверных первичных источников по этому конкретному пункту (ни NestJS, ни Next.js доки не покрывают клиентский upload UX) — раздел ниже основан на устоявшейся практике экосистемы React/Next.js, а не на верифицированных ресерчем утверждениях._

Ключевой факт: `fetch` **не даёт** события прогресса для upload-стрима (`ReadableStream` тела запроса — это для download, не upload; upload progress через fetch не поддерживается ни в одном браузере на уровне стандартного API). Для реального прогресс-бара при загрузке нужен один из двух путей:

- **`XMLHttpRequest`** напрямую — `xhr.upload.addEventListener('progress', ...)`. Не требует зависимостей, минимальный boilerplate под один upload-компонент.
- Обёртка поверх XHR из экосистемы (`axios` с `onUploadProgress`) — если `axios` уже используется в проекте для других вызовов, имеет смысл переиспользовать; если нет — не тянуть ради одного эндпоинта, хватит голого XHR.

Блокировка повторной загрузки — локальный React state (`isUploading: boolean`), диз-эйблящий input/кнопку до `onload`/`onerror` XHR-колбэка.

Обработка ошибок backend: маппить коды на понятные сообщения в UI — `400` (невалидный тип/данные), `403` (не организатор), `404` (встреча не найдена), `413` (превышен лимит размера — multer/Nest вернёт это автоматически при превышении `limits.fileSize`).

## 5. Frontend: скачивание/открытие файла (Фаза 6)

Так как `GET /meetings/:id/files/:fileId` защищён `JwtAuthGuard` через заголовок `Authorization: Bearer <token>`, простой `<a href="...">` клик не сработает — браузер не приложит произвольный заголовок к обычной навигации по ссылке. Рабочий паттерн: `fetch` с `Authorization`-заголовком → получить `Blob` из ответа → `URL.createObjectURL(blob)` → программный клик по временному `<a>` с этим URL → `URL.revokeObjectURL` после скачивания. Единственный источник, найденный по этой теме (`blog.mellisdesigns.com`), не прошёл барьер первичности ресерча (не был верифицирован состязательно), поэтому это — общеизвестный паттерн, а не факт, подтверждённый цепочкой независимых источников; при реализации стоит протестировать вручную на большом файле (память на blob для видео/аудио файлов может быть ощутимой — тут действительно единственный практичный вариант, так как альтернатива с query-параметром токена в URL менее безопасна: токен оседает в логах сервера/прокси/истории браузера).

---

## 6. Тестирование: e2e для multipart upload (все фазы)

Официальный образец NestJS (`sample/29-file-upload`) — canonical паттерн, напрямую переносимый на структуру `test/meetings.e2e-spec.ts`, уже используемую в проекте _(high confidence, первичный источник)_:

```ts
await request(app.getHttpServer())
  .post(`/meetings/${meetingId}/files`)
  .set("Authorization", `Bearer ${organizerToken}`)
  .attach("file", "./test/fixtures/sample.mp4")
  .expect(201);

await request(app.getHttpServer())
  .post(`/meetings/${meetingId}/files`)
  .set("Authorization", `Bearer ${organizerToken}`)
  .attach("file", "./test/fixtures/malware.exe")
  .expect(400); // недопустимый тип — паттерн из официального образца NestJS
```

Дополнительно к готовому паттерну образца — по аналогии с `meetings.e2e-spec.ts`: кейсы 403 (не-организатор пытается загрузить / посторонний пытается скачать) и 404 (несуществующая встреча/файл), плюс отдельный набор фикстур в `test/fixtures/` — по одному валидному файлу на каждый допустимый тип и минимум один невалидный. Между тестами — очистка тестовой `uploads/`-директории (`afterEach`/`afterAll` с `fs.rm(testUploadsDir, { recursive: true })`), аналогично тому, как e2e-тесты уже truncate'ят таблицы БД между прогонами.

---

## Открытые вопросы (не покрыты ресерчем на достаточном уровне достоверности)

1. Действительно ли встроенный `FileTypeValidator` в используемой в проекте версии `@nestjs/common` делает реальную magic-byte проверку, или пропускает через `mimetype` от multer — **требует эмпирической проверки в этом репо** перед тем, как принимать решение, нужен ли отдельный `file-type`-based слой.
2. Конкретная цифра `MAX_FILE_SIZE_BYTES` — продуктовое решение, не техническое; в этом документе дана только отправная точка (500 MB–1 GB).
3. Лёгкая обёртка для upload-прогресса в React/HeroUI v3 — устоявшегося рекомендованного пакета под этот конкретный стек ресерч не нашёл; решение (голый XHR vs axios) стоит принять на этапе реализации Фазы 5, глядя на то, что уже используется в `apps/web` для остальных HTTP-вызовов.

---

## Источники (первичные и наиболее релевантные)

- NestJS — File Upload: https://docs.nestjs.com/techniques/file-upload
- NestJS — Streaming Files: https://docs.nestjs.com/techniques/streaming-files
- NestJS — Configuration (ConfigModule): https://docs.nestjs.com/techniques/configuration
- NestJS `FileTypeValidator` исходник: https://github.com/nestjs/nest/blob/master/packages/common/pipes/file/file-type.validator.ts
- NestJS официальный e2e-образец file-upload: https://github.com/nestjs/nest/blob/master/sample/29-file-upload/e2e/app/app.e2e-spec.ts
- Prisma — Referential Actions (cascade): https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/referential-actions
- OWASP File Upload Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- OWASP Unrestricted File Upload: https://owasp.org/www-community/vulnerabilities/Unrestricted_File_Upload
- OWASP WSTG — Test Upload of Unexpected File Types: https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/10-Business_Logic_Testing/08-Test_Upload_of_Unexpected_File_Types
- StackHawk — Node.js Path Traversal Guide: https://www.stackhawk.com/blog/node-js-path-traversal-guide-examples-and-prevention/
- Transloadit — Secure API File Uploads With Magic Numbers: https://transloadit.com/devtips/secure-api-file-uploads-with-magic-numbers/
