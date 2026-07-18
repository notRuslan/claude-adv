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

test.describe('shared Header via root layout', () => {
  test('is visible on the dashboard (/) once authenticated, showing the fetched name and avatar', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'user@example.com');
    await mockProfile(page, {
      name: 'Jane Doe',
      email: 'user@example.com',
      avatarUrl: '/uploads/avatars/jane.png',
    });
    await mockAvatarImage(page, '/uploads/avatars/jane.png');
    await page.route(`${API_URL}/meetings`, async (route) => {
      await route.fulfill({ status: 200, json: [] });
    });

    await page.goto('/');

    const identityLink = page.getByRole('link', { name: 'Jane Doe' });
    await expect(identityLink).toBeVisible();
    await expect(identityLink.getByRole('img')).toHaveAttribute(
      'src',
      `${API_URL}/uploads/avatars/jane.png`,
    );
  });

  test('shows the fallback initial when the profile has no avatarUrl', async ({
    page,
  }) => {
    await signIn(page, 'user-2', 'bob@example.com');
    await mockProfile(page, {
      name: 'Bob Smith',
      email: 'bob@example.com',
      avatarUrl: null,
    });
    await page.route(`${API_URL}/meetings`, async (route) => {
      await route.fulfill({ status: 200, json: [] });
    });

    await page.goto('/');

    const identityLink = page.getByRole('link', { name: 'Bob Smith' });
    await expect(identityLink).toBeVisible();
    await expect(identityLink.getByRole('img')).toHaveCount(0);
    await expect(identityLink.getByText('B', { exact: true })).toBeVisible();
  });

  test('is not rendered on the public /login page', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('link', { name: /@/ })).toHaveCount(0);
  });
});
