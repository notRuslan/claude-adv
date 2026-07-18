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
    await route.fulfill({ status: 200, json: profile });
  });
}

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function mockAvatarImage(page: Page, avatarUrl: string) {
  await page.route(`${API_URL}${avatarUrl}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: ONE_PIXEL_PNG,
    });
  });
}

test.describe('profile page', () => {
  test('redirects to /login when no access token is present', async ({
    page,
  }) => {
    await page.goto('/profile');

    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  });

  test('displays name, email and avatar image from API', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'jane@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'jane@example.com',
      avatarUrl: '/uploads/avatars/jane.png',
    });
    await mockAvatarImage(page, '/uploads/avatars/jane.png');

    await page.goto('/profile');

    const heading = page.getByRole('heading', { name: 'Jane Doe' });
    await expect(heading).toBeVisible();
    const identity = heading.locator('..');
    const profileHeader = identity.locator('..');
    await expect(identity.getByText('jane@example.com')).toBeVisible();
    await expect(profileHeader.getByRole('img')).toHaveAttribute(
      'src',
      `${API_URL}/uploads/avatars/jane.png`,
    );
  });

  test('displays fallback initial when avatarUrl is absent', async ({
    page,
  }) => {
    await signIn(page, 'user-2', 'bob@example.com');
    await mockProfile(page, {
      name: 'Bob Smith',
      email: 'bob@example.com',
      avatarUrl: null,
    });

    await page.goto('/profile');

    const heading = page.getByRole('heading', { name: 'Bob Smith' });
    await expect(heading).toBeVisible();
    const identity = heading.locator('..');
    const profileHeader = identity.locator('..');
    await expect(identity.getByText('bob@example.com')).toBeVisible();
    await expect(profileHeader.getByRole('img')).toHaveCount(0);
    await expect(profileHeader.getByText('B', { exact: true })).toBeVisible();
  });
});
