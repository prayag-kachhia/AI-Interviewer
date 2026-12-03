import { expect, test } from '@playwright/test';
import { requireE2ECredentials, signIn } from './helpers.ts';

/**
 * Verifies the Profile -> Delete Account UI flow safely by intercepting DELETE /api/auth/account
 * at the browser boundary so the shared E2E_EMAIL account is never deleted.
 */
test('candidate can complete the delete-account confirmation flow safely with mocked deletion API', async ({
  page,
}) => {
  const credentials = requireE2ECredentials();
  await signIn(page, credentials);

  let deleteRequestCount = 0;
  let hadAuthorizationHeader = false;

  await page.route('**/api/auth/account', async (route) => {
    if (route.request().method() === 'DELETE') {
      deleteRequestCount += 1;
      hadAuthorizationHeader = Boolean(route.request().headers()['authorization']);
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.continue();
  });

  await page.goto('/profile');

  const deleteTrigger = page.getByRole('button', { name: /delete account/i });
  await expect(deleteTrigger).toBeVisible();
  await deleteTrigger.click();

  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /confirm account deletion/i })).toBeVisible();
  await expect(dialog.getByText(/the following will be permanently erased/i)).toBeVisible();

  const confirmButton = dialog.getByRole('button', { name: /yes, delete everything/i });
  await expect(confirmButton).toBeDisabled();

  const confirmationInput = dialog.getByPlaceholder('Type DELETE');
  await confirmationInput.fill('delete');
  await expect(confirmButton).toBeDisabled();

  await confirmationInput.fill('DELETE');
  await expect(confirmButton).toBeEnabled();

  await confirmButton.click();

  await expect.poll(() => deleteRequestCount).toBe(1);
  expect(hadAuthorizationHeader).toBe(true);

  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByText('Your account and all associated data have been permanently deleted.'),
  ).toBeVisible();

  // Confirm the client session was signed out and protected routes redirect back to /login.
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});
