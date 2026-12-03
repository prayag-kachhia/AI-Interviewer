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

Checked the repository for D-4 deliverables ([docs/final-sprints.md](../final-sprints.md) §5a: `docs/test-plan.md` and `docs/test-report.md`). Neither file exists on branch `feat/ts1-code-coverage` yet, so D-4 was left untouched to avoid creating or overwriting unrelated deliverable work. When D-4 is authored, it can cite or incorporate the package and file-level percentages from this document.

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
