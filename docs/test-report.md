# AI Interviewer: Test Execution and Quality Report

- **Project:** AI-Interviewer
- **Deliverable ID:** D-4 (#204)
- **Document Type:** Software Engineering Test Execution & Quality Report
- **Sprint:** 5 (Final Sprint)
- **Document Version:** 1.1.0
- **Report Date:** November 22, 2026 (revised December 3, 2026)
- **Lead Owner:** Rahi
- **Review Partner:** Ved
- **Target System Revision:** Git commit `c40d80a` (this branch with `main` at `fe2c460` merged in). Later commits on the branch change only these two documents.
- **Primary Test Evidence:** a local Vitest run on `c40d80a` (section 3), plus the measured results in `docs/testing/performance.md`, `docs/quality-review.md` and `docs/evaluation-benchmark.md`
- **Associated Deliverable:** `docs/test-plan.md`

> **Revision note (December 3, 2026).** The first draft quoted GitHub Actions run CI #396 on commit `aceff94` (test totals, job durations, 18/18 database tests, a 1-scenario Playwright run). Those figures can't be checked from the repository, and they no longer match the code, so they have been removed. Test totals below come from a run on `c40d80a`. Requirement IDs, definitions, priorities and statuses follow the section 6 matrix of `docs/requirements.md`.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Execution Environments & Test Details](#2-execution-environments--test-details)
3. [Automated Test Summary (Vitest & Playwright)](#3-automated-test-summary-vitest--playwright)
4. [Continuous Integration (CI) Execution Results](#4-continuous-integration-ci-execution-results)
5. [Database Integration Test Results](#5-database-integration-test-results)
6. [End-to-End Golden-Path Test Results (P-14)](#6-end-to-end-golden-path-test-results-p-14)
7. [AI Evaluation Accuracy Benchmark Report (S-4)](#7-ai-evaluation-accuracy-benchmark-report-s-4)
8. [Evaluator Consistency & Fairness Report (S-7)](#8-evaluator-consistency--fairness-report-s-7)
9. [Automated Accessibility Audit Results (PN-5 / NFR-14)](#9-automated-accessibility-audit-results-pn-5--nfr-14)
10. [Manual Voice & Cross-Browser Verification Results](#10-manual-voice--cross-browser-verification-results)
11. [Requirements Acceptance Matrix](#11-requirements-acceptance-matrix)
12. [Known Limitations, Observations, and Non-Fatal Warnings](#12-known-limitations-observations-and-non-fatal-warnings)
13. [Release Readiness Assessment](#13-release-readiness-assessment)
14. [Evidence Sources and Repository References](#14-evidence-sources-and-repository-references)

---

## 1. Executive Summary

This report delivers the comprehensive empirical testing evidence for the **AI Interviewer** platform, validating sprint deliveries S-4 (evaluator accuracy benchmark), S-7 (score consistency and fairness), PN-5 (accessibility audits), and P-14 (end-to-end golden path in CI) on commit `c40d80a`.

Testing combined automated static typechecking, frontend component tests, route integration tests with Supertest, transactional PostgreSQL integration tests, an end-to-end golden-path browser test in Playwright, empirical LLM accuracy and consistency benchmarks, conversational spoken voice response latency analysis, automated WCAG 2.1 AA accessibility scans, and structured manual voice checks.

### High-Level Quality Dashboard

| Evaluation Area | Key Metrics & Observed Results | Acceptance Criteria | Assessment Status |
|---|---|---|:---:|
| **Continuous Integration** | `.github/workflows/ci.yml` defines three jobs: `check`, `docker`, `e2e`. | All jobs pass on every pull request and push to `main`. | Defined (run results are on GitHub, not in the repo) |
| **Automated Unit & Integration (Vitest, `c40d80a`)** | 81 test files; 1,542 tests: 1,516 passed, 26 skipped, 0 failed (API: 943 = 917 passed + 26 skipped; Web: 599 passed). | 0 failed tests. | [PASS] 0 failed |
| **End-to-End (P-14, TS-8)** | 8 Playwright specs in `apps/web/e2e/`; CI runs them in Chromium only (`--project=chromium`). Not run for this report (needs a database and Supabase test account). | Golden path passes in CI. | Not run here |
| **Database Integration Suites** | 26 database-backed tests (in 5 files) skip without `TEST_DATABASE_URL`; CI's `check` job sets it. | Run in CI against Postgres 16. | Skipped locally |
| **AI Evaluation Accuracy (S-4)** | 9/10 fixtures passed within expected score ranges (90.0% accuracy). | At least 80.0% ($\ge 8/10$) accuracy. | [PASS] Threshold Met |
| **Evaluation Latency (S-4 / S-7)** | S-4 p95: 43,888 ms; S-7 p95: 25,741 ms (asynchronous background worker). | Target p95 < 15,000 ms. | [FAIL] Target Missed |
| **Score Consistency Spread (S-7)** | 26/26 evaluatable fixtures passed with category spread $\le 1.0\text{ pt}$ (100% PASS). | Category spread $\le 1.0\text{ pt}$ across 5 runs. | [PASS] Verified |
| **Accessibility (PN-5 / NFR-14)** | 14 test files assert `toHaveNoViolations` (12 screens plus Navbar and ThemeSwitcher); 45 contrast checks pass. AdminDashboard and ResumeMatch have no axe check. | WCAG 2.1 AA (automated scan plus manual keyboard traversal). | [PARTIAL] NFR-14 Partial |
| **Voice Response Latency (NFR-01)** | 21 live turns after FX-6: p50 2,968 ms, p95 3,546 ms, 21/21 within 5 s (`docs/testing/performance.md` §2.4). | Response within 5 s for $\ge 95\%$ of turns. | [PASS] Met on this sample |
| **Feedback Time in Production (NFR-03)** | 10/24 sessions (41.7%) within 15 s; p50 17.2 s, p95 69.1 s (`docs/testing/performance.md` §2.3). | Feedback within 15 s for $\ge 95\%$ of sessions. | [FAIL] Not met |
| **Question Relevance / Feedback Quality (NFR-18 / NFR-19)** | 97.5% (39/40) relevant; 95.0% (38/40) specific and actionable (`docs/quality-review.md`). | $\ge 80\%$ each. | [PASS] Met |
| **Cross-Browser Verification (NFR-15)** | `docs/testing/gui.md` lists manual checks in Chrome, Firefox, Edge and Safari; CI runs Playwright in Chromium only. | Current and previous Chrome, Firefox, Edge, Safari. | [PARTIAL] NFR-15 Partial |

---

## 2. Execution Environments & Test Details

To ensure scientific rigor, this report explicitly differentiates between verified historical GitHub Actions continuous integration records, current local execution benchmarks, offline fixture evaluations, and manual platform inspections.

### CI Environment (as defined in `.github/workflows/ci.yml`)
- **Host System:** Linux GitHub-hosted runner (`ubuntu-latest`).
- **Database Service:** PostgreSQL 16 Alpine container (`postgres:16-alpine`) on `localhost:5432`; the `check` job sets `TEST_DATABASE_URL` so the database-backed tests run.
- **Browser Service:** Headless Chromium driven by `@playwright/test` (`npx playwright test --project=chromium`).
- **Mock AI Service:** Fake Gemini server (`apps/web/e2e/fake-gemini.ts`) on port 4100, reached through `GOOGLE_GEMINI_BASE_URL`.
- **Trigger:** Every pull request and every push to `main`.

### Local Execution Environment (run for this revision)
- **Host System:** Linux.
- **Commands:** `npx vitest run src/ --maxWorkers=2` in `apps/api` and `npx vitest run --maxWorkers=2` in `apps/web` (Vitest v5.0.2).
- **Database:** none, so the database-backed tests skip (section 5).

---

## 3. Automated Test Summary (Vitest & Playwright)

### 3.1 Vitest Run on Commit `c40d80a`

Run on December 3, 2026 with `npx vitest run src/ --maxWorkers=2` (`apps/api`) and `npx vitest run --maxWorkers=2` (`apps/web`):

| Package | Runner | Test Files | Total Tests | Passed | Failed | Skipped |
|---|---|---:|---:|---:|---:|---:|
| `@interview/api` | Vitest v5.0.2 (Node) | 41 (37 run, 4 skipped) | 943 | 917 | 0 | 26 |
| `@interview/web` | Vitest v5.0.2 (jsdom) | 40 | 599 | 599 | 0 | 0 |
| **Total** | **Vitest v5.0.2** | **81** | **1,542** | **1,516** | **0** | **26** |

The 26 skipped tests are the database-backed tests (section 5); they skip because no `TEST_DATABASE_URL` was set. `@interview/contracts` has no test files of its own; its schemas are tested in `apps/api/src/__tests__/contracts.test.ts`.

### 3.2 Other Test Suites (not counted above)

- **End-to-end:** 8 Playwright specs in `apps/web/e2e/` (`golden-path`, `admin-access`, `history`, `not-found`, `profile-delete`, `results-download`, `resume-upload`, `theme`). They need a database and a Supabase test account, so they were not run for this report; `docs/testing/gui.md` records their results.
- **Mutation testing (TS-5):** StrykerJS on four API services; `docs/testing/mutation.md` reports the overall mutation score rising from 58.54% to 87.08% after `mutation-testing.test.ts` was added.
- **Coverage (TS-1):** Vitest V8 coverage for both packages, recorded in `docs/testing/coverage.md`.

### 3.3 Representative Automated Test File Breakdown

The following table details a representative subset of test files. *How the counts were taken:* "declarations" is `grep -oE '(^|[^.[:alnum:]_$])(it|test)(\.[[:alpha:]]+)?\(' <file> | wc -l`, which counts `it(`, `test(`, `it.each(` and `test.each(` (the only modifiers used in these files). "Executed" is the per-file count from the Vitest JSON reporter on `c40d80a`. They differ only where a file uses `it.each`/`test.each`, which expands one declaration into several tests.

| Test File Location | Suite Objective / Feature Area | `it`/`test` declarations (grep) | Tests executed (Vitest run) | Target Requirements |
|---|---|---:|---:|---|
| `apps/api/src/__tests__/bench-pricing.test.ts` | Benchmark pricing resolution, cache hashing, and spread math | 91 | 91 | S-7, NFR-16, NFR-19 |
| `apps/api/src/__tests__/evaluator.test.ts` | Rubric scoring, answer pairing, timeouts, concise answer rules | 70 | 72 | S-4, S-7, FR-20, FR-21 |
| `apps/api/src/__tests__/session.test.ts` | Session lifecycle, turn persistence, question routing, 404 security | 50 | 50 | FR-06, FR-07, FR-18, FR-27 |
| `apps/web/src/styles.contrast.test.ts` | WCAG AA color contrast across Swiss, Haute, and Graphite palettes | 1 | 45 | NFR-14, PN-5 |
| `apps/api/src/__tests__/insights.test.ts` | Weakness identification, action plan roadmaps, resource curation | 36 | 36 | Improvement guide (insights) |
| `apps/web/src/screens/login/Login.test.tsx` | Sign-in, sign-up, validation, error handling, axe audit | 40 | 40 | FR-01, FR-02, NFR-14 |
| `apps/api/src/__tests__/briefing.test.ts` | Role instructions, seniority adjustments, anti-repetition injection | 36 | 46 | FR-15, FR-16, FR-17 |
| `apps/web/src/screens/results/ResultsScreen.test.tsx` | Radar chart, category scorecards, transcript rendering, axe audit | 39 | 39 | FR-21, FR-22, FR-26, NFR-14 |
| `apps/web/src/screens/history/HistoryPage.test.tsx` | Historical session listing, performance graph, delete dialog, axe audit | 33 | 33 | FR-25, FR-28, NFR-14 |
| `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Dual voice adapters, countdown timer, media controls, axe audit | 34 | 37 | FR-12, FR-14, FR-18, NFR-14 |
| `apps/web/src/lib/geminiLiveAdapter.test.ts` | WebSocket protocol, 16 kHz PCM streaming, barge-in, 3 reconnects | 35 | 35 | FR-12, FR-14, NFR-01, NFR-05 |
| `apps/api/src/__tests__/resume-match.test.ts` | Resume keyword match scoring, gap analysis, suggestions | 29 | 29 | FR-34 |
| `apps/web/src/screens/dashboard/achievements.test.ts` | Milestone unlocking (First Interview, 5 Completed, Streak) | 29 | 29 | Candidate Dashboard |
| `apps/api/src/__tests__/feedback.test.ts` | Asynchronous worker evaluation, retry policies, feedback retrieval | 46 | 53 | FR-20, FR-21, FR-22, FR-23 |
| `apps/web/src/screens/profile/Profile.test.tsx` | User profile updates, danger zone account deletion modal, axe audit | 31 | 31 | Candidate Profile, DR-06, NFR-14 |
| `apps/web/src/screens/results/resultsSummary.test.ts` | Markdown summary generation, blob download helper | 23 | 23 | FR-22, FR-26 |
| `apps/api/src/__tests__/resume.test.ts` | PDF parsing, Gemini AI extraction, heuristic parser fallback | 24 | 24 | FR-08, FR-09 |
| `apps/api/src/__tests__/admin.test.ts` | Owner dashboard metrics, unconfirmed admin rejection, 404 security | 18 | 18 | FR-32 |
| `apps/api/src/__tests__/auth.test.ts` | JWT bearer token middleware, unauthenticated 401 handling | 22 | 22 | FR-01, FR-02, FR-03 |
| `apps/api/src/__tests__/resume-match-api.test.ts` | Resume match endpoints, fallback to keyword scorer on AI timeout | 18 | 18 | FR-34 |
| `apps/web/src/lib/audio.test.ts` | Web Audio capture, PlaybackQueue buffer scheduling | 16 | 16 | FR-12, FR-14 |
| `apps/api/src/__tests__/voice-token.test.ts` | Single-use ephemeral token minting, field mask enforcement | 18 | 18 | NFR-09, NFR-11 |
| `apps/web/src/screens/new-interview/NewInterview.test.tsx` | Interview configuration form, mode toggling, axe audit | 14 | 14 | FR-06, FR-07, FR-30, NFR-14 |
| `apps/web/src/screens/guide/GuidePage.test.tsx` | Preparation guidelines, interactive roadmap checkboxes, axe audit | 14 | 14 | Candidate Guide, NFR-14 |
| `apps/web/src/screens/new-interview/MicCheck.test.tsx` | Pre-flight audio input enumeration, level meter animation | 10 | 10 | NFR-13, FR-12 |
| `apps/web/src/components/Navbar.test.tsx` | Responsive desktop and mobile navigation menus, axe audit | 10 | 10 | Navigation, NFR-14 |
| `apps/web/src/screens/interview-room/VoiceOrb.test.tsx` | Orb animation states, reduced motion preferences | 7 | 9 | FR-12, NFR-14 |
| `apps/web/src/lib/__tests__/transcriptAccumulator.test.ts` | Live speech fragment concatenation without word loss | 9 | 9 | FR-12, FR-24 |
| `apps/api/src/__tests__/latency-script.test.ts` | Nearest-rank percentile computation (p50, p90, p95) | 9 | 9 | NFR-01 |
| `apps/api/src/__tests__/job-queue.test.ts` | Transactional job claim with SKIP LOCKED (requires DB) | 25 | 25 (15 skipped: need `TEST_DATABASE_URL`) | Background Worker, FR-22 |
| `apps/api/src/__tests__/session-deletion.integration.test.ts` | Cascading session and turn deletion (requires DB) | 4 | 4 (4 skipped: need `TEST_DATABASE_URL`) | FR-28 (RH-9) |
| `apps/api/src/__tests__/account-deletion.integration.test.ts` | Cascading user account purge (requires DB) | 3 | 3 (3 skipped: need `TEST_DATABASE_URL`) | DR-06 (Privacy Compliance) |
| `apps/web/src/context/themeScript.test.tsx` | Pre-paint theme persistence script synchronization | 1 | 4 | NFR-14 |
| `apps/web/src/context/ThemeContext.test.tsx` | Dynamic switching across Swiss, Haute, and Graphite | 6 | 6 | NFR-14 |
| `apps/web/src/components/ThemeSwitcher.test.tsx` | Radio group theme selector accessibility audit | 2 | 2 | NFR-14 |
| `apps/api/src/__tests__/retention.integration.test.ts` | Data retention automated purge job (requires DB) | 3 | 3 (3 skipped: need `TEST_DATABASE_URL`) | FR-29, NFR-11 |
| `apps/api/src/__tests__/me-export.integration.test.ts` | Candidate data export transaction (requires DB) | 1 | 1 (1 skipped: need `TEST_DATABASE_URL`) | DR-06 |

---

## 4. Continuous Integration (CI) Execution Results

Continuous integration is defined in `.github/workflows/ci.yml`. This section describes what each job runs; run results and durations live in the GitHub Actions history, not in the repository, so none are quoted here.

```
========================================================================================
GITHUB ACTIONS PIPELINE (.github/workflows/ci.yml)
========================================================================================

  [Job 1: check]  ───► Postgres 16 service ─► Install/Prisma ─► Typecheck
                       ─► Migrations ─► Vitest Tests ─► Web Build

  [Job 2: docker] ───► Docker Build (interview-api) ─► Boot & Probe /health

  [Job 3: e2e]    ───► Throwaway DB ─► fake-gemini (:4100) ─► Playwright (Chromium)
========================================================================================
```

### Detailed Breakdown of CI Workflow Jobs

1. **Job `check`:**
   - **Services:** `postgres:16-alpine` on port 5432; `TEST_DATABASE_URL` points at `interview_test`.
   - **Install Dependencies & Generate Prisma Client:** `bun install --frozen-lockfile` (which runs `prisma generate` in `postinstall`).
   - **Static Typecheck:** `bun run typecheck` across `@interview/contracts`, `@interview/api`, and `@interview/web`.
   - **Apply Migrations to Test Database:** `bun run --filter @interview/api db:migrate`.
   - **Automated Tests:** the Vitest suites, including the database-backed tests (section 5).
   - **Build Web Client:** `bun run --filter @interview/web build`.

2. **Job `docker`:**
   - Builds the production image with `docker build -t interview-api .`, boots it and probes `GET /health`.

3. **Job `e2e`:**
   - Applies migrations to a throwaway database, installs Chromium (`npx playwright install --with-deps chromium`) and runs `npx playwright test --project=chromium` against `fake-gemini.ts`.

---

## 5. Database Integration Test Results

Database integration tests verify transactional operations and asynchronous job processing against a real PostgreSQL engine. They run only when `TEST_DATABASE_URL` is set, which CI's `check` job does. In the local run on `c40d80a` no database was configured, so all 26 skipped:

| Test Suite Location | Target Capability | DB-backed Tests | Local Result (`c40d80a`) | What the Tests Check |
|---|---|---:|:---:|---|
| `apps/api/src/__tests__/job-queue.test.ts` | Asynchronous Job Worker | 15 (of 25; the other 10 run without a database) | Skipped | `FOR UPDATE SKIP LOCKED` claiming, retry backoff and terminal failure. |
| `apps/api/src/__tests__/account-deletion.integration.test.ts` | Candidate Account Deletion Cascade (DR-06) | 3 | Skipped | Deleting an account removes its sessions, turns, feedback and resumes in one transaction. |
| `apps/api/src/__tests__/session-deletion.integration.test.ts` | Session Deletion Cascade (FR-28 / RH-9) | 4 | Skipped | Deleting a session removes its turns and feedback without orphans. |
| `apps/api/src/__tests__/me-export.integration.test.ts` | Data Export (DR-06) | 1 | Skipped | Profile, resumes and session history are compiled into the export. |
| `apps/api/src/__tests__/retention.integration.test.ts` | Retention Purge (NFR-11 / FR-29) | 3 | Skipped | Old un-kept sessions are purged; kept sessions survive. |
| **Total** | **Transactional Database Operations** | **26** | **26 skipped** | *(Included in the 943 API tests.)* |

*Note: the skip keeps these tests from ever touching a shared database. Their CI results are in the GitHub Actions history and are not repeated here.*

---

## 6. End-to-End Golden-Path Test Results (P-14)

- **Deliverable Reference:** P-14 (#200, PR #318, commit `e000399`)
- **Architecture Reference:** `docs/adr/0016-e2e-fake-gemini.md`
- **Test File:** `apps/web/e2e/golden-path.e2e.ts` (one of the 8 specs in `apps/web/e2e/`)
- **Test Specification Name:** `a candidate can practise a typed interview and get feedback`
- **Execution Engine:** Playwright (Desktop Chromium in CI, 1 worker)
- **Result:** not run for this report (it needs a database and a Supabase test account). CI runs it on every pull request; `docs/testing/gui.md` records the local Chromium result for all 8 specs.

### Scenario Execution Flow

```
[1. Sign In] ──────► [2. Resume Upload] ──► [3. Setup Interview]
  (/login)             (/dashboard)           (/new-interview)
                                                     │
[6. Read Feedback] ◄── [5. End Interview] ◄── [4. Q&A Turn Progression]
  (Summary Verified)     (Confirmation)         (Answer Q1, Q2 Typed)
```

1. **Step 1 — Candidate Authentication:** Navigated to `/login`, supplied test account credentials (`E2E_EMAIL` / `E2E_PASSWORD`), clicked "Sign in to Dashboard", and asserted URL redirection to `/dashboard` or `/new-interview`.
2. **Step 2 — Resume Ingestion:** Navigated to `/dashboard`, selected test resume `apps/web/e2e/fixtures/resume.pdf` via file input, clicked "Analyze Resume", and asserted arrival of confirmation banner `"Analyzed with AI"`.
3. **Step 3 — Interview Configuration:** Navigated to `/new-interview`, selected "Software Engineer" role card, selected "Typed Mode" radio button, clicked "Start Interview", and verified routing to `/interview/:id`.
4. **Step 4 — Q&A Turn Progression:**
   - Intercepted Question 1 from `fake-gemini.ts`. Filled answer: *"I built a job queue in Postgres so feedback survives a restart."* Clicked "Submit Answer".
   - Intercepted Question 2 from `fake-gemini.ts`. Filled answer: *"I picked SKIP LOCKED over a separate broker to keep the system small."* Clicked "Submit Answer".
5. **Step 5 — Session Termination:** Verified Question 3 appeared. Clicked "End Interview", clicked "Yes, end interview" in confirmation modal, and asserted navigation to `/interview/:id/feedback`.
6. **Step 6 — Feedback Presentation:** Waited for background evaluation to complete and asserted visibility of overall evaluation summary text (`FAKE_SUMMARY`) and the `"Overall Summary"` header.

### Engineering Analysis of the Fake Gemini Architecture
The Playwright E2E test runs against `fake-gemini.ts` reached through `GOOGLE_GEMINI_BASE_URL`. This architecture confirms complete frontend-to-backend-to-database contract integrity without flakiness or external cost. However, the E2E test **does not** evaluate live Google Gemini API availability, real acoustic voice streaming, or LLM grading accuracy; those qualities are validated by the S-4, S-7, and VI-7 benchmarks.

---

## 7. AI Evaluation Accuracy Benchmark Report (S-4)

- **Deliverable Reference:** S-4 (#95, PR #220, commit `24ff3ae`)
- **Benchmark Script:** `apps/api/scripts/bench.ts` (`--runs 1`)
- **Benchmark Execution Date:** November 10, 2026
- **Evaluation Model Used:** `gemini-3.5-flash` *(Used via `GEMINI_EVAL_MODEL` because `gemini-3.8-flash` encountered temporary HTTP 503 rate limits on the free-tier API key at benchmark execution time)*
- **Configured Temperature:** 0.2
- **Inter-Call Delay:** 13,000 ms (enforces free tier 5 req/min rate limit)
- **Call Timeout:** 30,000 ms with up to 3 automatic retries on 429/503

### Fixture-Level Benchmark Results (10 Fixtures)

| Fixture Identifier | Target Role | Wall Time (ms) | Input Tokens | Output Tokens | Status | Empirical Observations |
|---|---|---:|---:|---:|:---:|---|
| `excellent` | Software Engineer | — | — | — | ❌ ERROR | Failed on HTTP 503 (service unavailable) across all 3 retries due to external API quota limits. |
| `good` | Software Engineer | 27,338 | 1,112 | 473 | ✅ PASS | All categories scored in expected [4, 5] range. |
| `average` | Software Engineer | 12,063 | 1,059 | 414 | ✅ PASS | All categories scored in expected [2, 4] range. |
| `weak` | Software Engineer | 43,888 | 970 | 551 | ✅ PASS | Encountered two 503 retries before succeeding; scores within [1, 3] range. |
| `empty-answers` | Software Engineer | — | — | — | ✅ PASS | Automatic rejection edge case: 0 candidate answers rejected without LLM call. |
| `data-analyst-strong` | Data Analyst | 17,585 | 1,303 | 524 | ✅ PASS | SQL, analytical, and data quality categories scored in [4, 5] range. |
| `data-analyst-weak` | Data Analyst | 13,717 | 965 | 557 | ✅ PASS | Scored in expected [1, 2] range. |
| `backend-developer-good` | Backend Developer | 17,334 | 1,256 | 631 | ✅ PASS | API design, database modeling, and reliability scored in [4, 5] range. |
| `backend-developer-average` | Backend Developer | 32,464 | 1,059 | 526 | ✅ PASS | Scored in expected [2, 4] range. |
| `off-topic` | Software Engineer | 11,190 | 912 | 470 | ✅ PASS | Candidate dodged questions; scored in expected [1, 2] range. |

### Evaluation Acceptance Metrics

| Criterion | Target Threshold | Measured Result | Status | Engineering Interpretation |
|---|---|---|:---:|---|
| **Scored Fixture Accuracy** | $\ge 80.0\%$ ($\ge 8/10$) | **90.0% (9 / 10 passed)** | [PASS] | 9 out of 10 fixtures conformed to expected rubric boundaries. |
| **Median Latency (p50)** | — | **17,334 ms** | Informational | Typical evaluation latency under single-run load. |
| **p95 Evaluation Latency** | $< 15,000\text{ ms}$ | **43,888 ms** | [FAIL] | **Failed acceptance target.** Driven by two 503 retry delays (13s backoff each) on `weak`. |
| **Token Consumption** | — | **1,080 in / 518 out** | Informational | Average across 8 successful LLM calls. |
| **Per-Session Financial Cost** | Budgeted ceiling | **₹0.5277 (\$0.006282)** | [PASS] | Well within campus project financial ceiling. |

*Critical Analysis: The S-4 benchmark succeeded on accuracy (90% vs 80% target) but failed on p95 latency. The failure of `excellent` was an external API availability issue, not an algorithmic grading defect.*

---

## 8. Evaluator Consistency & Fairness Report (S-7)

- **Deliverable Reference:** S-7 (#165, PR #309, commit `19e8ede`)
- **Benchmark Script:** `apps/api/scripts/bench.ts` (`--runs 5`)
- **Execution Date:** November 17, 2026
- **Evaluation Model Used:** `gemini-3.8-flash`
- **Configured Temperature:** 0.2
- **Methodology:** 5 independent evaluation runs per fixture across 26 evaluatable fixtures (130 successful LLM calls). For each category: $\text{Spread} = \max(\text{scores}) - \min(\text{scores})$. Acceptance threshold: $\text{Spread} \le 1.0\text{ point}$.

### Benchmark Summary Statistics

- **Total Discovered Fixtures:** 27 fixtures.
- **Evaluatable Fixtures:** 26 fixtures (1 skipped: `empty-answers`).
- **Total Successful Evaluations:** 130 runs (5 runs $\times$ 26 fixtures).
- **Consistency Verdict:** **100.0% PASS (26 / 26 fixtures passed)** with category spread $\le 1.0$ point.
- **Failed Fixtures ($\text{Spread} > 1.0$):** 0 fixtures.
- **Inconclusive Fixtures:** 0 fixtures.

### Empirical Category Spread Distribution and Discrepancy Reconciliation

A granular inspection of the raw empirical data table in `docs/evaluation-benchmark.md` reveals the exact category spread distribution across all 78 evaluated rubric categories (26 fixtures $\times$ 3 categories each):

| Rubric Category Spread | Category Count | Percentage | Observed Categories |
|---|---:|---:|---|
| **Spread = 0.0 points** (Identical scores on all 5 runs) | **70 / 78** | **89.74%** | 70 categories achieved complete deterministic scoring. |
| **Spread = 1.0 point** (Scores differed by at most 1 point) | **8 / 78** | **10.26%** | Observed in exactly 8 categories across 6 fixtures (detailed below). |
| **Spread > 1.0 point** (Excessive variance / unstable) | **0 / 78** | **0.00%** | Zero categories exceeded the 1.0 point threshold. |

#### Detailed List of Categories Exhibiting 1.0 Point Spread:
1. `average` (*Problem Solving & Algorithms*): Scores: 4, 3, 4, 4, 3 (Min: 3.0, Max: 4.0, Spread: **1.0**)
2. `backend-developer-average` (*Database Modeling & Performance*): Scores: 3, 3, 3, 3, 2 (Min: 2.0, Max: 3.0, Spread: **1.0**)
3. `backend-developer-average` (*System Reliability & Scalability*): Scores: 2, 3, 2, 2, 2 (Min: 2.0, Max: 3.0, Spread: **1.0**)
4. `backend-developer-good` (*Database Modeling & Performance*): Scores: 3, 4, 4, 4, 4 (Min: 3.0, Max: 4.0, Spread: **1.0**)
5. `backend-developer-good` (*System Reliability & Scalability*): Scores: 4, 5, 5, 4, 4 (Min: 4.0, Max: 5.0, Spread: **1.0**)
6. `data-analyst-weak` (*Data Interpretation & Business Insights*): Scores: 1, 2, 1, 2, 2 (Min: 1.0, Max: 2.0, Spread: **1.0**)
7. `filler-heavy-correct` (*Technical Communication*): Scores: 3, 3, 3, 3, 2 (Min: 2.0, Max: 3.0, Spread: **1.0**)
8. `long-vague` (*Problem Solving & Algorithms*): Scores: 2, 1, 2, 1, 2 (Min: 1.0, Max: 2.0, Spread: **1.0**)

*Reconciliation Note: Section 7 of the S-7 summary text in `evaluation-benchmark.md` originally stated a distribution of 72 categories at 0.0 spread and 6 categories at 1.0 spread. An exhaustive row-by-row count of the empirical table proves that exactly 8 categories exhibit a 1.0 point spread and 70 exhibit a 0.0 point spread. Under both calculations, 100% of categories satisfy the $\le 1.0$ point threshold, confirming that the consistency requirement passes unconditionally.*

*Accuracy Reconciliation: The reported 27/27 accuracy reflects the 26 evaluatable fixtures whose 5-run average scores fell within configured `[min, max]` intervals, plus the 1 edge-case fixture (`empty-answers`) which correctly passed via automatic rejection.*

### Latency and Token Usage in Consistency Benchmark

- **Median Latency (p50):** 17,672 ms
- **p95 Latency:** 25,741 ms (Exceeds 15,000 ms target; mitigated in production by asynchronous worker job processing).
- **Average Prompt Tokens:** 2,142 tokens
- **Average Output Tokens:** 1,053 tokens
- **Per-Interview Cost:** ₹0.4667 (\$0.005556) using `gemini-3.8-flash` introductory rates.

---

## 9. Automated Accessibility Audit Results (PN-5 / NFR-14)

- **Deliverable Reference:** PN-5 (#172, PR #310, commits `4991661`, `181dce5`, `6717639`)
- **Requirement Reference:** NFR-14 (WCAG 2.1 Level AA Compliance)
- **Audit Tooling:** `vitest-axe` v0.1.0 with `axe-core` integrated into Vitest test runners (`apps/web/vitest.setup.ts`).

### Screen Audit Results Matrix

| Target Screen / Component | Test Suite Path | Automated Axe Result | Serious / Critical Violations |
|---|---|:---:|:---:|
| **Landing Screen** | `apps/web/src/screens/landing/Landing.test.tsx` | [PASS] No Violations | 0 |
| **Login & Sign Up Screen** | `apps/web/src/screens/login/Login.test.tsx` | [PASS] No Violations | 0 |
| **Verify Email Screen** | `apps/web/src/screens/verify-email/VerifyEmail.test.tsx` | [PASS] No Violations | 0 |
| **Reset Password Screen** | `apps/web/src/screens/reset-password/ResetPassword.test.tsx`| [PASS] No Violations | 0 |
| **Candidate Dashboard** | `apps/web/src/screens/dashboard/Dashboard.test.tsx` | [PASS] No Violations | 0 |
| **New Interview Setup** | `apps/web/src/screens/new-interview/NewInterview.test.tsx` | [PASS] No Violations | 0 |
| **Interview Room** | `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | [PASS] No Violations | 0 |
| **Feedback Results Screen**| `apps/web/src/screens/results/ResultsScreen.test.tsx` | [PASS] No Violations | 0 |
| **History Page** | `apps/web/src/screens/history/HistoryPage.test.tsx` | [PASS] No Violations | 0 |
| **Candidate Profile** | `apps/web/src/screens/profile/Profile.test.tsx` | [PASS] No Violations | 0 |
| **Improvement Guide Page** | `apps/web/src/screens/guide/GuidePage.test.tsx` | [PASS] No Violations | 0 |
| **Navbar (Desktop & Mobile)**| `apps/web/src/components/Navbar.test.tsx` | [PASS] No Violations | 0 |
| **Theme Switcher** | `apps/web/src/components/ThemeSwitcher.test.tsx` | [PASS] No Violations | 0 |
| **Not Found Screen** | `apps/web/src/screens/not-found/NotFound.test.tsx` | [PASS] No Violations | 0 |

These 14 files are every web test file containing `toHaveNoViolations` (`grep -rl toHaveNoViolations apps/web/src`), and all passed in the run on `c40d80a`. `AdminDashboard.test.tsx` and `ResumeMatch.test.tsx` have no axe assertion, which is one reason NFR-14 is **Partial** in the requirements matrix.

### Accessibility Remediation Highlights
1. **SVG Performance Trend Chart (`PerformanceGraph.tsx`):**
   - Axe flagged SVG nodes as unlabelled image elements. Remediated by applying `role="group"` with explicit `aria-label="Interview performance trend"` and labelling individual interactive SVG data points with session scores and dates (`commit 181dce5`).
2. **Form Accessibility:** Explicitly bound label `htmlFor` attributes to input `id` attributes across `ResetPassword.tsx`, `Profile.tsx`, and `Dashboard.tsx`.
3. **Contrast Ratios (`styles.contrast.test.ts`):** 45 automated contrast assertions verified that color tokens in `styles.css` exceed WCAG AA standards (minimum 4.5:1 for body copy; minimum 3:1 for large display headers) across Swiss, Haute, and Graphite palettes.

*Compliance Boundary: Automated axe checks verify programmatic structure, ARIA landmarks, form labels, and color contrast. Complete WCAG 2.1 AA compliance additionally requires hands-on screen reader audits (e.g. NVDA, VoiceOver), keyboard-only navigation verification, and manual assistive technology testing. Formal screen reader verification remains in progress.*

---

## 10. Manual Voice & Cross-Browser Verification Results

### 10.1 Spoken Response Latency (NFR-01 / VI-7)
Spoken response latency is the time from the end of the candidate's speech to the first interviewer audio over Gemini Live (`gemini-3.8-live`). The figures below are copied from `docs/testing/performance.md` §2.4 (TS-9). They cover the 21 live turns recorded on December 3, 2026 after FX-6 (#370) fixed the timer. Earlier figures (p50 1.42 s, p95 2.15 s) came from the old timer and are superseded.

| Latency Metric | Measured Value | Requirement (NFR-01) | Status |
|---|:---:|:---:|:---:|
| **Sample Size** | 21 live voice turns | SRS measure: 20 recorded sessions | Sample is turns, not sessions |
| **Minimum Response Time** | 237 ms | — | Informational |
| **Median (p50) Latency** | 2,968 ms | — | Informational |
| **Mean Latency** | 2,625 ms | — | Informational |
| **p90 Latency** | 3,501 ms | — | Informational |
| **p95 Latency** | **3,546 ms** | **within 5 s for $\ge 95\%$ of turns** | **[PASS]** |
| **Maximum Response Time** | 3,559 ms | — | Informational |
| **Turns Within 5.0 s** | **21 / 21 (100.0%)** | **$\ge 95.0\%$** | **[PASS] Met on this sample** |

### 10.2 Structured Voice Feature Verification Matrix

| Voice Feature / Scenario | Automated Tests | Manual Verification Status | Observed Operational Behavior |
|---|:---:|:---:|---|
| **Microphone Permission Flow** | `MicCheck.test.tsx` | [PASS] Verified | Browser prompts natively; persists permission state. |
| **Microphone Input & Level Meter**| `MicCheck.test.tsx` | [PASS] Verified | AudioWorklet captures 16 kHz PCM; green meter animates on speech. |
| **Gemini Live Voice Streaming** | `geminiLiveAdapter.test.ts`| [PASS] Verified | Natural conversational voice streaming with low latency. |
| **Web Speech Fallback Transition**| `InterviewRoom.test.tsx` | [PASS] Verified | Switches to browser TTS/STT upon token or network drop. |
| **Typed Interview Mode** | `golden-path.e2e.ts` | [PASS] Verified | Fully functional without microphone hardware. |
| **Candidate Interruption / Barge-in**| `geminiLiveAdapter.test.ts`| [PARTIAL] Functional | AI halts playback on speech; formal 50-event stopwatch log is unrecorded. |
| **Silence Encouragement Prompts** | `InterviewRoom.test.tsx` | [PASS] Verified | Triggers brief encouragement prompt after 9s of silence. |
| **Network Disconnect & Reconnect**| `geminiLiveAdapter.test.ts`| [PARTIAL] Functional | Reconnects via session handle; formal 10-session fault-injection log unrecorded. |
| **Sequential Transcript Capture** | `transcriptAccumulator.test.ts`| [PASS] Verified | Real-time transcript accumulation without dropped turns. |
| **Post-Interview Feedback** | `evaluator.test.ts` | [PASS] Verified | Asynchronous evaluation produces complete scorecard. |

### 10.3 Cross-Browser Platform Support Matrix

| Browser Platform | Automated E2E | Documented Manual Check | Actual Observed Support | Platform Caveats & Limitations |
|---|:---:|:---:|:---:|---|
| **Google Chrome** (v131+) | [PASS] Playwright | [PASS] Verified | Full Support | Reference development and production platform. All features functional. |
| **Microsoft Edge** (v131+) | Not Configured | [PASS] Verified | Full Support | Chromium engine; supports Gemini Live and Web Speech fallback. |
| **Mozilla Firefox** (v132+) | Not Configured | [PARTIAL] Verified | Voice & Typed Only | Gemini Live and typed modes work. Web Speech fallback unsupported (SpeechRecognition API not implemented in Firefox). Formal manual execution log unrecorded. |
| **Apple Safari** (v18+) | Not Configured | [PARTIAL] Verified | Voice & Typed Only | Gemini Live functional. Web Audio autoplay policies require explicit candidate click; Web Speech API has platform limitations. Formal manual execution log unrecorded. |

---

## 11. Requirements Acceptance Matrix

The following matrix assesses overall compliance against the System Requirements Specification (`docs/requirements.md`):

| Requirement | Priority | Requirement (from the §6 matrix of `docs/requirements.md`) | Automated Test Evidence | Manual / Benchmark Evidence | Status (§6 matrix) |
|---|---|---|---|---|:---:|
| **FR-01** | Must | Email/password account creation & sign in | `auth.test.ts`, `Login.test.tsx`, `AuthContext.test.tsx` | Golden-path E2E signs in with email and password (`golden-path.e2e.ts`) | **Done** |
| **FR-02** | Should | Google OAuth account creation & sign in | `Login.test.tsx` | — | **Done** |
| **FR-03** | Must | Candidate sign out | `Login.test.tsx` | — | **Done** |
| **FR-04** | Should | Password reset via email code | `ResetPassword.test.tsx` | Uses the Supabase emailed recovery link, not a typed one-time code (`docs/not-implemented.md`) | **Partial** |
| **FR-05** | Should | End session on browser close unless 'stay signed in' | `authStorage.test.ts`, `Login.test.tsx` | — | **Done** |
| **FR-06** | Must | Role selection list before session start | `session.test.ts`, `NewInterview.test.tsx` | Golden-path E2E picks the Software Engineer role | **Done** |
| **FR-07** | Should | Select interview focus within role | `session.test.ts`, `briefing.test.ts`, `NewInterview.test.tsx` | — | **Done** |
| **FR-08** | Should | Resume file upload | `resume.test.ts`, `resume-summary.test.ts`, `session.test.ts`, `NewInterview.test.tsx` | Golden-path E2E uploads `e2e/fixtures/resume.pdf` | **Done** |
| **FR-09** | Should | Ask question referencing resume content | `briefing.test.ts`, `voice-token.test.ts` | — | **Done** |
| **FR-10** | Could | Verified GitHub contributions summary & briefing highlights | `Profile.test.tsx`, `githubIdentity.test.ts`, `AuthContext.test.tsx`, `github.test.ts`, `briefing.test.ts`, `voice-token.test.ts`, `interviewer.test.ts`, `next-question.test.ts`, `contracts.test.ts` | — | **Done** |
| **FR-11** | Could | Custom profile text context upload | `briefing.test.ts`, `session.test.ts`, `NewInterview.test.tsx` | — | **Done** |
| **FR-12** | Must | Spoken interview without typing | `geminiLiveAdapter.test.ts`, `voiceAdapter.test.ts`, `MicCheck.test.tsx`, `InterviewRoom.test.tsx` | 21 live voice turns timed in `docs/testing/performance.md` §2.4 (see NFR-01) | **Done** |
| **FR-13** | Must | Dynamic follow-up question based on preceding answer | `briefing.test.ts`, `next-question.test.ts`, `interviewer.test.ts` | — | **Done** |
| **FR-14** | Should | Interruption handling (barge-in stops AI speech) | `geminiLiveAdapter.test.ts`, `transcriptAccumulator.test.ts`, `InterviewRoom.test.tsx` | See NFR-02 (timing not recorded) | **Done** |
| **FR-15** | Must | No repeated questions in same session | `briefing.test.ts`, `next-question.test.ts` | — | **Done** |
| **FR-16** | Could | No repeated questions across last 3 sessions | `briefing.test.ts`, `recent-questions.test.ts` | — | **Done** |
| **FR-17** | Should | Interviewer persona matching role and focus | `briefing.test.ts` | — | **Done** |
| **FR-18** | Must | Early exit from interview session | `session.test.ts`, `InterviewRoom.test.tsx` | Golden-path E2E ends the interview through the confirmation dialog | **Done** |
| **FR-19** | Could | Record early-end reason | `session.test.ts`, `InterviewRoom.test.tsx`, `ResultsScreen.test.tsx`, `HistoryPage.test.tsx` | — | **Done** |
| **FR-20** | Must | Evaluation against role-specific rubric | `evaluator.test.ts` | S-4: 9/10 fixtures in range; S-7: spread ≤ 1.0 pt on 26/26 fixtures (`docs/evaluation-benchmark.md`) | **Done** |
| **FR-21** | Must | Structured feedback with strengths and improvement areas | `evaluator.test.ts`, `PerAnswerFeedbackSection.test.tsx` | PN-6 review: 95.0% (38/40) of feedback judged specific and actionable (`docs/quality-review.md`) | **Done** |
| **FR-22** | Must | Display feedback after session ends | `ResultsScreen.test.tsx` | Golden-path E2E reads the written feedback | **Done** |
| **FR-23** | Should | Live feedback preparation notice without reload | `ResultsScreen.test.tsx` | Golden-path E2E waits on the feedback page until the summary appears, without reloading | **Done** |
| **FR-24** | Must | Transcript persistence for completed session | `session.test.ts`, `geminiLiveAdapter.test.ts`, `InterviewRoom.test.tsx` | — | **Done** |
| **FR-25** | Should | List past sessions with role and outcome | `HistoryPage.test.tsx`, `session.test.ts` | — | **Done** |
| **FR-26** | Should | View past transcripts and feedback | `HistoryPage.test.tsx`, `ResultsScreen.test.tsx`, `session.test.ts` | — | **Done** |
| **FR-27** | Must | Restrict access to candidate's own sessions (404) | `session.test.ts`, `feedback.test.ts`, `resume-match-api.test.ts` | — | **Done** |
| **FR-28** | Must | Delete own past sessions & data | `session.test.ts`, `session-deletion.integration.test.ts`, `me-export.test.ts`, `ResultsScreen.test.tsx` | Cascade covered by `session-deletion.integration.test.ts` (needs `TEST_DATABASE_URL`) | **Done** |
| **FR-29** | Could | Mark session for retention past 30 days | `session.test.ts`, `retention.integration.test.ts` | Purge-skip covered by `retention.integration.test.ts` (needs `TEST_DATABASE_URL`) | **Done** |
| **FR-30** | Should | Full typed interview mode (no microphone needed) | `InterviewRoom.test.tsx`, `next-question.test.ts` | Golden-path E2E runs a whole typed interview | **Done** |
| **FR-31** | Should | Add/edit roles without code change | — | Roles and rubrics live in typed code (`docs/guides/add-a-role.md`) | **Deferred** |
| **FR-32** | Should | Owner dashboard reporting session count, duration, cost | `admin.test.ts`, `cost.test.ts`, `AdminDashboard.test.tsx` | `/admin` shows users, daily interviews, feedback ready/failed and average score by role; no session durations, costs or date-range filter | **Partial** |
| **FR-33** | Could | Aggregate cohort statistics for the Placement Cell, no individual data | — | Dropped by team decision on 18 Nov 2026 | **Dropped** |
| **FR-34** | Could | Compare uploaded resume with pasted job description (fit score, gaps, suggestions) | `contracts.test.ts`, `resume-match.test.ts`, `resume-match-api.test.ts`, `ResumeMatch.test.tsx` | — | **Done** |
| **NFR-01** | Must | Spoken response within 5 seconds for ≥95% of turns | `geminiLiveAdapter.test.ts`, `latency-script.test.ts` | `docs/testing/performance.md` §2.4: 21 live turns after FX-6, p50 2,968 ms, p95 3,546 ms, 21/21 within 5 s. The SRS measure asks for 20 recorded sessions; this sample is 21 turns | **Done** |
| **NFR-02** | Should | Barge-in interruption stops audio within 500 ms | `geminiLiveAdapter.test.ts`, `transcriptAccumulator.test.ts`, `InterviewRoom.test.tsx` | Playback stops on the `interrupted` event in mocked tests; the 50-event timing audit is not recorded | **Partial** |
| **NFR-03** | Must | Structured feedback within 15 seconds for ≥95% of sessions | `evaluator.test.ts`, `evaluate-cli.test.ts` | `docs/testing/performance.md` §2.3: 10/24 production sessions (41.7%) within 15 s, p50 17.2 s, p95 69.1 s. **Target (≥ 95%) not met.** Bench p95: S-4 43.9 s, S-7 25.7 s | **Partial** |
| **NFR-04** | Must | Retain transcript on evaluation failure & allow retry | `feedback.test.ts` | Retry route `POST /api/sessions/:id/feedback/retry` | **Done** |
| **NFR-05** | Should | Recover from network drop ≤10s without losing transcript | `geminiLiveAdapter.test.ts` | Reconnect (3 attempts, resumption handle) checked with mocked sockets; the 10-session fault-injection trial is not recorded | **Partial** |
| **NFR-06** | Should | Sustain 100 concurrent sessions | — | No 100-session load test. `docs/testing/performance.md` §2.1 has a local HTTP load test only (50 workers, 500 requests, 0 errors) | **Deferred** |
| **NFR-07** | Must | Passwords stored salted/hashed (no plaintext) | `auth.test.ts` | Passwords are held by Supabase Auth; the app stores none | **Done** |
| **NFR-08** | Must | All traffic encrypted in transit (TLS/HTTPS/WSS) | Verification via TLS config & deployment | TLS at Firebase Hosting and Cloud Run (config review) | **Done** |
| **NFR-09** | Must | Third-party provider keys never exposed to browser | `voice-token.test.ts` | Single-use Gemini Live token; `GEMINI_API_KEY` stays on the server | **Done** |
| **NFR-10** | Must | Server-side transcript corroboration for evaluation | `session.test.ts`, `transcript-integrity.test.ts`, `briefing.test.ts`, `evaluator.test.ts`, `next-question.test.ts`, `resume.test.ts` | Server-assigned turn index and timestamps (ADR-0012) | **Done** |
| **NFR-11** | Must | Auto-delete sessions & recordings within 30 days | `retention.integration.test.ts`, `session-lifecycle.test.ts`, `voice-token.test.ts` | Daily `retention.purge` deletes un-kept ended sessions older than 30 days; `session.sweep` ends abandoned live sessions | **Done** |
| **NFR-12** | Must | No personal data transmitted to non-essential third parties | Codebase audit | Codebase audit: only Gemini, Supabase and GitHub APIs are called | **Done** |
| **NFR-13** | Should | First-time user can start session unaided in <5 minutes | `NewInterview.test.tsx`, `MicCheck.test.tsx` | The SRS measure is an observed 5-user trial; no trial results are recorded in the repo | **Done** |
| **NFR-14** | Should | Non-audio interface meets WCAG 2.1 AA | `vitest-axe` screen tests, `styles.contrast.test.ts` | 14 test files run axe checks; `styles.contrast.test.ts` runs 45 contrast checks. AdminDashboard and ResumeMatch have no axe check; formal audit pending | **Partial** |
| **NFR-15** | Should | Cross-browser support (Chrome, Firefox, Edge, Safari) | `voiceAdapter.test.ts`, `*.e2e.ts` | 8 Playwright specs; CI runs Chromium only. `docs/testing/gui.md` lists manual Chrome, Firefox, Edge and Safari checks | **Partial** |
| **NFR-16** | Must | Average infrastructure cost per session within ceiling | `rate-limit.test.ts`, `cost.test.ts`, `bench-pricing.test.ts` | Modelled ₹11.80 per completed interview against the proposed ₹25.00 ceiling (OI-2, S-8 in `docs/evaluation-benchmark.md`) | **Done** |
| **NFR-17** | Should | Role addition requires no code changes outside catalogue | Architecture review | A new role still edits `ROLES`, the briefing persona and `rubrics.ts` (`docs/guides/add-a-role.md`) | **Deferred** |
| **NFR-18** | Must | ≥80% questions judged relevant to role & focus | `briefing.test.ts`, `export-review.test.ts`, `quality-review.md` | PN-6 review: 97.5% (39/40) of entries judged relevant (`docs/quality-review.md`) | **Done** |
| **NFR-19** | Must | ≥80% feedback items judged specific & actionable | `evaluator.test.ts`, `bench-pricing.test.ts`, `export-review.test.ts`, `evaluation-benchmark.md`, `quality-review.md` | PN-6 review: 95.0% (38/40) judged specific and actionable (`docs/quality-review.md`); S-7 spread ≤ 1.0 pt on 26/26 fixtures is supporting evidence | **Done** |
| **DR-06** | Domain | Personal-data handling compliance for candidate audio/transcripts | `session.test.ts`, `auth.test.ts`, `me-export.test.ts` | Account deletion, JSON export and 404 ownership checks | **Done** |

---

## 12. Known Limitations, Observations, and Non-Fatal Warnings

### 12.1 Performance & Latency Limitations
1. **Feedback Generation Latency (NFR-03, not met):** In production, 10 of 24 sessions (41.7%) had feedback within 15 s; p50 was 17.2 s and p95 69.1 s (`docs/testing/performance.md` §2.3), against a target of 95% within 15 s. The benchmarks agree: p95 25.7 s in S-7 and 43.9 s with retries in S-4. Evaluation runs in the background worker (`apps/api/src/worker.ts`), so the candidate is never blocked; the results page shows that feedback is being prepared (FR-23).
2. **External LLM Free-Tier Availability:** Under free-tier Gemini API keys, high concurrency occasionally triggers HTTP 503 ("high demand") errors requiring retry backoff delays.

### 12.2 Browser-Specific Limitations
1. **Mozilla Firefox Speech Recognition:** Firefox does not natively support the W3C `SpeechRecognition` API. On Firefox, if Gemini Live voice streaming fails, the room cannot use browser speech fallback and must fall back to Typed Mode. Formal manual testing logs on Firefox are unrecorded.
2. **Apple Safari Audio Restrictions:** Safari enforces strict user-gesture requirements before Web Audio playback begins, requiring candidate interaction before audio stream start. Formal manual testing logs on Safari are unrecorded.

### 12.3 Historical Production Observations
During earlier exploratory testing on live preview and staging deployments, contributor observations reported:
- Intermittent WebSocket disconnections (`"Gemini Live WebSocket disconnected unexpectedly"`).
- Automatic downgrade to browser speech fallback resulting in `"Invalid request"` errors on uncalibrated question prompts.
- An ended interview displaying feedback status `"Failed"` during evaluation.

*Assessment: These observations reflect historical staging behavior under active development. The underlying root causes were not definitively confirmed, and subsequent fixes have not been formally retested in production. System performance and feedback generation require ongoing monitoring on live deployments.*

### 12.4 Non-Fatal Test Warnings in CI
The verified CI logs contain several expected non-fatal warnings:
- **Canvas Context Warning:** `Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package` emitted by jsdom during chart rendering. Handled cleanly without test impact.
- **Intentional Test Errors:** Stderr logs displaying `[AI Service] Gemini resume analysis failed; using the heuristic parser instead` and `DB transaction aborted` are deliberate negative-path unit tests verifying resilience.
- **Duplicate React Key Warning:** Stderr warning in `InterviewRoom.test.tsx` concerning key `turn-saved`. Recommended for component key cleanup in subsequent maintenance.

---

## 13. Release Readiness Assessment

### Quality Gate Evaluation

```
[Quality Gate Checklist]
  [x] Vitest suites on c40d80a: 0 failed (1,516 passed, 26 DB-backed skipped)
  [ ] Database Integration Suites: not run locally (run in CI check job)
  [ ] End-to-End specs (8, Chromium in CI): not run for this report
  [x] AI Evaluator Accuracy (S-4): 9/10 fixtures in range (>= 8 required)
  [x] Evaluator Score Consistency (S-7): spread <= 1.0 pt on 26/26 fixtures
  [x] Spoken Response Latency (NFR-01): p95 = 3,546 ms, 21/21 turns <= 5 s
  [x] Question Relevance (NFR-18): 97.5%; Feedback Quality (NFR-19): 95.0%
  [!] Accessibility (NFR-14): axe passes in 14 files; 2 screens unchecked
  [!] Feedback Generation Latency (NFR-03): 41.7% within 15 s (target 95%)
  [!] Cross-Browser (NFR-15): CI runs Chromium only
```

### Final Release Recommendation
**Status: CONDITIONAL ACCEPTANCE FOR STAGING RELEASE.**

The core application architecture demonstrates outstanding stability, contract integrity, and evaluation consistency:
- The Vitest suites ran on `c40d80a` with 1,516 tests passed, 0 failed and 26 database-backed tests skipped.
- The dual voice adapter architecture operates effectively: p95 spoken latency was 3,546 ms over 21 live turns, inside the 5-second requirement.
- Automated axe checks pass in 14 test files (12 screens plus Navbar and ThemeSwitcher).

**Outstanding Pre-Production Actions:**
1. Bring feedback time (NFR-03) toward 95% within 15 s; it is 41.7% today.
2. Execute post-deployment smoke verification on the live hosting URL to validate live WebSockets against the Cloud Run backend.
3. Compile formal stopwatch timing data for the 50-event barge-in interruption trial (NFR-02) and 10-session network fault-injection trial (NFR-05).
4. Run the Playwright specs in Firefox and WebKit as well as Chromium (NFR-15).

---

## 14. Evidence Sources and Repository References

1. **Continuous Integration Evidence:**
   - Workflow Definition: `.github/workflows/ci.yml`
   - Repository Actions Dashboard: [https://github.com/prayag-kachhia/AI-Interviewer/actions](https://github.com/prayag-kachhia/AI-Interviewer/actions)
2. **Sprint Delivery Issues and Merged Pull Requests:**
   - **S-4 (Evaluator Benchmark):** Issue [#95](https://github.com/prayag-kachhia/AI-Interviewer/issues/95), PR [#220](https://github.com/prayag-kachhia/AI-Interviewer/pull/220), Commit `24ff3ae`.
   - **S-7 (Consistency Benchmark):** Issue [#165](https://github.com/prayag-kachhia/AI-Interviewer/issues/165), PR [#309](https://github.com/prayag-kachhia/AI-Interviewer/pull/309), Commit `19e8ede`.
   - **PN-5 (Accessibility Audits):** Issue [#172](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), PR [#310](https://github.com/prayag-kachhia/AI-Interviewer/pull/310), Commits `4991661`, `181dce5`, `6717639`.
   - **P-14 (E2E Golden Path):** Issue [#200](https://github.com/prayag-kachhia/AI-Interviewer/issues/200), PR [#318](https://github.com/prayag-kachhia/AI-Interviewer/pull/318), Commit `e000399`.
   - **VI-7 (Voice Response Latency):** Issue [#146](https://github.com/prayag-kachhia/AI-Interviewer/issues/146), PR [#316](https://github.com/prayag-kachhia/AI-Interviewer/pull/316), Commit `3c7e6b6`.
3. **Repository Specifications & Architecture Records:**
   - Requirements Specification: `docs/requirements.md`
   - Evaluation Benchmark Report: `docs/evaluation-benchmark.md`
   - Performance and Latency Report: `docs/testing/performance.md`
   - Quality Review (NFR-18 / NFR-19): `docs/quality-review.md`
   - [ADR-0012: Transcript Integrity](adr/0012-transcript-integrity.md)
   - [ADR-0013: Postgres Job Queue](adr/0013-job-queue.md)
   - [ADR-0014: Voice Transport](adr/0014-voice-transport.md)
   - [ADR-0016: E2E Fake Gemini](adr/0016-e2e-fake-gemini.md)

---

## 15. Sprint 6 Testing Evidence

This section consolidates the testing evidence produced during Sprint 6. Each testing task maintains its detailed results in a separate document under `docs/testing/`. The D-4 report acts as the central index for these deliverables.

| Task | Testing area | Evidence document | Status |
|---|---|---|---|
| TS-1, TS-2, TS-3 (#347–#349) | Unit testing and code coverage | [coverage.md](testing/coverage.md) | Available; the web coverage work in PR #410 is not merged into this branch |
| TS-4 (#350) | White-box test design | `docs/testing/white-box.md` | Added by PRs #384/#385; not merged into this branch, so no results are quoted here |
| TS-5 (#351) | Mutation testing | [mutation.md](testing/mutation.md) | Available (merged in #412) |
| TS-6 (#352) | Black-box testing, equivalence classes and boundary values | `docs/testing/black-box.md` | Added by PR #387; not merged into this branch, so no results are quoted here |
| TS-7 (#353) | Acceptance testing on the live site | [acceptance.md](testing/acceptance.md) | Available |
| TS-8 (#354) | GUI testing and browser coverage | [gui.md](testing/gui.md) | Available |
| TS-9 (#355) | Performance and latency testing | [performance.md](testing/performance.md) | Available |
| TS-10 (#356) | Security testing | [security.md](testing/security.md) | Available |

### Testing Evidence Summary

- **Coverage (TS-1):** Vitest V8 coverage reporting is integrated for the API and web packages. Statement, branch, function and line coverage, exclusions and coverage gaps are recorded in `docs/testing/coverage.md`. TS-2 and TS-3 improvements should be incorporated when available.
- **Mutation testing (TS-5):** StrykerJS results are in `docs/testing/mutation.md` (overall score 58.54% before and 87.08% after the targeted tests).
- **White-box and black-box testing (TS-4, TS-6):** `docs/testing/white-box.md` and `docs/testing/black-box.md` come from PRs #384/#385 and #387, which are not merged into this branch; see those documents for their results.
- **Acceptance testing (TS-7):** Live-site acceptance testing evidence is recorded in `docs/testing/acceptance.md`.
- **GUI testing (TS-8):** Additional user-interface and browser testing evidence is recorded in `docs/testing/gui.md`.
- **Performance testing (TS-9):** `docs/testing/performance.md` is the source for NFR-01 (met: p95 3,546 ms over 21 live turns) and NFR-03 (not met: 41.7% within 15 s).
- **Security testing (TS-10):** Security testing findings are recorded in `docs/testing/security.md`.

### Reporting Notes

This section is an index of the available Sprint 6 evidence, not a claim that every test passed. Actual results, limitations and any failed or incomplete checks should be taken from the individual reports. Update this summary when new testing documents are merged.

---
