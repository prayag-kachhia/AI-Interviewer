import { expect, test } from '@playwright/test';
import { requireE2ECredentials, signIn } from './helpers.ts';

/**
 * Verifies that a signed-in non-admin user attempting to visit /admin receives the real
 * 404 authorization response from GET /api/admin/stats, sees the 404 screen, and sees no
 * admin-only metrics or controls.
 */
test('non-admin user visiting /admin receives 404 and sees no admin content', async ({ page }) => {
  const credentials = requireE2ECredentials();
  await signIn(page, credentials);

  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^admin$/i })).toHaveCount(0);

  const statsResponsePromise = page.waitForResponse((res) =>
    res.url().includes('/api/admin/stats'),
  );
  await page.goto('/admin');
  const statsResponse = await statsResponsePromise;

  expect(statsResponse.status()).toBe(404);

  await expect(
    page.getByRole('heading', { name: /404 - not found \/ access denied/i }),
  ).toBeVisible();
  await expect(
    page.getByText(/you do not have administrative privileges to access the owner dashboard/i),
  ).toBeVisible();

  await expect(page.getByRole('heading', { name: /owner dashboard/i })).toHaveCount(0);
  await expect(page.getByText('Total Users')).toHaveCount(0);
  await expect(page.getByText('Platform Admin')).toHaveCount(0);

  await page.getByRole('link', { name: /return to dashboard/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
