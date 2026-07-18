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

test.describe('shared Header via root layout', () => {
  test('is visible on the dashboard (/) once authenticated', async ({
    page,
  }) => {
    await signIn(page, 'user-1', 'user@example.com');
    await page.route(`${API_URL}/meetings`, async (route) => {
      await route.fulfill({ status: 200, json: [] });
    });

    await page.goto('/');

    await expect(
      page.getByRole('link', { name: /user@example\.com/ }),
    ).toBeVisible();
  });

  test('is not rendered on the public /login page', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('link', { name: /@/ })).toHaveCount(0);
  });
});
