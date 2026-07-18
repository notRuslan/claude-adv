import { test, expect, type Page } from '@playwright/test';

const API_URL = 'http://localhost:3001';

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
