# Requirements Not Implemented or Partly Implemented (`DC-5`)

> **Document ID:** DC-5 (Issue [#361](https://github.com/prayag-kachhia/AI-Interviewer/issues/361))  
> **Companion Matrix:** [`docs/requirements.md`](requirements.md)  
> **Codebase Snapshot:** `main` (`e8c7604`)

This document states plainly every requirement out of the 59 specifications (`FR-01`–`FR-34`, `NFR-01`–`NFR-19`, `DR-01`–`DR-06`) that is **Dropped**, **Deferred**, or **Partial** on `main`, together with the reason it is incomplete and what it would take to finish it. Related open code/bug items from Sprint 5 and Sprint 6 are summarized in [Section 4](#4-additional-open-product--quality-gaps-on-main).

---

## Summary Counts (of 59 Total Requirements)

| Status | Count | IDs |
|---|---:|---|
| **Done** | 42 | `FR-01`–`03`, `FR-05`–`09`, `FR-11`–`30`; `NFR-01`, `04`, `07`–`10`, `12`–`13`; `DR-01`–`06` |
| **Partial** | 13 | `FR-04`, `FR-10`, `FR-32`, `FR-34`; `NFR-02`, `03`, `05`, `11`, `14`, `15`, `16`, `18`, `19` |
| **Deferred** | 3 | `FR-31`, `NFR-06`, `NFR-17` |
| **Dropped** | 1 | `FR-33` |

---

## 1. Dropped Requirements

### `FR-33` — Placement Cell Aggregate Cohort Statistics (`Could`, `#274` / `RJ-13`)
- **Status:** **Dropped**
- **What is on `main`:** Nothing; no cohort dashboard routes, queries, or UI components exist.
- **Reason:** Officially dropped by team decision on **18 Nov 2026** (`RJ-13` / `#274` closed as *not planned*; `OI-6` closed) to concentrate engineering capacity on candidate-facing reliability, evaluation fairness, and owner cost monitoring.
- **What it would take:**
  1. Define a Placement Cell role/claim or `COHORT_VIEWER_EMAILS` authorization gate in `apps/api/src/middleware/`.
  2. Add aggregate Postgres queries (`GROUP BY role, week` with `HAVING COUNT(DISTINCT user_id) >= 5` so cohorts smaller than 5 candidates are suppressed).
  3. Build an aggregate cohort view (`AdminDashboard`-style charts with zero candidate identifiers) and anonymity boundary tests.

---

## 2. Deferred Requirements

### `FR-31` & `NFR-17` — Dynamic No-Code Role & Briefing Administration (`Should`, `#172`)
- **Status:** **Deferred**
- **What is on `main`:** Roles (`software-engineer`, `data-analyst`, `backend-developer`), focus lists, personas, and rubrics are defined as typed constants in `packages/contracts/src/index.ts`, `apps/api/src/services/briefing.service.ts`, and `apps/api/src/services/rubrics.ts` (documented in `docs/guides/add-a-role.md`).
- **Reason:** Intentionally deferred beyond MVP so frontend role pickers, API validation (`CreateSessionInput`), interviewer personas, and rubric schemas share compile-time TypeScript + Zod guarantees with zero runtime schema mismatch.
- **What it would take:**
  1. Add a `RoleCatalog` table in `prisma/schema.prisma` storing `{ id, label, description, focuses, personaPrompt, rubricCategories }` and update `Session` validation to query Postgres instead of static `ROLES`.
  2. Add admin CRUD endpoints under `/api/admin/roles` gated by `adminOnly`.
  3. Add a dynamic role/rubric editor tab to `AdminDashboard.tsx` and fetch `GET /api/sessions/roles` dynamically everywhere.

### `NFR-06` — 100 Concurrent Session Load Test (`Should`, `#178` / `OI-4`)
- **Status:** **Deferred**
- **What is on `main`:** Cloud Run runs with `--min 0 --max 2` instances ([ADR-0015](adr/0015-scale-to-zero.md)); voice streams go browser ↔ Gemini Live directly so the Express server only handles setup tokens and turn persistence.
- **Reason:** Deferred because running a 100-concurrent-session synthetic load test hits student project Gemini API rate quotas, Cloud Run scaling limits, and monthly billing guardrails (`₹500`/mo budget alert).
- **What it would take:**
  1. Temporarily raise `--max` Cloud Run instances, Postgres connection pool size, and Gemini API RPM/concurrency quota.
  2. Write a k6 or Playwright distributed load script exercising `POST /sessions`, `/voice-token`, and `/turns` at 100 concurrent VUs against staging while verifying turn latency stays `≤ 5 s` (`NFR-01`).

---

## 3. Partially Implemented Requirements

### Functional Requirements

#### `FR-04` — Password Reset via Email Code (`Should`, `#197`, `#259`)
- **What is on `main`:** Candidate clicks **Forgot password?** on `/login` (`useAuthForm.ts`), receives an emailed recovery link from Supabase Auth, and sets a new password on `/reset-password` (`ResetPassword.tsx`, `ResetPassword.test.tsx`). Sign-up confirmation separately uses a 6-digit email OTP (`#260`).
- **What is missing & reason:** The requirement specifies confirming a typed *one-time code*, whereas password reset uses Supabase's standard emailed recovery link. Kept as link-based reset to avoid duplicating OTP verification flows for recovery.
- **What it would take:** Configure Supabase Auth recovery email template to deliver `{{ .Token }}` instead of a recovery link, and add a 6-digit code step on `/reset-password` calling `supabase.auth.verifyOtp({ email, token, type: 'recovery' })` (or update the SRS text to explicitly allow a one-time recovery link).

#### `FR-10` — GitHub Username Context Retrieval & Interview Use (`Could`, `#194`, `#195`, `#196`)
- **What is on `main`:** Verified GitHub OAuth linking on `/profile` (`VM-11` / `#194` / PR `#322`) and background `github.analyze` job execution (`VM-12` / `#195` / PR `#324`), storing public repository metadata and recent PR contributions in `GithubProfile` (also exported in `/api/me/export`).
- **What is missing & reason:** Two pieces are incomplete: (1) `briefing.service.ts` does not yet read `GithubProfile` to inject public repos/contributions as interview question context because `VM-13` (`#196`) is still open; (2) candidates cannot enter an arbitrary GitHub username string—linking uses verified GitHub OAuth to prevent spoofing other users' portfolios.
- **What it would take:** Finish `#196` (`VM-13`): score/summarize meaningful repositories and merged PRs from `GithubProfile` inside `briefingFor(session)` (wrapped in data-only markers) and add tests in `briefing.test.ts`.

#### `FR-32` — Owner Dashboard Reporting Session Count, Duration & Cost (`Should`, `#201`, `#166`)
- **What is on `main`:** `/admin` (`AdminDashboard.tsx`, `GET /api/admin/stats`, `admin.service.ts`) reports total users, interviews over the past 14 days, ready/failed feedback counts, and average score per role. Separately, `Feedback.usage` stores evaluation/next-question token metadata (`#166` / `S-8`) and `apps/api/scripts/cost.ts` (`cost.test.ts`) computes per-interview INR cost via CLI.
- **What is missing & reason:** `AdminStats` / `AdminDashboard.tsx` does not compute or render **session durations**, **infrastructure costs**, or **custom period selectors**. Cost tracking (`#166`) landed in backend CLI/DB after `/admin` (`#201`) shipped its initial KPI contract.
- **What it would take:**
  1. Add optional `from` / `to` query parameters to `GET /api/admin/stats` and extend `AdminStats` in `packages/contracts` with average/total duration (from `endedAt - startedAt`) and total/average Gemini cost computed from `Feedback.usage`.
  2. Update `admin.service.ts`, `AdminDashboard.tsx`, and `admin.test.ts` / `AdminDashboard.test.tsx`.

#### `FR-34` — Resume vs Job Description Match & Web Screen (`Could`, `#292`, `#293`, `#294`)
- **What is on `main`:** Shared contracts (`CreateResumeMatchInput`, `ResumeMatch`, weighted score formula), `resume_matches` table migration (`RJ-14` / `#292` / PR `#317`), Gemini + keyword-fallback match grading service (`resume-match.service.ts`, `resume-match.keywords.ts`), and `POST`/`GET`/`DELETE /api/resume/:id/matches` routes (`RJ-15` / `#293` / PR `#320`).
- **What is missing & reason:** Candidates cannot use this feature in the browser on `main` yet because the frontend screen (`RJ-16` / `#294`, open PR `#326`) is still awaiting review/merge.
- **What it would take:** Merge PR `#326` (`RJ-16` web screen, API helpers in `apps/web/src/lib/api.ts`, route wiring in `App.tsx`, and Vitest UI/axe tests).

---

### Non-Functional Requirements

#### `NFR-02` — Barge-In Interruption Stops Audio Within 500 ms (`Should`, `#105`, `#110`, `#141`, `#355`)
- **What is on `main`:** `GeminiLiveVoiceAdapter` calls `playbackQueue.clear()` immediately upon receiving Gemini Live `interrupted` frames and flushes candidate speech sequentially (`ADR-0014`).
- **What is missing & reason:** Automated mocked-WebSocket tests confirm immediate playback stop in software, but the formal **50-event hardware audio measurement** specified in §3.1 is not recorded yet (`D-4` `#204` / `TS-9` `#355` open).
- **What it would take:** Instrument barge-in timestamps (microphone onset -> `AudioBufferSourceNode.stop()`) across 50 spoken interruptions in Chrome/Edge and record p50/p95 in the test report (`TS-9`).

#### `NFR-03` — Structured Feedback Within 15 Seconds (`Must`, `#86`, `#122`)
- **What is on `main`:** Background worker (`worker.ts`) runs `evaluateTranscript` asynchronously after session end, polling `/feedback` without blocking.
- **What is missing & reason:** Full-length 15-minute interviews with per-answer feedback (`PN-9`) regularly exceed 15 seconds for `gemini-3.8-flash` to score; raising `EVALUATION_TIMEOUT_MS` from 12 s to `60_000 ms` prioritized evaluation completeness and reliability over the 15-second latency target (documented in `docs/codebase-guide.md` §14). Short sessions still finish under 15 s.
- **What it would take:** Split overall rubric scoring and per-answer breakdown into parallel/staged LLM calls or stream partial feedback first, or use a faster non-thinking grading configuration while benchmarking spread (`S-7`).

#### `NFR-05` — Recover from ≤10 s Network Interruption Without Losing Transcript (`Should`, `#91`, `#120`, `#142`, `#216`)
- **What is on `main`:** `GeminiLiveVoiceAdapter` implements session-resumption handle tracking, up to 3 automatic reconnect attempts on `GoAway`/close, and offline token retry (`geminiLiveAdapter.test.ts`), while committed turns persist incrementally via `postTurn`.
- **What is missing & reason:** Verified with simulated/mocked timers in Vitest; the 10-session live network fault-injection trial (`D-4` `#204`) is not yet completed.
- **What it would take:** Run 10 live network-throttling / disconnect fault-injection trials against the deployed site and record recovery stats in `docs/test-report.md`.

#### `NFR-11` — Auto-Delete Sessions & Recordings Within 30 Days (`Must`, `#190`, `#329`)
- **What is on `main`:** Daily `retention.purge` job (`retention.service.ts`) deletes `ENDED` sessions older than 30 days where `keep = false`.
- **What is missing & reason:** Sessions where a candidate closes the browser tab without clicking **End Interview** remain `status = 'LIVE'` indefinitely and are neither finalized nor swept by `retention.purge` (`FX-1`, `#329` open in Sprint 6).
- **What it would take:** Implement `#329` (`FX-1`): mark stale `LIVE` sessions abandoned/ended after an inactivity window on the server (or include stale abandoned sessions in `retention.service.ts`), plus tests.

#### `NFR-14` — WCAG 2.1 AA Compliance on Non-Audio UI (`Should`, `#172`, `#307`, `#374`)
- **What is on `main`:** 13 screen/component test files run `vitest-axe`, `styles.contrast.test.ts` checks all 3 theme palettes, manual NVDA/keyboard checks were run, and `EndConfirmationDialog` button overflow was fixed (`#307`).
- **What is missing & reason:** Two minor visual defects remain in Sprint 6 (`#374` / `FX-19`: Results radar chart labels clip and History status badges wrap poorly) and final signed release audit waits until UI fixes freeze.
- **What it would take:** Merge `#374` (`FX-19`) and `#326` (`RJ-16`), re-run `vitest-axe` across all final screens, and log final audit sign-off in `D-4`.

#### `NFR-15` — Cross-Browser Compatibility (`Should`, `#172`, `#184`, `#354`)
- **What is on `main`:** Manual checks passed across Chrome, Firefox, Edge, and Safari; typed mode (`FR-30`) and Web Speech fallback cover browsers without Gemini Live AudioWorklet/WebSocket support.
- **What is missing & reason:** Automated Playwright E2E CI (`golden-path.e2e.ts`) currently executes only on Chromium; multi-browser E2E testing (`TS-8`, `#354`) is open in Sprint 6.
- **What it would take:** Enable Firefox and WebKit browser projects in `apps/web/playwright.config.ts` and record cross-browser test runs in `D-4` / `TS-8`.

#### `NFR-16` — Average Infrastructure Cost Per Session Within Ceiling (`Must`, `#166`, `#167`, `OI-2`)
- **What is on `main`:** Cloud Run scales to zero (`--min 0 --max 2`, [ADR-0015](adr/0015-scale-to-zero.md)), `₹500`/mo GCP budget alerts are configured (`docs/operations.md`), `Feedback.usage` stores evaluation/next-question token counts (`#166`), and `apps/api/scripts/cost.ts` calculates `~₹11.80` modeled baseline vs `₹25.00` proposed ceiling (`docs/evaluation-benchmark.md`).
- **What is missing & reason:** Three gaps remain: (1) per-endpoint rate limiting on Gemini-backed routes (`S-9`, `#167`) is open in Sprint 5; (2) `gemini-3.8-live` audio stream tokens are projected estimates rather than reported directly by API responses; (3) verifying real production Postgres `Feedback.usage` rows is pending (`docs/evaluation-benchmark.md`).
- **What it would take:** Add Express rate-limiting middleware on `/voice-token`, `/next-question`, `/resume/analyze`, and `/resume/:id/matches` (`#167`), verify `cost.ts` against production Supabase rows, and freeze the ₹ ceiling for `OI-2`.

#### `NFR-18` & `NFR-19` — ≥80% Question Relevance & ≥80% Feedback Specificity (`Must`, `#87`, `#165`, `#173`)
- **What is on `main`:** Consistency benchmark (`bench.ts` `--runs 5` / `S-7` `#165` PR `#321`) passed 130 evaluations across 26 fixtures with `≤ 1.0 pt` category spread, and the blind human quality review export tool (`apps/api/scripts/export-review.ts` / `PN-6` `#173` PR `#328`) + checklist (`docs/quality-review.md`) are merged on `main`.
- **What is missing & reason:** The 40-row manual human rating across 20 completed sessions (`QR-001`–`QR-020` in `docs/quality-review.md`) is `Pending`, so empirical ≥80% human-rater agreement percentages are not yet populated.
- **What it would take:** Export 20 completed sessions using `export-review.ts`, have all 5 review pairs fill out their blind CSV ratings outside the repo, run `--summarize`, and record final percentages in `docs/quality-review.md`.

---

## 4. Additional Open Product & Quality Gaps on `main`

In addition to the formal requirement rows above, the following open issues tracked on GitHub remain unmerged on `main`:

- **Sprint 5 Open Feature Issues:**
  - `V-9` (`#187`): *Practise a weak topic* quick-launch from `/guide` (`ImprovementPlan` topics are clickable/viewable today, but do not launch targeted drill sessions).
  - `VM-13` (`#196`): Evaluate meaningfulness of linked GitHub contributions and surface them in `briefing.service.ts` (`FR-10` completion).
  - `S-9` (`#167`): Per-user HTTP rate limiting on Gemini-backed API routes (`NFR-16`).
  - `RJ-16` (`#294`, PR `#326`): Frontend screen for Resume vs Job Description matching (`FR-34` completion).
- **Sprint 6 Final Fixes (`FX-1`–`FX-19`):**
  - Open hardening & UX fixes (`FX-1` `#329` abandoned session cleanup, `FX-2` `#330` hidden-tab mic pause, `FX-3` `#331` zero-answers UI, `FX-4` `#332` level-aware grading, `FX-5` `#333` typed wrap-up cue, `FX-6` `#334` latency timer, `FX-7` `#335` transient retry backoff, `FX-8` `#336` 413/400 upload errors, `FX-9` `#337` account deletion client, `FX-10` `#338` retry ending, `FX-11`–`FX-15` polish/headers/prompt hardening/turn integrity, and stretch items `FX-16`–`FX-19`).
