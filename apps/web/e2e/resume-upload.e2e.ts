import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { requireE2ECredentials, signIn } from './helpers.ts';

const RESUME = fileURLToPath(new URL('./fixtures/resume.pdf', import.meta.url));

/**
 * Verifies PDF resume upload on the dashboard, fake-Gemini AI parsing, automatic redirect
 * to the profile screen, and rendering of the extracted candidate profile fields.
 */
test('candidate can upload a PDF resume and view AI-parsed profile details', async ({ page }) => {
  const credentials = requireE2ECredentials();

  await signIn(page, credentials);
  await page.goto('/dashboard');

  const analyzeButton = page.getByRole('button', { name: /analyze resume/i });
  await expect(analyzeButton).toBeDisabled();

  await page.getByLabel('Upload PDF resume').setInputFiles(RESUME);
  await expect(page.getByText('resume.pdf')).toBeVisible();
  await expect(page.getByText(/ready to analyze/i)).toBeVisible();
  await expect(analyzeButton).toBeEnabled();

  await analyzeButton.click();

  await expect(page.getByText(/analysis complete!/i)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/profile$/, { timeout: 15_000 });

  await expect(page.getByRole('heading', { name: 'E2E Candidate' })).toBeVisible();
  await expect(
    page.getByText('Final-year student who builds full-stack web apps.'),
  ).toBeVisible();
  await expect(page.getByText('TypeScript')).toBeVisible();
  await expect(page.getByText('React')).toBeVisible();
  await expect(page.getByText('PostgreSQL')).toBeVisible();
  await expect(page.getByText('resume.pdf')).toBeVisible();
});
