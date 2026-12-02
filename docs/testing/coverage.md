# API Code Coverage Report (TS-2)

> Measured with Vitest `v5.0.2` using `@vitest/coverage-v8@5.0.2` against `apps/api` on branch `test/ts-2-api-coverage` (base `origin/main` at `e8c7604`).  
> Exclusions: `src/generated/**` and `src/__tests__/**`. Five Postgres integration test files (`21` tests gated on `TEST_DATABASE_URL`) were skipped in unit runs; Gemini AI, GitHub HTTP, PDF parsing, and Supabase Auth were mocked cleanly.

## 1. Summary (Before vs. After TS-2)

| Scope | Metric | Before (Baseline) | After (TS-2) | Delta |
|---|---|---:|---:|---:|
| **`apps/api/src/` (Core API Source)** | **Statements** | `88.64%` (`1576/1778`) | **`95.78%`** (`1703/1778`) | **`+7.14 pp`** |
| **`apps/api/src/` (Core API Source)** | **Branches** | `81.33%` (`1268/1559`) | **`90.06%`** (`1404/1559`) | **`+8.73 pp`** |
| **`apps/api/src/` (Core API Source)** | **Functions** | `89.96%` (`233/259`) | **`95.75%`** (`248/259`) | **`+5.79 pp`** |
| **`apps/api/src/` (Core API Source)** | **Lines** | `89.10%` (`1512/1697`) | **`96.05%`** (`1630/1697`) | **`+6.95 pp`** |
| `apps/api/src/services/` | Statements / Branch | `90.08%` / `81.92%` | **`96.86%` / `91.23%`** | `+6.78 pp` / `+9.31 pp` |
| Overall (`src/` + `scripts/`) | Statements / Branch | `76.85%` / `73.32%` | **`80.93%` / `78.60%`** | `+4.08 pp` / `+5.28 pp` |
| **Test Suite Counts** | Files / Tests Passed | `30 passed \| 5 skipped` (`690` passed, `21` skipped) | **`32 passed \| 5 skipped` (`718` passed, `21` skipped)** | **`+2` files / `+28` tests** |

## 2. Per-File Coverage (`apps/api/src/`)

| File | Before S% | After S% | Before B% | After B% | Before F% | After F% | Before L% | After L% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `src/errors.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/server.ts` | 83.87 | 83.87 | 83.33 | 83.33 | 50.00 | 50.00 | 83.87 | 83.87 |
| `src/worker.ts` | 27.02 | **97.29** | 23.80 | **80.95** | 25.00 | **100.00** | 27.77 | **97.22** |
| `src/data/resources.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/middleware/adminAuth.ts` | 91.66 | 91.66 | 85.71 | 85.71 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/middleware/auth.ts` | 87.23 | 87.23 | 84.00 | 84.00 | 100.00 | 100.00 | 87.23 | 87.23 |
| `src/prompts/resume.prompt.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/admin.ts` | 83.33 | 83.33 | 100.00 | 100.00 | 100.00 | 100.00 | 83.33 | 83.33 |
| `src/routes/auth.ts` | 76.47 | 76.47 | 87.50 | 87.50 | 60.00 | 60.00 | 76.47 | 76.47 |
| `src/routes/feedback.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/insights.ts` | 96.87 | **100.00** | 86.36 | **90.90** | 100.00 | 100.00 | 96.87 | **100.00** |
| `src/routes/me.ts` | 69.23 | **84.61** | 50.00 | **75.00** | 100.00 | 100.00 | 69.23 | **84.61** |
| `src/routes/resume-match.ts` | 100.00 | 100.00 | 83.33 | **91.66** | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/routes/resume.ts` | 83.72 | 83.72 | 76.00 | 76.00 | 100.00 | 100.00 | 83.72 | 83.72 |
| `src/routes/sessions.ts` | 92.40 | **98.73** | 85.00 | **90.00** | 90.90 | **100.00** | 92.40 | **98.73** |
| `src/services/admin.service.ts` | 95.65 | **100.00** | 87.87 | **96.96** | 84.61 | **100.00** | 96.61 | **100.00** |
| `src/services/briefing.service.ts` | 97.14 | 97.14 | 88.00 | 88.00 | 80.00 | 80.00 | 97.14 | 97.14 |
| `src/services/evaluator.service.ts` | 93.10 | **98.27** | 85.41 | **91.66** | 100.00 | 100.00 | 92.59 | **98.14** |
| `src/services/feedback.service.ts` | 98.97 | **100.00** | 90.55 | **96.06** | 100.00 | 100.00 | 98.97 | **100.00** |
| `src/services/gemini.service.ts` | 100.00 | 100.00 | 78.57 | 78.57 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/github.service.ts` | 93.04 | **98.69** | 85.58 | **94.59** | 100.00 | 100.00 | 93.27 | **98.65** |
| `src/services/heuristic.service.ts` | 82.35 | **89.54** | 71.83 | **78.87** | 100.00 | 100.00 | 83.82 | **90.44** |
| `src/services/insights.service.ts` | 88.82 | **94.97** | 65.68 | **83.43** | 87.87 | 87.87 | 90.90 | **96.36** |
| `src/services/interviewer.service.ts` | 66.66 | **100.00** | 61.90 | **92.85** | 66.66 | **100.00** | 68.42 | **100.00** |
| `src/services/job-queue.service.ts` | 79.62 | **100.00** | 83.05 | **100.00** | 75.00 | **100.00** | 79.24 | **100.00** |
| `src/services/job-types.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/pdf.service.ts` | 15.78 | **100.00** | 0.00 | **100.00** | 0.00 | **100.00** | 16.66 | **100.00** |
| `src/services/resume-match.keywords.ts` | 93.63 | **96.81** | 88.28 | **95.31** | 95.23 | 95.23 | 94.07 | **97.36** |
| `src/services/resume-match.service.ts` | 97.67 | 97.67 | 82.60 | **91.30** | 100.00 | 100.00 | 97.43 | 97.43 |
| `src/services/resume-summary.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/retention.service.ts` | 33.33 | **100.00** | 0.00 | **100.00** | 0.00 | **100.00** | 33.33 | **100.00** |
| `src/services/rubrics.ts` | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 | 100.00 |
| `src/services/session.service.ts` | 97.22 | **98.14** | 96.63 | **99.15** | 96.00 | 96.00 | 97.00 | **98.00** |
| `src/services/voice-provider.service.ts` | 86.66 | 86.66 | 80.00 | 80.00 | 100.00 | 100.00 | 86.66 | 86.66 |

> Reference CLI/benchmark scripts (`scripts/bench.ts`, `scripts/cost.ts`, `scripts/evaluate.ts`, `scripts/export-review.ts`, `scripts/latency.ts`) are developer tooling rather than live API runtime code and remained unchanged.

## 3. New White-Box Test Suites Added

1. [`apps/api/src/__tests__/whitebox-services.test.ts`](../../apps/api/src/__tests__/whitebox-services.test.ts) (`21` unit tests):
   - **`pdf.service.ts`**: CRLF/page-marker cleaning, empty text handling, `PDFParse` constructor vs `getText` failure cleanup (`finally { if (parser) ... }`), and `fs.readFileSync` error wrapping.
   - **`retention.service.ts`**: 30-day cutoff computation with explicit and default `now`.
   - **`job-queue.service.ts`**: `enqueueJob`, `calculateRateLimitRetryAt` (future/past/NaN/undefined `resetAt`, backoff & 300s cap), `isTransientError` (HTTP status, `statusCode`, regex codes, non-Error values, keyword matching), `processNextJob` (empty queue, success, rate-limit requeue, transient requeue, permanent failure), and `enqueueDailyRetentionPurge` advisory-lock deduping.
   - **`admin.service.ts`**: unmapped role label fallback (`Custom Ml Engineer`) and falsy role skip in `getPlatformStats`.
   - **`resume-match` & `@interview/contracts`**: `extractJobKeywords` empty/frequency/dedup branches, `scoreKeywordResumeMatch` profile field fallbacks and education/credential branches, placeholder Gemini keys, missing category rejection, non-Error exceptions, and `calculateResumeMatchOverallScore` type/duplicate/missing/unexpected/clamping errors.
   - **`insights.service.ts`**: roadmap validators, legacy format migration, fenced JSON stripping, preservation of legacy completed flags across refreshes, and missing-plan/missing-action `NotFoundError` paths.
   - **`github.service.ts`**: blank login, missing PR/unparseable repo URL skipping, `404`/`410` repo & PR tolerance, `/files` endpoint fallback, invalid worker payload, daily refresh boundary checks, and `triggerGithubAnalysisIfLinked` DB lookup.
   - **`session.service.ts`, `evaluator.service.ts`, `feedback.service.ts`, `interviewer.service.ts`, `heuristic.service.ts`, `errors.ts`**: `validateEndReason`, `addTurn` unique-index conflict retry exhaustion, idempotent `endSession`, strict & non-strict `evaluateTranscript` per-answer validation issues, token usage merging without `nextQuestion` / `evaluator`, missing `sessionId` worker guard, `callGemini` next-question timeout/error branches, heuristic `Projects` parsing, and `AppError`/`getUserResourceOr404`.
2. [`apps/api/src/__tests__/whitebox-routes-worker.test.ts`](../../apps/api/src/__tests__/whitebox-routes-worker.test.ts) (`7` tests):
   - **`worker.ts`**: `handleJob` (`retention.purge`, unknown job type), `runWorker` loop error tolerance, job-type logging branches, and `AbortSignal` termination.
   - **`routes/me.ts`, `routes/insights.ts`, `routes/resume-match.ts`, `routes/sessions.ts`**: `404` missing user export, `404` missing insights plan / `400` invalid progress input, stringified `ResumeMatch` formatting / `400` empty JD, `/roles` listing, and `400` validation errors on session creation & turn submission.
   - **`middleware/adminAuth.ts`**: `adminOnly` error-forwarding path.

## 4. Remaining Uncovered Runtime Lines (Deliberate Exclusions)

- Real Postgres transaction/SQL integration blocks (`apps/api/src/__tests__/*.integration.test.ts` and `job-queue.test.ts`) require `TEST_DATABASE_URL` and run in DB integration jobs.
- `server.ts` HTTP `app.listen` entrypoint (`import.meta.main`) and real external network SDK calls (`GoogleGenAI`, GitHub API, Supabase Admin/Auth) remain behind unit mocks by design (`AGENTS.md`).
