import { expect, test } from '@playwright/test';
import { FAKE_SUMMARY } from './fake-gemini.ts';
import {
  createCompletedSession,
  deleteSessionViaApi,
  requireE2ECredentials,
  signIn,
} from './helpers.ts';

/**
 * Verifies that clicking "Download Markdown" on the Results screen triggers a browser
 * download with an expected filename and non-empty markdown report contents.
 */
test('candidate can download an interview report as Markdown', async ({ page }) => {
  const credentials = requireE2ECredentials();
  await signIn(page, credentials);

  const seeded = await createCompletedSession(page, {
    roleId: 'backend-developer',
    focus: 'API design',
    questionText: 'How do you handle rate limiting across multiple API instances?',
    answerText: 'I use a Redis-backed token bucket with standard Retry-After headers.',
  });

  try {
    await page.goto(`/interview/${seeded.sessionId}/feedback`);
    await expect(page.getByText(FAKE_SUMMARY)).toBeVisible({ timeout: 30_000 });

    const downloadButton = page.getByRole('button', { name: /download markdown/i });
    await expect(downloadButton).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    await downloadButton.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(
      /^interview-report-backend-developer-\d{4}-\d{2}-\d{2}\.md$/,
    );

    const stream = await download.createReadStream();
    expect(stream).not.toBeNull();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const reportContent = Buffer.concat(chunks).toString('utf8');

    expect(reportContent.length).toBeGreaterThan(0);
    expect(reportContent).toContain('# Interview Report: Backend Developer');
    expect(reportContent).toContain('## Performance Summary');
    expect(reportContent).toContain(FAKE_SUMMARY);
    expect(reportContent).toContain('## Transcript');
    expect(reportContent).toContain(seeded.questionText);
    expect(reportContent).toContain(seeded.answerText);
  } finally {
    await deleteSessionViaApi(page, seeded.sessionId);
  }
});
