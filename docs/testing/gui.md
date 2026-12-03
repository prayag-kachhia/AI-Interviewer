# GUI End-to-End Testing (TS-8)

## Purpose

This document records browser-level Playwright GUI test coverage for the AI Interviewer web application beyond the original golden path (`apps/web/e2e/golden-path.e2e.ts`), along with browser configuration, execution instructions, observed run status, and historical accessibility verification from PN-5.

## Test coverage

All E2E specs live in `apps/web/e2e/` (`*.e2e.ts`), run against a throwaway PostgreSQL database with migrations applied, a real Supabase Auth test account, and the local fake Gemini server (`apps/web/e2e/fake-gemini.ts`).

| Feature / Flow | Test File / Test Name | Main Behaviour Verified | Status |
|---|---|---|---|
| Golden path (existing) | `apps/web/e2e/golden-path.e2e.ts` — `a candidate can practise a typed interview and get feedback` | Sign-in, resume upload, typed interview setup, 2 answers, ending interview, and reading fake-Gemini feedback | Implemented |
| Resume upload | `apps/web/e2e/resume-upload.e2e.ts` — `candidate can upload a PDF resume and view AI-parsed profile details` | PDF fixture upload (`e2e/fixtures/resume.pdf`), fake-Gemini analysis state, automatic redirect to `/profile`, and rendered AI-parsed profile fields | Implemented |
| History: list, open, delete | `apps/web/e2e/history.e2e.ts` — `candidate can list, open, and delete an interview in history` | Isolated session listing on `/history`, navigating via `View Results` to `/interview/:sessionId/feedback`, cancelling delete confirmation, confirming delete, and reload persistence | Implemented |
| Results download | `apps/web/e2e/results-download.e2e.ts` — `candidate can download an interview report as Markdown` | Enabling and clicking `Download Markdown` on `/interview/:sessionId/feedback`, browser download event, expected `.md` filename, and non-empty Markdown content with feedback & transcript | Implemented |
| Profile → delete account | `apps/web/e2e/profile-delete.e2e.ts` — `candidate can complete the delete-account confirmation flow safely with mocked deletion API` | Delete-account modal, `DELETE` confirmation gating, interception of `DELETE /api/auth/account` (mocked `204` so `E2E_EMAIL` is never deleted), redirect to `/login` with confirmation banner, and signed-out state | Implemented |
| Theme switching | `apps/web/e2e/theme.e2e.ts` — `candidate can switch themes and selection persists across navigation and reload` | Cycling Swiss, Haute, and Graphite via the navbar theme toggle, accessible label & `<html>` class / `body` background updates, and persistence across navigation and `page.reload()` | Implemented |
| Unknown URL → 404 | `apps/web/e2e/not-found.e2e.ts` — `unknown URL renders a 404 page with navigation back to the app (blocked by FX-11 #339)` | Still marked `test.fixme`: asserts a 404 heading and recovery link on an unknown route | Not enabled: FX-11 (PR #379) added the 404 page, but the test is still `test.fixme` |
| Admin route → 404 (non-admin) | `apps/web/e2e/admin-access.e2e.ts` — `non-admin user visiting /admin receives 404 and sees no admin content` | Absence of Admin nav link, `GET /api/admin/stats` returning HTTP `404`, rendering of `404 - Not Found / Access Denied` without admin metrics, and `Return to Dashboard` navigation | Implemented |

## How to run

### Prerequisites

1. **Throwaway PostgreSQL database (never the shared/production database)** with Prisma migrations applied:

   ```bash
   docker run --name interview-e2e-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=interview_e2e -p 5433:5432 -d postgres:16-alpine
   ```

2. **Environment variables** (checked by `apps/web/playwright.config.ts` and the E2E specs):

   | Variable | Purpose |
   |---|---|
   | `DATABASE_URL` | Throwaway Postgres connection string (e.g. `postgresql://postgres:postgres@localhost:5433/interview_e2e`) |
   | `SUPABASE_URL` | Supabase project URL (matches `VITE_SUPABASE_URL`) |
   | `SUPABASE_ANON_KEY` | Supabase public anon key (matches `VITE_SUPABASE_ANON_KEY`) |
   | `E2E_EMAIL` | Dedicated non-admin Supabase test account email (tests skip if unset) |
   | `E2E_PASSWORD` | Password for the dedicated `E2E_EMAIL` test account (tests skip if unset) |

   Apply migrations to the throwaway database before running Playwright:

   ```bash
   bun run --filter @interview/api db:migrate
   ```

3. **Playwright browser binaries** (from `apps/web`, install the browsers you intend to run):

   ```bash
   cd apps/web
   npx playwright install chromium
   npx playwright install firefox
   npx playwright install webkit
   ```

   Playwright automatically starts `bun e2e/fake-gemini.ts` (`:4100`), `bun ../api/src/server.ts` (`:3100`), and `bunx vite --port 5174 --strictPort` (`:5174`).

### Browser commands

Run all commands from `apps/web` (or pass `--` to `bun run e2e -- ...` / `bun run --filter @interview/web e2e -- ...`):

- **Chromium (default CI browser):**

  ```bash
  npx playwright test --project=chromium
  ```

- **Firefox (local):**

  ```bash
  npx playwright test --project=firefox
  ```

- **WebKit (local):**

  ```bash
  npx playwright test --project=webkit
  ```

- **Individual test file or test name:**

  ```bash
  npx playwright test e2e/history.e2e.ts --project=chromium
  npx playwright test e2e/results-download.e2e.ts --project=firefox
  npx playwright test -g "candidate can switch themes" --project=webkit
  ```

## Browser results

The TS-8 Chromium suite was executed locally against the throwaway PostgreSQL database and dedicated Supabase test account.

- **Chromium:** 7 passed, 1 intentionally skipped, 0 failed.
- The skipped test is the unknown-URL 404 test, which is still `test.fixme` although FX-11 (PR #379) has since added the 404 page.
- **Full unit suite:** 690 passed, 21 skipped, 0 failed *(snapshot recorded for PR #392; not re-run)*.

| Browser Project | Device Profile (`apps/web/playwright.config.ts`) | CI Execution | Local Execution |
|---|---|---|---|
| `chromium` | `Desktop Chrome` | Runs in the `e2e` job on every pull request and push to `main` (`--project=chromium`); CI run 47144017709 on `fe2c460` (3 Dec): 7 passed, 1 skipped | 7 passed, 1 skipped |
| `firefox` | `Desktop Firefox` | Not run in CI (local-only project to keep CI fast) | Not run |
| `webkit` | `Desktop Safari` | Not run in CI (local-only project to keep CI fast) | Not run |

## PN-5 accessibility results (historical)

The following results are **historical PN-5 accessibility results recorded in PR #310** and are **not** newly executed TS-8 Playwright browser test results. Playwright E2E tests verify functional browser workflows rather than automated WCAG conformance, and manual browser checks are not equivalent to automated Playwright E2E coverage.

- **Scope:** 11 application screens covered.
- **Automated unit/accessibility test assertions:** 27 accessibility assertions across 13 test files using `vitest-axe` automated axe checks.
- **Manual accessibility checks:** Manual keyboard navigation checks and manual NVDA screen-reader checks.
- **Manual cross-browser checks:** Chrome, Firefox, Edge, and Safari.
- **Test suite totals recorded on PR #310:** 447 web tests passed, 391 API tests passed, and 16 API tests skipped.
- **Sign-off status:** Formal WCAG 2.1 AA release sign-off remained pending.

## Known limitations

- **Unknown URL 404 test still `test.fixme`:** FX-11 (PR #379) added `<Route path="*" element={<NotFound />} />` to `apps/web/src/App.tsx`, but `apps/web/e2e/not-found.e2e.ts` is still checked in as `test.fixme(...)`; enabling it means aligning its heading and recovery-link assertions with the `NotFound` screen.
- **Sequential worker execution:** `apps/web/playwright.config.ts` sets `workers: 1` because E2E tests share one Supabase test account (`E2E_EMAIL`) and one throwaway Postgres database (`apps/web/e2e/golden-path.e2e.ts` also resets the `fake-gemini.ts` question counter via `POST /__reset` before each run so retries and subsequent browser projects start from Question 1).
- **Account deletion uses browser-level API interception:** `apps/web/e2e/profile-delete.e2e.ts` stubs `DELETE /api/auth/account` with HTTP `204` so the shared `E2E_EMAIL` Supabase Auth user is preserved across runs.
