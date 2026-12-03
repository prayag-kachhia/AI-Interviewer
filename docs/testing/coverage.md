# API Code Coverage Report (TS-2)

> Measured with Vitest `v5.0.2` using `@vitest/coverage-v8@5.0.2` against `apps/api` on branch `test/ts-2-api-coverage` (merged with `origin/main` at `6e19dae`).  
> Exclusions: `src/generated/**` and `src/__tests__/**`. Four Postgres integration test files (`24` tests gated on `TEST_DATABASE_URL`) were skipped in unit runs; Gemini AI, GitHub HTTP, PDF parsing, and Supabase Auth were mocked cleanly.

## 0. Reproducible Coverage Commands

With `@vitest/coverage-v8` installed (added by TS-1, #347, via `bun run --filter @interview/api test:coverage`), run from `apps/api`:

```bash
# Baseline (excluding the two new TS-2 white-box suites)
bun x vitest run src/ --exclude="src/__tests__/whitebox-*.test.ts" --coverage --coverage.provider=v8 --coverage.exclude="src/generated/**" --coverage.exclude="src/__tests__/**"

# Full TS-2 run (with whitebox-services.test.ts and whitebox-routes-worker.test.ts)
bun x vitest run src/ --coverage --coverage.provider=v8 --coverage.exclude="src/generated/**" --coverage.exclude="src/__tests__/**" --coverage.reporter=text --coverage.reporter=json-summary --coverage.reporter=json
```

*(Until TS-1 merges into `main`, `@vitest/coverage-v8@5.0.2` was loaded externally using Vitest `--coverage.customProviderModule` so `package.json` and `bun.lock` remain untouched in this PR.)*

## 1. Summary (Before vs. After TS-2)

| Scope | Metric | Before (Baseline) | After (TS-2) | Delta |
|---|---|---:|---:|---:|
| **`apps/api/src/` (Core API Source)** | **Statements** | `90.59%` (`2070/2285`) | **`95.01%`** (`2171/2285`) | **`+4.42 pp`** |
| **`apps/api/src/` (Core API Source)** | **Branches** | `82.23%` (`1680/2043`) | **`88.15%`** (`1801/2043`) | **`+5.92 pp`** |
| **`apps/api/src/` (Core API Source)** | **Functions** | `93.31%` (`307/329`) | **`96.35%`** (`317/329`) | **`+3.04 pp`** |
| **`apps/api/src/` (Core API Source)** | **Lines** | `91.11%` (`1988/2182`) | **`95.37%`** (`2081/2182`) | **`+4.26 pp`** |
| `apps/api/src/services/` | Statements / Branch | `91.69%` / `82.57%` | **`95.43%` / `88.60%`** | `+3.74 pp` / `+6.03 pp` |
| Overall (`src/` + `scripts/`) | Statements / Branch | `79.74%` / `75.18%` | **`82.53%` / `79.14%`** | `+2.79 pp` / `+3.96 pp` |
| **Test Suite Counts** | Files / Tests Passed | `34 passed \| 4 skipped` (`859` passed, `24` skipped) | **`36 passed \| 4 skipped` (`901` passed, `24` skipped)** | **`+2` files / `+42` tests** |

## 2. Per-File Coverage (`apps/api/src/`)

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

## 3. New White-Box Test Suites Added

1. [`apps/api/src/__tests__/whitebox-services.test.ts`](../../apps/api/src/__tests__/whitebox-services.test.ts) (`35` unit tests, structured 1-path-per-test where aligned with TS-4):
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

## 4. Remaining Uncovered Runtime Lines (Deliberate Exclusions)

- Real Postgres transaction/SQL integration blocks (`apps/api/src/__tests__/*.integration.test.ts` and `job-queue.test.ts`) require `TEST_DATABASE_URL` and run in DB integration jobs.
- `server.ts` HTTP `app.listen` entrypoint (`import.meta.main`) and real external network SDK calls (`GoogleGenAI`, GitHub API, Supabase Admin/Auth) remain behind unit mocks by design (`AGENTS.md`).
