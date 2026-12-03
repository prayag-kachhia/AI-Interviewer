import { expect, test } from '@playwright/test';
import { requireE2ECredentials, signIn } from './helpers.ts';

type ThemeState = {
  label: string;
  nextLabel: string;
  hasDarkClass: boolean;
  hasGraphiteClass: boolean;
  bodyBg: string;
};

const THEME_SEQUENCE: ThemeState[] = [
  {
    label: 'Swiss',
    nextLabel: 'Haute',
    hasDarkClass: false,
    hasGraphiteClass: false,
    bodyBg: 'rgb(245, 245, 240)',
  },
  {
    label: 'Haute',
    nextLabel: 'Graphite',
    hasDarkClass: true,
    hasGraphiteClass: false,
    bodyBg: 'rgb(12, 12, 14)',
  },
  {
    label: 'Graphite',
    nextLabel: 'Swiss',
    hasDarkClass: true,
    hasGraphiteClass: true,
    bodyBg: 'rgb(9, 9, 11)',
  },
];

/**
 * Verifies cycling through Swiss, Haute, and Graphite themes via the navbar toggle,
 * DOM/visual theme state updates, and persistence across navigation and page reload.
 */
test('candidate can switch themes and selection persists across navigation and reload', async ({
  page,
}) => {
  const credentials = requireE2ECredentials();
  await signIn(page, credentials);
  await page.goto('/dashboard');

  const themeToggle = page.getByRole('button', { name: /^Theme: .+ Switch to /i });
  await expect(themeToggle).toBeVisible();

  const initialAriaLabel = (await themeToggle.getAttribute('aria-label')) ?? '';
  const initialIndex = THEME_SEQUENCE.findIndex((t) =>
    initialAriaLabel.startsWith(`Theme: ${t.label}.`),
  );
  expect(initialIndex).toBeGreaterThanOrEqual(0);

  const html = page.locator('html');
  const body = page.locator('body');

  for (let step = 1; step <= THEME_SEQUENCE.length; step += 1) {
    await themeToggle.click();
    const expected = THEME_SEQUENCE[(initialIndex + step) % THEME_SEQUENCE.length];

    await expect(themeToggle).toHaveAttribute(
      'aria-label',
      `Theme: ${expected.label}. Switch to ${expected.nextLabel}`,
    );

    if (expected.hasDarkClass) {
      await expect(html).toHaveClass(/\bdark\b/);
    } else {
      await expect(html).not.toHaveClass(/\bdark\b/);
    }

    if (expected.hasGraphiteClass) {
      await expect(html).toHaveClass(/\bgraphite\b/);
    } else {
      await expect(html).not.toHaveClass(/\bgraphite\b/);
    }

    await expect(body).toHaveCSS('background-color', expected.bodyBg);
  }

  // Switch once more so we verify persistence of a non-default choice across navigation and reload.
  await themeToggle.click();
  const persisted = THEME_SEQUENCE[(initialIndex + 1) % THEME_SEQUENCE.length];
  const expectedAriaLabel = `Theme: ${persisted.label}. Switch to ${persisted.nextLabel}`;

  await expect(themeToggle).toHaveAttribute('aria-label', expectedAriaLabel);

  await page.goto('/history');
  await expect(page.getByRole('heading', { name: /interview history/i })).toBeVisible();
  await expect(themeToggle).toHaveAttribute('aria-label', expectedAriaLabel);
  await expect(body).toHaveCSS('background-color', persisted.bodyBg);

  await page.reload();
  await expect(page.getByRole('heading', { name: /interview history/i })).toBeVisible();
  await expect(themeToggle).toHaveAttribute('aria-label', expectedAriaLabel);
  await expect(body).toHaveCSS('background-color', persisted.bodyBg);
});
