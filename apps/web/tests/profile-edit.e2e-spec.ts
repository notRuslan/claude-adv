import { test, expect, type Page } from '@playwright/test';

const API_URL = 'http://localhost:3001';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

async function signIn(page: Page, userId: string, email: string) {
  const token = buildFakeAccessToken({ sub: userId, email });
  await page.addInitScript((value) => {
    window.localStorage.setItem('accessToken', value);
  }, token);
}

async function mockProfile(
  page: Page,
  profile: { name: string; email: string; avatarUrl: string | null },
) {
  await page.route(`${API_URL}/users/me`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: profile });
      return;
    }
    await route.fallback();
  });
}

async function mockUpdateName(
  page: Page,
  handler: (name: string) => { status: number; json?: unknown },
) {
  await page.route(`${API_URL}/users/me`, async (route) => {
    if (route.request().method() !== 'PATCH') {
      await route.fallback();
      return;
    }
    const body = route.request().postDataJSON() as { name: string };
    const result = handler(body.name);
    await route.fulfill({ status: result.status, json: result.json });
  });
}

test.describe('profile edit page', () => {
  test('redirects to /login when no access token is present', async ({
    page,
  }) => {
    await page.goto('/profile/edit');

    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  });

  test('prefills the name field with the current profile name', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await expect(page.getByLabel('Имя')).toHaveValue('Jane Doe');
  });

  test('saves the new name and returns to /profile', async ({ page }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await mockUpdateName(page, (name) => ({
      status: 200,
      json: { name, email: 'jane@example.com', avatarUrl: null },
    }));

    await page.goto('/profile/edit');
    await expect(page.getByLabel('Имя')).toHaveValue('Jane Doe');

    await page.getByLabel('Имя').fill('Jane Smith');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page).toHaveURL('/profile');
  });

  test('shows the updated name on /profile after saving', async ({ page }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    let currentName = 'Jane Doe';
    await page.route(`${API_URL}/users/me`, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          json: {
            name: currentName,
            email: 'jane@example.com',
            avatarUrl: null,
          },
        });
        return;
      }
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON() as { name: string };
        currentName = body.name;
        await route.fulfill({
          status: 200,
          json: {
            name: currentName,
            email: 'jane@example.com',
            avatarUrl: null,
          },
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/profile/edit');
    await expect(page.getByLabel('Имя')).toHaveValue('Jane Doe');

    await page.getByLabel('Имя').fill('Jane Smith');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page).toHaveURL('/profile');
    await expect(
      page.getByRole('heading', { name: 'Jane Smith' }),
    ).toBeVisible();
  });

  test('shows the backend error message when saving fails', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await mockUpdateName(page, () => ({
      status: 400,
      json: { message: 'Bad Request' },
    }));

    await page.goto('/profile/edit');
    await expect(page.getByLabel('Имя')).toHaveValue('Jane Doe');

    await page.getByLabel('Имя').fill('Jane Smith');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Bad Request' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
  });

  test('shows a generic error alert when saving fails without a backend message', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await mockUpdateName(page, () => ({ status: 500, json: {} }));

    await page.goto('/profile/edit');
    await expect(page.getByLabel('Имя')).toHaveValue('Jane Doe');

    await page.getByLabel('Имя').fill('Jane Smith');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Не удалось сохранить имя' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
  });
});

test.describe('profile edit page — password change form', () => {
  test('renders current, new and confirmation password fields', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await expect(page.getByLabel('Текущий пароль')).toBeVisible();
    await expect(page.getByLabel('Новый пароль')).toBeVisible();
    await expect(page.getByLabel('Подтверждение пароля')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Изменить пароль' }),
    ).toBeVisible();
  });

  test('blocks submission and shows an error when the new password and confirmation do not match', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    let passwordRequestCount = 0;
    await page.route(`${API_URL}/users/me/password`, async (route) => {
      passwordRequestCount += 1;
      await route.fulfill({ status: 204 });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Текущий пароль').fill('old-password');
    await page.getByLabel('Новый пароль').fill('new-password-1');
    await page.getByLabel('Подтверждение пароля').fill('new-password-2');
    await page.getByRole('button', { name: 'Изменить пароль' }).click();

    await expect(page.getByText('Пароли не совпадают')).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
    expect(passwordRequestCount).toBe(0);
  });

  test('shows a success message after changing the password', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/users/me/password`, async (route) => {
      await route.fulfill({ status: 204 });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Текущий пароль').fill('old-password');
    await page.getByLabel('Новый пароль').fill('new-password-1');
    await page.getByLabel('Подтверждение пароля').fill('new-password-1');
    await page.getByRole('button', { name: 'Изменить пароль' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Пароль изменён' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
    await expect(page.getByLabel('Текущий пароль')).toHaveValue('');
    await expect(page.getByLabel('Новый пароль')).toHaveValue('');
  });

  test('shows an error when the current password is incorrect', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/users/me/password`, async (route) => {
      await route.fulfill({
        status: 401,
        json: {
          statusCode: 401,
          message: 'Current password is incorrect',
        },
      });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Текущий пароль').fill('wrong-password');
    await page.getByLabel('Новый пароль').fill('new-password-1');
    await page.getByLabel('Подтверждение пароля').fill('new-password-1');
    await page.getByRole('button', { name: 'Изменить пароль' }).click();

    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Current password is incorrect' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
  });

  test('redirects to /login when the session token is invalid or expired', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/users/me/password`, async (route) => {
      await route.fulfill({
        status: 401,
        json: {
          statusCode: 401,
          message: 'Invalid or expired token',
        },
      });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Текущий пароль').fill('old-password');
    await page.getByLabel('Новый пароль').fill('new-password-1');
    await page.getByLabel('Подтверждение пароля').fill('new-password-1');
    await page.getByRole('button', { name: 'Изменить пароль' }).click();

    await expect(page).toHaveURL('/login');
  });
});

test.describe('profile edit page — avatar upload field', () => {
  test('renders a file input for the avatar with an upload button', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await expect(page.getByLabel('Файл аватара')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeVisible();
  });

  test('shows an error and disables the upload button for a disallowed file extension', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'malware.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('not an image'),
    });

    await expect(
      page.getByRole('alert').filter({ hasText: 'Недопустимый формат файла' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeDisabled();
  });

  test('shows an error and disables the upload button for a file over the size limit', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'huge-avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(11 * 1024 * 1024, 1),
    });

    await expect(
      page.getByRole('alert').filter({ hasText: 'слишком большой' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeDisabled();
  });

  test('accepts a valid avatar file and enables the upload button without an error', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });

    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeEnabled();
  });

  test('clears a previous error once a valid file is selected', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile/edit');

    const avatarInput = page.getByLabel('Файл аватара');
    await avatarInput.setInputFiles({
      name: 'malware.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('not an image'),
    });
    await expect(
      page.getByRole('alert').filter({ hasText: 'Недопустимый формат файла' }),
    ).toBeVisible();

    await avatarInput.setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });

    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeEnabled();
  });

  test('uploads the selected file to POST /users/me/avatar and shows a success message', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });

    let uploadedFieldName: string | undefined;
    let uploadedFileName: string | undefined;
    let authHeader: string | undefined;
    await page.route(`${API_URL}/users/me/avatar`, async (route) => {
      const request = route.request();
      authHeader = request.headers()['authorization'];
      const body = request.postData() ?? '';
      const fieldMatch = body.match(/name="([^"]+)"; filename="([^"]+)"/);
      uploadedFieldName = fieldMatch?.[1];
      uploadedFileName = fieldMatch?.[2];
      await route.fulfill({
        status: 201,
        json: {
          filename: 'stored-avatar.png',
          originalName: 'avatar.png',
          size: 14,
          mimeType: 'image/png',
          avatarUrl: '/uploads/avatars/stored-avatar.png',
        },
      });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });
    await page.getByRole('button', { name: 'Обновить аватар' }).click();

    await expect(page.getByText('Аватар обновлён')).toBeVisible();
    expect(uploadedFieldName).toBe('avatar');
    expect(uploadedFileName).toBe('avatar.png');
    expect(authHeader).toBe(
      'Bearer ' +
        buildFakeAccessToken({
          sub: 'user-1',
          email: 'jane@example.com',
        }),
    );
    await expect(
      page.getByRole('button', { name: 'Обновить аватар' }),
    ).toBeDisabled();
  });

  test('shows the backend error message when the avatar upload is rejected', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/users/me/avatar`, async (route) => {
      await route.fulfill({
        status: 400,
        json: { message: 'Unsupported file type' },
      });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });
    await page.getByRole('button', { name: 'Обновить аватар' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Unsupported file type' }),
    ).toBeVisible();
    await expect(page).toHaveURL('/profile/edit');
  });

  test('redirects to /login when the avatar upload returns 401', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/users/me/avatar`, async (route) => {
      await route.fulfill({ status: 401, json: { message: 'Unauthorized' } });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });
    await page.getByRole('button', { name: 'Обновить аватар' }).click();

    await expect(page).toHaveURL('/login');
  });

  test('shows the updated avatar on /profile after uploading', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    let currentAvatarUrl: string | null = null;
    const newAvatarUrl = '/uploads/avatars/new-avatar.png';

    await page.route(`${API_URL}/users/me`, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          json: {
            name: 'Jane Doe',
            email: 'jane@example.com',
            avatarUrl: currentAvatarUrl,
          },
        });
        return;
      }
      await route.fallback();
    });
    await page.route(`${API_URL}/users/me/avatar`, async (route) => {
      currentAvatarUrl = newAvatarUrl;
      await route.fulfill({
        status: 201,
        json: {
          filename: 'new-avatar.png',
          originalName: 'avatar.png',
          size: 14,
          mimeType: 'image/png',
          avatarUrl: newAvatarUrl,
        },
      });
    });
    await page.route(`${API_URL}${newAvatarUrl}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: ONE_PIXEL_PNG,
      });
    });

    await page.goto('/profile/edit');

    await page.getByLabel('Файл аватара').setInputFiles({
      name: 'avatar.png',
      mimeType: 'image/png',
      buffer: Buffer.from('fake png bytes'),
    });
    await page.getByRole('button', { name: 'Обновить аватар' }).click();
    await expect(page.getByText('Аватар обновлён')).toBeVisible();

    await page.getByRole('link', { name: '← Назад' }).click();

    await expect(page).toHaveURL('/profile');
    await expect(page.getByRole('img', { name: 'Jane Doe' })).toHaveAttribute(
      'src',
      `${API_URL}${newAvatarUrl}`,
    );
  });
});
