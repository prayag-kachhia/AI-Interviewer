# Code Coverage Tooling & Baseline Report (TS-1, #347)

This document describes the Vitest V8 coverage setup across `@interview/api` and `@interview/web`, documents justified exclusions, records actual baseline measurements, and highlights coverage gaps relevant to follow-up test suites (TS-2 and TS-3).

## Tooling & Configuration

- **Provider**: `@vitest/coverage-v8@5.0.2` (matched to `vitest@^5.0.2` / `5.0.2`) installed as a `devDependency` in [apps/api/package.json](../../apps/api/package.json) and [apps/web/package.json](../../apps/web/package.json).
- **Root command**: `bun run test:coverage` in [package.json](../../package.json) runs `@interview/api` and `@interview/web` coverage sequentially (`bun run --filter @interview/api test:coverage && bun run --filter @interview/web test:coverage`) to keep output readable and prevent CPU/worker contention.
- **Package configs**:
  - [apps/api/vitest.config.ts](../../apps/api/vitest.config.ts): `include: ['src/**/*.ts']`, reporters `['text', 'json-summary', 'lcov']`, writing to `apps/api/coverage/`.
  - [apps/web/vitest.config.ts](../../apps/web/vitest.config.ts): `include: ['src/**/*.{ts,tsx}']`, reporters `['text', 'json-summary', 'lcov']`, writing to `apps/web/coverage/`, with `maxWorkers: 2` on `win32` to avoid jsdom worker timeouts.
- **CI integration**: [.github/workflows/ci.yml](../../.github/workflows/ci.yml) runs `@interview/api` and `@interview/web` coverage independently (preserving non-zero exit status if either package fails, with `TEST_DATABASE_URL` available from the Postgres service container) and always appends a Markdown table of both packages' `coverage-summary.json` totals (or `not generated` when a report is absent) to `$GITHUB_STEP_SUMMARY`.
- **Gitignore**: Root [.gitignore](../../.gitignore) already ignores `coverage` and `*.lcov`, so generated `apps/api/coverage/` and `apps/web/coverage/` outputs remain untracked.

### Justified Exclusions

Only non-runtime, generated, test-only, or jsdom-unrunnable browser-only files are excluded from `coverage.include`:

| Package | Exclusion Pattern | Reason |
|---|---|---|
| `@interview/api` | `coverageConfigDefaults.exclude` | Default Vitest exclusions (`node_modules/**`, `**/*.test.*`, etc.). |
| `@interview/api` | `src/generated/**` | Auto-generated Prisma Client (`prisma generate`), gitignored and not hand-authored product code. |
| `@interview/api` | `src/__tests__/**` | Test suites and transcript/benchmark JSON fixtures. |
| `@interview/api` | `src/types/index.ts` | Pure TypeScript interface and Express `Request` module augmentation declarations with no runtime statements. |
| `@interview/web` | `coverageConfigDefaults.exclude` & `src/**/__tests__/**` | Test files (`*.test.ts(x)`) and Playwright `e2e/` artifacts. |
| `@interview/web` | `src/types/index.ts`, `src/vitest-axe.d.ts` | Type-only definitions and ambient Vitest matcher declarations with no runtime statements. |
| `@interview/web` | `src/lib/pcmCaptureWorklet.ts` | Browser `AudioWorkletProcessor` script imported via Vite `?worker&url` and executed in `AudioWorkletGlobalScope`; cannot be imported or run in jsdom. |
| `@interview/web` | `src/components/ui/orb.tsx` | Third-party MIT-licensed Three.js / React Three Fiber WebGL shader component (`orb.LICENSE.md`); jsdom lacks WebGL and `VoiceOrb.test.tsx` explicitly stubs it. |

Note: `apps/api/scripts/` (offline CLI scripts: `bench.ts`, `cost.ts`, `evaluate.ts`, `export-review.ts`, `latency.ts`) lives outside `src/` and is not part of the runtime API server bundle, though several helper functions in those scripts have unit tests in `src/__tests__/`. Similarly, `packages/contracts` contains shared Zod schemas exercised indirectly by API and web tests (`packages/contracts` has no standalone Vitest script).

## Baseline Measurements

Measured locally on branch `feat/ts1-code-coverage` (base commit `9ec5aca`) via `bun run test:coverage` (outside the local command sandbox for `@interview/api`, because the Windows sandbox denies `127.0.0.1` loopback connections used by Supertest with `connect EACCES`, and with `TEST_DATABASE_URL` unset so 5 Postgres-only integration suites in `@interview/api` were skipped):

- **`@interview/api`**: `31 passed | 5 skipped (36)` test files, `709 passed | 21 skipped (730)` tests.
- **`@interview/web`**: `36 passed (36)` test files, `547 passed (547)` tests.

### Package Totals

| Package | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| `@interview/api` | 89.71% (1614/1799) | 82.17% (1300/1582) | 91.63% (241/263) | 90.16% (1549/1718) |
| `@interview/web` | 85.48% (3074/3596) | 73.57% (2119/2880) | 85.65% (591/690) | 86.67% (2913/3361) |

### Important Files — `@interview/api`

| File | Statements | Branches | Functions | Notes |
|---|---|---|---|---|
| `src/errors.ts` | 100.00% | 100.00% | 100.00% | `AppError` hierarchy and `getUserResourceOr404`. |
| `src/routes/feedback.ts` | 100.00% | 100.00% | 100.00% | Feedback fetch and retry routes. |
| `src/routes/resume-match.ts` | 100.00% | 83.33% | 100.00% | Resume match CRUD routes. |
| `src/services/feedback.service.ts` | 99.05% | 92.70% | 100.00% | Evaluation persistence, retries, token usage. |
| `src/services/resume-match.service.ts` | 97.67% | 82.60% | 100.00% | Gemini resume match + keyword fallback. |
| `src/services/session.service.ts` | 97.22% | 96.63% | 96.00% | Session lifecycle, turns, ownership checks. |
| `src/services/briefing.service.ts` | 97.14% | 88.00% | 80.00% | Prompt construction across modes. |
| `src/routes/insights.ts` | 96.87% | 86.36% | 100.00% | Improvement plan endpoints. |
| `src/services/admin.service.ts` | 95.65% | 87.87% | 84.61% | Admin platform stats aggregation. |
| `src/services/evaluator.service.ts` | 93.22% | 85.56% | 100.00% | Transcript grading & rubric validation. |
| `src/routes/sessions.ts` | 93.24% | 85.00% | 90.00% | Session routes; health/validation edges. |
| `src/services/github.service.ts` | 93.04% | 85.58% | 100.00% | GitHub REST integration & filtering. |
| `src/middleware/adminAuth.ts` | 91.66% | 85.71% | 100.00% | `ADMIN_EMAILS` gate. |
| `src/services/interviewer.service.ts` | 90.00% | 79.54% | 100.00% | Fallback / typed next-question generation. |
| `src/services/insights.service.ts` | 88.82% | 65.68% | 87.87% | Branch gaps in fallback/plan refresh logic. |
| `src/routes/resume.ts` | 88.09% | 80.85% | 100.00% | PDF upload, validation, retrieval. |
| `src/middleware/auth.ts` | 87.23% | 84.00% | 100.00% | Supabase token verification & user linking. |
| `src/services/voice-provider.service.ts` | 86.66% | 80.00% | 100.00% | Ephemeral Gemini Live token minting. |
| `src/server.ts` | 86.48% | 86.36% | 50.00% | `/health` route & startup bootstrap untested. |
| `src/services/job-queue.service.ts` | 85.18% | 83.05% | 83.33% | `FOR UPDATE SKIP LOCKED` requires `TEST_DATABASE_URL`. |
| `src/routes/admin.ts` | 83.33% | 100.00% | 100.00% | Admin stats route. |
| `src/services/heuristic.service.ts` | 82.35% | 71.83% | 100.00% | Rule-based resume fallback parser. |
| `src/routes/auth.ts` | 76.47% | 87.50% | 60.00% | Uncovered error/catch paths in `/me` & `/account`. |
| `src/routes/me.ts` | 69.23% | 50.00% | 100.00% | Guard branches (`!userId`, `!user` 404) uncovered. |
| `src/services/pdf.service.ts` | 62.50% | 66.66% | 60.00% | Measured at commit `9ec5aca` (uncalled `extractTextFromPdfFile` helper and empty-text normalization branch). |
| `src/services/retention.service.ts` | 33.33% | 0.00% | 0.00% | Skipped locally (`retention.integration.test.ts` needs DB). |
| `src/worker.ts` | 27.02% | 23.80% | 25.00% | `runWorker` polling loop and daily purge scheduler untested. |
| `src/db.ts` | 0.00% | 0.00% | 100.00% | Prisma client instantiation mocked in unit tests without DB. |

### Important Files — `@interview/web`

| File | Statements | Branches | Functions | Notes |
|---|---|---|---|---|
| `src/lib/transcriptAccumulator.ts` | 100.00% | 100.00% | 100.00% | Turn accumulation state machine. |
| `src/screens/landing/*` | 100.00% | 100.00% | 100.00% | All 4 landing components fully covered. |
| `src/screens/results/resultsSummary.ts` | 98.33% | 87.67% | 100.00% | Score summary & Markdown download. |
| `src/components/Navbar.tsx` | 97.50% | 84.21% | 100.00% | Navigation bar & mobile menu. |
| `src/screens/new-interview/NewInterview.tsx` | 96.77% | 88.40% | 95.83% | Setup screen & role/focus state. |
| `src/context/ThemeContext.tsx` | 96.29% | 71.42% | 83.33% | Three-theme provider. |
| `src/screens/history/HistoryPage.tsx` | 96.07% | 83.01% | 100.00% | Interview history & trend loading. |
| `src/lib/geminiLiveAdapter.ts` | 96.05% | 83.82% | 96.29% | WebSocket Live transport & reconnects. |
| `src/screens/interview-room/VoiceOrb.tsx` | 95.74% | 91.42% | 100.00% | Reduced-motion & non-WebGL fallback tested. |
| `src/screens/results/ResultsScreen.tsx` | 92.43% | 85.27% | 100.00% | Feedback polling, retry, transcript view. |
| `src/lib/audio.ts` | 90.90% | 66.66% | 100.00% | PCM conversion, downsampling, `PlaybackQueue`. |
| `src/screens/guide/GuidePage.tsx` | 89.79% | 64.10% | 90.32% | Improvement roadmap & optimistic toggles. |
| `src/screens/login/useAuthForm.ts` | 89.68% | 63.41% | 100.00% | Auth form state & validation hook. |
| `src/screens/admin/AdminDashboard.tsx` | 86.95% | 70.00% | 87.50% | Admin stats cards & chart rendering. |
| `src/screens/interview-room/useInterview.ts` | 84.81% | 71.84% | 92.18% | Core interview room orchestration hook. |
| `src/screens/interview-room/InterviewRoom.tsx` | 84.21% | 98.11% | 62.50% | Room presentation & user actions. |
| `src/lib/voiceAdapter.ts` | 83.33% | 60.00% | 73.33% | Browser Web Speech fallback branches. |
| `src/screens/profile/Profile.tsx` | 81.14% | 80.00% | 87.50% | Resume preview, GitHub linking, export, delete. |
| `src/context/AuthContext.tsx` | 76.28% | 53.10% | 67.50% | Auth state listeners, session refresh, OAuth branches. |
| `src/screens/reset-password/ResetPassword.tsx` | 72.85% | 66.66% | 83.33% | Recovery link & password update edge branches. |
| `src/screens/dashboard/Dashboard.tsx` | 71.02% | 76.47% | 65.38% | Resume upload / match / session card handlers. |
| `src/screens/history/PerformanceGraph.tsx` | 69.23% | 56.25% | 70.00% | Chart tooltip & series edge cases. |
| `src/screens/verify-email/VerifyEmail.tsx` | 58.06% | 44.44% | 57.14% | OTP resend timer, input navigation, back/edit branches. |
| `src/components/ui/chart.tsx` | 50.84% | 21.05% | 66.66% | Recharts tooltip/legend wrapper branches. |
| `src/lib/api.ts` | 32.43% | 18.18% | 0.00% | Axios request interceptor & endpoint helpers (mocked in screen tests). |
| `src/components/ProtectedRoute.tsx` | 0.00% | 0.00% | 0.00% | Route guard (loading / unauthenticated redirect / outlet). |
| `src/lib/supabase.ts` | 0.00% | 0.00% | 100.00% | Client creation (mocked in tests). |
| `src/App.tsx` | 0.00% | 100.00% | 0.00% | Top-level router wiring (covered only by Playwright E2E). |
| `src/main.tsx` | 0.00% | 100.00% | 100.00% | ReactDOM `createRoot` entry point. |

## Coverage Gaps Relevant to TS-2 and TS-3

### Gaps for TS-2 (API / Backend Test Expansion)
1. **Background worker loop (`src/worker.ts` — 27.02% stmts, 23.80% branches, 25.00% funcs)**: `handleJob` is tested for individual job types, but `runWorker` (daily `retention.purge` scheduling, polling/idle backoff, `AbortSignal` shutdown, and error recovery) has no unit test coverage.
2. **Retention & DB integration suites when running locally (`src/services/retention.service.ts` 33.33%, `src/db.ts` 0.00%)**: `retention.integration.test.ts`, `job-queue.test.ts`, `account-deletion.integration.test.ts`, `session-deletion.integration.test.ts`, and `me-export.integration.test.ts` are skipped when `TEST_DATABASE_URL` is unset. CI exercises them against Postgres, so CI coverage for `retention.service.ts`, `job-queue.service.ts`, and `db.ts` will be higher than local-only runs.
3. **Auth & Export route guards (`src/routes/me.ts` 69.23% stmts / 50.00% branches, `src/routes/auth.ts` 76.47% stmts / 60.00% funcs)**: Missing-user `404` (`!user`), missing `req.user.id` `401` guard, and async `.catch(...)` error logging paths when `maybeEnqueueGithubAnalysis` or `triggerGithubAnalysisIfLinked` rejects.
4. **PDF service (`src/services/pdf.service.ts` — 62.50% stmts, 60.00% funcs at commit `9ec5aca`)**: `cleanExtractedText` normalization edge cases (empty text, repeated newlines, `-- 1 of 2 --` page markers). At commit `9ec5aca`, `pdf.service.ts` also contained the uncalled `extractTextFromPdfFile` helper (scheduled for removal in FX-12), which accounts for part of the uncovered lines/functions in this baseline.
5. **Insights branch coverage (`src/services/insights.service.ts` — 65.68% branches) & Server `/health` (`src/server.ts` — 50.00% funcs)**: Error/fallback branches in `insights.service.ts` and direct `/health` + server startup coverage in `server.ts`.

### Gaps for TS-3 (Web / Frontend Test Expansion)
1. **HTTP client & Auth interceptor (`src/lib/api.ts` — 32.43% stmts, 18.18% branches, 0.00% funcs)**: Screen tests mock `lib/api`, leaving the Axios `Authorization` Bearer interceptor (including `supabase.auth.getSession()` error handling) and every request builder untested at the unit level.
2. **Routing & Guard components (`src/components/ProtectedRoute.tsx` — 0.00% across all metrics, `src/App.tsx` — 0.00% stmts/funcs)**: Loading spinner state, unauthenticated redirect to `/login`, and authenticated `<Outlet />` rendering have no unit/component tests.
3. **Authentication screens & context (`src/screens/verify-email/VerifyEmail.tsx` 58.06% stmts / 44.44% branches, `src/screens/reset-password/ResetPassword.tsx` 72.85% stmts, `src/context/AuthContext.tsx` 76.28% stmts / 53.10% branches)**: OTP keyboard navigation/backspace, resend cooldown, email-change flow, password recovery token edge cases, and `onAuthStateChange` / session storage error branches.
4. **Dashboard & History visualizations (`src/screens/dashboard/Dashboard.tsx` 71.02% stmts / 65.38% funcs, `src/screens/history/PerformanceGraph.tsx` 69.23% stmts / 56.25% branches, `src/components/ui/chart.tsx` 50.84% stmts / 21.05% branches)**: Non-resume upload/resume-match navigation paths on Dashboard, Recharts custom tooltips/empty states in `PerformanceGraph`, and theme/legend branches in `chart.tsx`.
5. **Interview room & fallback edge cases (`src/lib/voiceAdapter.ts` 60.00% branches, `src/screens/interview-room/useInterview.ts` 71.84% branches, `src/screens/interview-room/TypedAnswerBox.tsx` 66.66% stmts)**: Browser speech synthesis voice-loading fallback, speech recognition error recovery, and rare `useInterview` reconnection/countdown edge transitions.

## D-4 Test Report (#204) Check

> **Update, 3 Dec 2026:** D-4 merged in PR #325, so [`docs/test-plan.md`](../test-plan.md) and [`docs/test-report.md`](../test-report.md) now exist. The note below records the state when TS-1 was written.

Checked the repository for D-4 deliverables ([docs/final-sprints.md](../final-sprints.md) §5a: `docs/test-plan.md` and `docs/test-report.md`). Neither file exists on branch `feat/ts1-code-coverage` yet, so D-4 was left untouched to avoid creating or overwriting unrelated deliverable work. When D-4 is authored, it can cite or incorporate the package and file-level percentages from this document.

---

## API Code Coverage Expansion (TS-2)

> Measured with Vitest `v5.0.2` using `@vitest/coverage-v8@5.0.2` against `apps/api` (`origin/main` `6e19dae` / `44cadf4`, merged cleanly through `c2595c2`).  
> Exclusions: `src/generated/**` and `src/__tests__/**`. Four Postgres integration test files (`24` tests gated on `TEST_DATABASE_URL`) were skipped in unit runs; Gemini AI, GitHub HTTP, PDF parsing, and Supabase Auth were mocked cleanly.

### Reproducible Coverage Commands

Run from `apps/api` (or `bun run --filter @interview/api test:coverage` from repo root):

```bash
# Baseline (excluding the two new TS-2 white-box suites)
bun x vitest run src/ --exclude="src/__tests__/whitebox-*.test.ts" --coverage --coverage.provider=v8 --coverage.exclude="src/generated/**" --coverage.exclude="src/__tests__/**"

# Full TS-2 run (with whitebox-services.test.ts and whitebox-routes-worker.test.ts)
bun x vitest run src/ --coverage --coverage.provider=v8 --coverage.exclude="src/generated/**" --coverage.exclude="src/__tests__/**" --coverage.reporter=text --coverage.reporter=json-summary --coverage.reporter=json
```

### Summary (Before vs. After TS-2)

| Scope | Metric | Before (Baseline) | After (TS-2) | Delta |
|---|---|---:|---:|---:|
| **`apps/api/src/` (Core API Source)** | **Statements** | `90.59%` (`2070/2285`) | **`95.01%`** (`2171/2285`) | **`+4.42 pp`** |
| **`apps/api/src/` (Core API Source)** | **Branches** | `82.23%` (`1680/2043`) | **`88.15%`** (`1801/2043`) | **`+5.92 pp`** |
| **`apps/api/src/` (Core API Source)** | **Functions** | `93.31%` (`307/329`) | **`96.35%`** (`317/329`) | **`+3.04 pp`** |
| **`apps/api/src/` (Core API Source)** | **Lines** | `91.11%` (`1988/2182`) | **`95.37%`** (`2081/2182`) | **`+4.26 pp`** |
| `apps/api/src/services/` | Statements / Branch | `91.69%` / `82.57%` | **`95.43%` / `88.60%`** | `+3.74 pp` / `+6.03 pp` |
| Overall (`src/` + `scripts/`) | Statements / Branch | `79.74%` / `75.18%` | **`82.53%` / `79.14%`** | `+2.79 pp` / `+3.96 pp` |
| **Test Suite Counts** | Files / Tests Passed | `34 passed \| 4 skipped` (`859` passed, `24` skipped) | **`36 passed \| 4 skipped` (`901` passed, `24` skipped)** | **`+2` files / `+42` tests** |

### Per-File Coverage (`apps/api/src/`)

| File | Before S% | After S% | Before B% | After B% | Before F% | After F% | Before L% | After L% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `src/errors.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/server.ts` | 89.74 | 89.74 | 86.36 | 86.36 | 75.00 | 75.00 | 89.74 | 89.74 |
| `src/worker.ts` | 27.02 | **97.29** | 23.80 | **80.95** | 25.00 | **100.00** | 27.77 | **97.22** |
| `src/data/resources.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/middleware/adminAuth.ts` | 91.66 | 91.66 | 85.71 | 85.71 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/middleware/auth.ts` | 95.74 | 95.74 | 90.66 | 90.66 | 100.00 | 100.00 | 95.74 | 95.74 |
| `src/middleware/rate-limit.ts` | 94.54 | 94.54 | 83.33 | 83.33 | 100.00 | 100.00 | 94.33 | 94.33 |
| `src/middleware/security-headers.ts` | 100.00 | 100.00 | 87.50 | 87.50 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/prompts/resume.prompt.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/admin.ts` | 83.33 | 83.33 | 100.00 | 100.00 | 100.00 | 100.00 | 83.33 | 83.33 |
| `src/routes/auth.ts` | 76.47 | 76.47 | 87.50 | 87.50 | 60.00 | 60.00 | 76.47 | 76.47 |
| `src/routes/feedback.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/insights.ts` | 96.87 | **100.00** | 86.36 | **90.90** | 100.00 | 100.00 | 96.87 | **100.00** |
| `src/routes/me.ts` | 70.00 | **80.00** | 60.00 | **70.00** | 100.00 | 100.00 | 70.00 | **80.00** |
| `src/routes/resume-match.ts` | 100.00 | 100.00 | 83.33 | **91.66** | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/resume.ts` | 88.09 | 88.09 | 80.85 | 80.85 | 100.00 | 100.00 | 88.09 | 88.09 |
| `src/routes/sessions.ts` | 90.47 | **96.42** | 77.77 | **81.48** | 90.00 | **100.00** | 90.47 | **96.42** |
| `src/services/admin.service.ts` | 95.65 | **100.00** | 87.87 | **96.96** | 84.61 | **100.00** | 96.61 | **100.00** |
| `src/services/briefing.service.ts` | 94.73 | 94.73 | 81.91 | 81.91 | 85.71 | 85.71 | 94.73 | 94.73 |
| `src/services/evaluator.service.ts` | 93.22 | **98.30** | 86.59 | **92.78** | 100.00 | 100.00 | 92.72 | **98.18** |
| `src/services/feedback.service.ts` | 99.12 | **100.00** | 92.90 | **97.87** | 100.00 | 100.00 | 99.12 | **100.00** |
| `src/services/gemini.service.ts` | 100.00 | 100.00 | 78.57 | 78.57 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/github.service.ts` | 92.53 | **95.22** | 82.78 | **86.88** | 98.33 | 98.33 | 93.26 | **95.86** |
| `src/services/heuristic.service.ts` | 82.35 | **89.54** | 71.83 | **78.87** | 100.00 | 100.00 | 83.82 | **90.44** |
| `src/services/insights.service.ts` | 88.82 | **92.73** | 65.68 | **78.69** | 87.87 | 87.87 | 90.90 | **93.93** |
| `src/services/interviewer.service.ts` | 90.90 | **100.00** | 79.66 | **93.22** | 100.00 | 100.00 | 90.69 | **100.00** |
| `src/services/job-queue.service.ts` | 88.74 | **95.36** | 83.78 | **89.86** | 91.66 | **100.00** | 88.96 | **95.86** |
| `src/services/job-types.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/pdf.service.ts` | 62.50 | **79.16** | 66.66 | **100.00** | 60.00 | **80.00** | 65.21 | **78.26** |
| `src/services/resume-match.keywords.ts` | 93.63 | **96.81** | 88.28 | **95.31** | 95.23 | 95.23 | 94.07 | **97.36** |
| `src/services/resume-match.service.ts` | 97.67 | 97.67 | 82.60 | **91.30** | 100.00 | 100.00 | 97.43 | 97.43 |
| `src/services/resume-summary.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/retention.service.ts` | 33.33 | **100.00** | 0.00 | **100.00** | 0.00 | **100.00** | 33.33 | **100.00** |
| `src/services/rubrics.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/session.service.ts` | 97.29 | **98.19** | 96.82 | **99.20** | 96.15 | 96.15 | 97.08 | **98.05** |
| `src/services/voice-provider.service.ts` | 86.66 | 86.66 | 80.00 | 80.00 | 100.00 | 100.00 | 86.66 | 86.66 |

> Note: Dead exports scheduled for removal in `#381` (`extractTextFromPdfFile` in `pdf.service.ts` and legacy roadmap validators in `insights.service.ts`) are deliberately not targeted by new tests so this suite stays forward-compatible with `#381`. Reference CLI/benchmark scripts (`scripts/*.ts`) remained unchanged.

### New White-Box Test Suites Added

1. [`apps/api/src/__tests__/whitebox-services.test.ts`](../../apps/api/src/__tests__/whitebox-services.test.ts) (`35` unit tests from TS-2, structured 1-path-per-test where aligned with TS-4; TS-4 adds `7` more for the `addTurn` and `endSession` paths from #405, `42` in total, mapped in [white-box.md](white-box.md)):
   - **`pdf.service.ts`**: `isPdfBuffer` `%PDF-` header check, `InvalidPdfError` on non-PDF input, CRLF/page-marker cleaning, empty text handling, and `PDFParse` constructor vs `getText` failure cleanup (`finally { if (parser) ... }`).
   - **`retention.service.ts`**: 30-day cutoff computation with explicit and default `now`.
   - **`job-queue.service.ts`**: `enqueueJob`, 1-path-per-test `calculateRateLimitRetryAt` (future/past/NaN/undefined `resetAt`, backoff & 300s cap), 1-path-per-test `isTransientError` (HTTP status, `statusCode`, regex codes, non-Error values, keyword matching, permanent errors), `processNextJob` (empty queue, success, rate-limit requeue, transient requeue, permanent failure), and `enqueueDailyRetentionPurge` advisory-lock deduping.
   - **`admin.service.ts`**: unmapped role label fallback (`Custom Ml Engineer`) and falsy role skip in `getPlatformStats`.
   - **`resume-match` & `@interview/contracts`**: `extractJobKeywords` empty/frequency/dedup branches, `scoreKeywordResumeMatch` profile field fallbacks and education/credential branches, placeholder Gemini keys, missing category rejection, non-Error exceptions, and split `calculateResumeMatchOverallScore` tests (non-array, bad item, duplicate, NaN, missing, unexpected, boundary clamping).
   - **`insights.service.ts`**: object-wrapped `feedback.scores` prompt formatting, fenced JSON stripping, legacy completed flag preservation across refreshes, and missing-plan/missing-action `NotFoundError` paths.
   - **`github.service.ts`**: blank login, missing PR/unparseable repo URL skipping, `404`/`410` repo & PR tolerance, `/files` endpoint fallback (`changedFileNames`), invalid worker payload, daily refresh boundary checks, and `triggerGithubAnalysisIfLinked` DB lookup.
   - **`session.service.ts`, `evaluator.service.ts`, `feedback.service.ts`, `interviewer.service.ts`, `heuristic.service.ts`, `errors.ts`**: `validateEndReason`, 1-path-per-test `addTurn` validation (`4,000`-char bound, `TypedAiTurnError` for client AI turns in typed mode per FX-15/#378, `SessionEndedError`, unique-index conflict retry exhaustion), idempotent `endSession`, split strict & non-strict `evaluateTranscript` per-answer validation issues, token usage merging without `nextQuestion`/`evaluator`, missing `sessionId` worker guard, `callGemini` next-question timeout/error branches, heuristic `Projects` parsing, and `AppError`/`getUserResourceOr404`.
2. [`apps/api/src/__tests__/whitebox-routes-worker.test.ts`](../../apps/api/src/__tests__/whitebox-routes-worker.test.ts) (`7` tests):
   - **`worker.ts`**: `handleJob` (`retention.purge`, unknown job type), `runWorker` loop error tolerance, job-type logging branches, and `AbortSignal` termination.
   - **`routes/me.ts`, `routes/insights.ts`, `routes/resume-match.ts`, `routes/sessions.ts`**: `404` missing user export, `404` missing insights plan / `400` invalid progress input, stringified `ResumeMatch` formatting / `400` empty JD, `/roles` listing, and `400` validation errors on session creation & turn submission.
   - **`middleware/adminAuth.ts`**: `adminOnly` error-forwarding path.

### Remaining Uncovered Runtime Lines (Deliberate Exclusions)

- Real Postgres transaction/SQL integration blocks (`apps/api/src/__tests__/*.integration.test.ts` and `job-queue.test.ts`) require `TEST_DATABASE_URL` and run in DB integration jobs.
- `server.ts` HTTP `app.listen` entrypoint (`import.meta.main`) and real external network SDK calls (`GoogleGenAI`, GitHub API, Supabase Admin/Auth) remain behind unit mocks by design (`AGENTS.md`).

## TS-3 Results — Web Hooks, `lib/`, and Contexts (#349)

Measured on branch `feat/ts3-web-coverage` (branched from `main` at `c2595c2`, after FX-2 #371, FX-5 #376, and FX-10 #369 had all merged, unblocking `useInterview.ts`; synced with `main` through `c3ecac8` including FX-11 and FX-12). All measurements come from `bun run --filter @interview/web test:coverage`:

- **Before (`main` @ `c2595c2`)**: `37 passed (37)` test files, `578 passed (578)` tests.
- **After (TS-3 + `main` @ `c3ecac8`)**: `44 passed (44)` test files, `648 passed (648)` tests.

### Package Totals (`@interview/web`)

| Stage | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| Before (`main` @ `c2595c2`) | 85.41% (3431/4017) | 74.07% (2432/3283) | 85.60% (654/764) | 86.78% (3265/3762) |
| After (TS-3 + `main` @ `c3ecac8`) | 92.39% (3731/4038) | 81.28% (2680/3297) | 91.05% (702/771) | 93.70% (3544/3782) |
| **Change** | **+6.98 pp** | **+7.21 pp** | **+5.45 pp** | **+6.92 pp** |

### Per-File Before / After (`@interview/web`)

| File | Statements (Before → After) | Branches (Before → After) | Functions (Before → After) | Test File(s) |
|---|---|---|---|---|
| `src/lib/api.ts` | 32.55% → 100.00% | 18.18% → 100.00% | 0.00% → 100.00% | [api.test.ts](../../apps/web/src/lib/api.test.ts) |
| `src/screens/resume-match/useResumeMatch.ts` | 72.72% → 100.00% | 46.05% → 97.36% | 100.00% → 100.00% | [useResumeMatch.test.tsx](../../apps/web/src/screens/resume-match/useResumeMatch.test.tsx) |
| `src/context/AuthContext.tsx` | 76.19% → 93.37% | 53.10% → 79.06% | 67.50% → 69.04% | [AuthContext.test.tsx](../../apps/web/src/context/AuthContext.test.tsx) |
| `src/context/ThemeContext.tsx` | 96.29% → 100.00% | 71.42% → 90.90% | 83.33% → 100.00% | [ThemeContext.test.tsx](../../apps/web/src/context/ThemeContext.test.tsx) |
| `src/screens/login/useAuthForm.ts` | 90.15% → 100.00% | 65.11% → 88.37% | 100.00% → 100.00% | [useAuthForm.test.tsx](../../apps/web/src/screens/login/useAuthForm.test.tsx) |
| `src/screens/results/useFeedback.ts` | 90.62% → 100.00% | 66.66% → 88.88% | 83.33% → 100.00% | [useFeedback.test.tsx](../../apps/web/src/screens/results/useFeedback.test.tsx) |
| `src/screens/interview-room/useInterview.ts` | 85.05% → 95.40% | 72.17% → 84.70% | 92.75% → 100.00% | [useInterview.test.tsx](../../apps/web/src/screens/interview-room/useInterview.test.tsx) |
| `src/lib/voiceAdapter.ts` | 84.98% → 94.56% | 67.34% → 79.59% | 76.19% → 90.47% | [voiceAdapter.test.ts](../../apps/web/src/lib/voiceAdapter.test.ts) |
| `src/lib/audio.ts` | 90.90% → 100.00% | 66.66% → 84.84% | 100.00% → 100.00% | [audio.test.ts](../../apps/web/src/lib/audio.test.ts) |
| `src/lib/authStorage.ts` | 91.86% → 100.00% | 79.16% → 97.91% | 100.00% → 100.00% | [authStorage.test.ts](../../apps/web/src/lib/authStorage.test.ts) |
| `src/lib/geminiLiveAdapter.ts` | 94.93% → 97.78% | 82.51% → 87.97% | 88.23% → 88.23% | [geminiLiveAdapter.test.ts](../../apps/web/src/lib/geminiLiveAdapter.test.ts) |
| `src/components/ProtectedRoute.tsx` | 0.00% → 100.00% | 0.00% → 100.00% | 0.00% → 100.00% | [ProtectedRoute.test.tsx](../../apps/web/src/components/ProtectedRoute.test.tsx) |

Note on `AuthContext.tsx` functions: the remaining uncovered function slots are the default no-op callbacks passed to `createContext<AuthContextType>(...)` before `<AuthProvider>` mounts. Remaining web coverage gaps outside TS-3's hooks/`lib`/contexts scope are UI/screen components (`VerifyEmail.tsx`, `ResetPassword.tsx`, `Dashboard.tsx`, `PerformanceGraph.tsx`, `chart.tsx`).

---

## Final Measurement at Submission (3 Dec 2026)

Measured on the final tree: `main` after TS-2 (#384), TS-4 (#385), TS-6 (#387), TS-3 (#410), TS-5 (#412) and #414, plus the coverage tests added in the final PR. Commands: `cd apps/api && npx vitest run src/ --coverage` and `cd apps/web && npx vitest run --coverage` (Vitest 5, v8 provider, the configuration above). The 26 database-backed API tests skip without `TEST_DATABASE_URL` locally; CI's `check` job runs them.

| Package | Statements | Branches | Functions | Lines | Tests |
|---|---|---|---|---|---|
| `@interview/api` | **100%** (2397/2397) | **99.43%** (2129/2141) | **100%** (350/350) | **100%** (2294/2294) | 1,174 passed, 26 skipped (database) |
| `@interview/web` | **98.19%** (3965/4038) | **89.99%** (2967/3297) | **99.74%** (769/771) | **99.65%** (3769/3782) | 782 passed |

Every function analysed in [`white-box.md`](white-box.md) is at 100% of statements and branches.

### What raised it on 3 Dec
- **API:** TS-2's white-box suites (#384, #385) plus 13 new `apps/api/src/__tests__/coverage-*.test.ts` files covering the worker loop and start-up, `db.ts`, route guards and input errors, middleware, the GitHub, heuristic, insights, briefing, interviewer, Gemini, evaluator, session, feedback and job-queue error paths.
- **Web:** TS-3's hook, `lib/` and context tests (#410) plus new `*.coverage.test.tsx` files (31 files) covering the sign-in, verify-email and reset-password screens, the dashboard upload, profile export, charts, the interview-room hook and both voice adapters, the guide, results, history and admin screens, and app start-up.

### Statements excluded on 3 Dec (code that can never run)
Each is marked in place with a one-line, commented `/* v8 ignore … -- @preserve */` hint; no file is excluded wholesale.

| File | Code | Why it can never run under the tests |
|---|---|---|
| `apps/api/src/worker.ts` | `if (import.meta.main)` entry guard | It starts the worker only when run as `bun run worker`; Vitest's module runner never sets `import.meta.main`. |
| `apps/api/src/services/session.service.ts:440` | `throw` after the turn-retry loop | Unreachable: the last attempt rethrows inside the loop (white-box path P10, infeasible). |
| `apps/api/src/services/resume-match.service.ts` | "Missing required category" check | Defensive: the schema's category enum plus the exactly-4-unique check above it already guarantee every category. |

### API branch arms still open (12)
The API figures above include FX-20's Gemini client and pricing code (PR #400, merged on 3 Dec), measured after that merge. Five of the 12 open arms are in that new code and are not yet covered; the other 7 are unreachable:
- `admin.service.ts:126`: the `?? 0` sits inside `if (dailyMap.has(dayKey))`, and every key starts at 0.
- `resume-match.keywords.ts:225`: frequent terms skip any token already in the skill set, so they never repeat a skill.
- `routes/resume-match.ts:61`: the `'Invalid job description'` fallback; Zod issue messages are never empty.
- `github.service.ts:837`, `886`, `1171`: the schema already trims and bounds the summary, every contribution gets a fallback first, and an earlier return rules out the third.
- `heuristic.service.ts:220`: the current section always names a section that was parsed.

### Web: what is still uncovered, and why
- **Timing-race guards not reached:** `useInterview.ts` lines 169, 215 and 265; `AuthContext.tsx` lines 183 and 187–189; `geminiLiveAdapter.ts` line 165 (a reconnect while paused).
- **Unreachable:** `useInterview.ts` line 35 (the axios 404 arm; the arm before it already handles every error with a response), `Dashboard.tsx` line 39 (the default badge icon; badge ids are fixed), `chart.tsx` line 331 (a guard for a payload that is not an object).
- **Blocked by defects we found but did not fix before the freeze** (listed in [`not-implemented.md`](../not-implemented.md) §4): `ResetPassword.tsx` lines 84–85 (a cleanup that is never called) and `PerformanceGraph.tsx` line 111 (a chart-area click that reads a field Recharts 3 no longer sends).
- **Most remaining branch arms** are `|| 'fallback'` and optional-chaining arms behind disabled buttons or for states the UI never produces.

### Why the project is not at 100% everywhere
Coverage tooling (TS-1) only merged on 2 Dec and the suites that raise coverage merged on 3 Dec, so there was one evening to close gaps. The API reached 100% of statements, functions and lines. The web app reached 98.19% of statements and 99.65% of lines; what remains is the list above. Branch coverage (89.99%) is lower because many fallback arms only matter for states the UI never produces. We chose to report these gaps rather than exclude them.

