import { expect, test } from '@playwright/test';
import { requireE2ECredentials, signIn } from './helpers.ts';

/**
 * Blocked by FX-11 (#339): apps/web/src/App.tsx currently defines only explicit routes and
 * lacks a wildcard `path="*"` route / NotFound screen. Navigating to an unknown URL renders
 * only the navbar with an empty route outlet.
 *
 * Once FX-11 merges, remove `test.fixme(...)` and align the 404 heading / recovery link
 * assertions with the implemented NotFound component.
 */
test.fixme(
  'unknown URL renders a 404 page with navigation back to the app (blocked by FX-11 #339)',
  async ({ page }) => {
    const credentials = requireE2ECredentials();
    await signIn(page, credentials);

    await page.goto('/this-route-does-not-exist-ts8');

    await expect(page.getByRole('heading', { name: /404|page not found/i })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /dashboard|home|back/i }),
    ).toBeVisible();
  },
);
