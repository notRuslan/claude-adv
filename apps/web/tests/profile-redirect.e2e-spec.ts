import { test, expect } from '@playwright/test';

test('redirects to /login when no access token is present', async ({
  page,
}) => {
  await page.goto('/profile');

  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
});
