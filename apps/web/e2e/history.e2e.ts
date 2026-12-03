import { expect, test } from '@playwright/test';
import { FAKE_SUMMARY } from './fake-gemini.ts';
import {
  createCompletedSession,
  deleteSessionViaApi,
  requireE2ECredentials,
  signIn,
} from './helpers.ts';

/**
 * Verifies the History flow end-to-end against isolated session data:
 * listing a completed interview, opening its results page, cancelling deletion,
 * and confirming deletion with persistent UI removal.
 */
test('candidate can list, open, and delete an interview in history', async ({ page }) => {
  const credentials = requireE2ECredentials();
  await signIn(page, credentials);

  const seeded = await createCompletedSession(page, {
    roleId: 'data-analyst',
    focus: 'SQL',
    questionText: 'How would you investigate a sudden 15% drop in daily active users?',
    answerText: 'I segment DAU by platform, acquisition channel, and recent releases in SQL.',
  });

  let deletedViaUi = false;
  try {
    await page.goto('/history');
    await expect(page.getByRole('heading', { name: /interview history/i })).toBeVisible();

    const sessionCard = page.getByTestId(`history-session-${seeded.sessionId}`);
    await expect(sessionCard).toBeVisible();
    await expect(sessionCard.getByRole('heading', { name: 'Data Analyst' })).toBeVisible();
    await expect(sessionCard.getByText('Ready')).toBeVisible();
    await expect(sessionCard.getByTestId('history-overall-score')).toContainText('4/5');

    await sessionCard.getByRole('link', { name: /view results/i }).click();
    await expect(page).toHaveURL(new RegExp(`/interview/${seeded.sessionId}/feedback$`));
    await expect(page.getByText(FAKE_SUMMARY)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(seeded.answerText)).toBeVisible();

    await page.goto('/history');
    await expect(sessionCard).toBeVisible();

    await sessionCard.getByRole('button', { name: /^delete$/i }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: /delete interview\?/i })).toBeVisible();
    await expect(dialog).toContainText('Data Analyst');

    // Cancelling keeps the record intact.
    await dialog.getByRole('button', { name: /cancel/i }).click();
    await expect(dialog).toBeHidden();
    await expect(sessionCard).toBeVisible();

    // Confirming permanently deletes the session and updates the list.
    await sessionCard.getByRole('button', { name: /^delete$/i }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /delete interview/i }).click();

    await expect(dialog).toBeHidden();
    await expect(sessionCard).toHaveCount(0);
    deletedViaUi = true;

    await page.reload();
    await expect(page.getByRole('heading', { name: /interview history/i })).toBeVisible();
    await expect(page.getByTestId(`history-session-${seeded.sessionId}`)).toHaveCount(0);
  } finally {
    if (!deletedViaUi) {
      await deleteSessionViaApi(page, seeded.sessionId);
    }
  }
});
