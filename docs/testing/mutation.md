# Mutation Testing Tooling & Report (TS-5, #351)

This document records the StrykerJS mutation testing setup, configuration choices, baseline ("before") and post-test ("after") mutation scores, concrete surviving-mutant examples, and remaining survivors for `@interview/api`.

## Tooling & Configuration

- **Packages**: `@stryker-mutator/core@^10.1.1` and `@stryker-mutator/vitest-runner@^10.1.1` installed as `devDependencies` in [apps/api/package.json](../../apps/api/package.json) (lockfile updated in [bun.lock](../../bun.lock)).
- **Configuration**: [apps/api/stryker.config.mjs](../../apps/api/stryker.config.mjs)
  - `plugins: [import.meta.resolve('@stryker-mutator/vitest-runner')]` — resolves the sibling Vitest runner explicitly because Bun installs packages inside `node_modules/.bun/`.
  - `coverageAnalysis: 'perTest'` and `ignoreStatic: true` — scopes each mutant to the exact Vitest tests that execute it and skips module-load static initializers (such as keyword dictionaries and stopword sets) so full runs finish in under 5 minutes instead of timing out over ~442 static constants.
  - `vitest: { dir: 'src', pool: 'forks' }` and `concurrency: 8` — uses Vitest's `forks` worker pool for process stability alongside 8 concurrent Stryker sandboxes.
  - `testFiles: ['src/__tests__/!(security).test.ts']` — includes 39 of the 40 test files while excluding `security.test.ts`, which resolves `../../firebase.json` relative to `process.cwd()` and therefore fails inside Stryker's `.stryker-tmp/sandbox-*` directory (`security.test.ts` continues to run normally in `bun run test` and CI).
- **Mutated Targets (`mutate`)**:
  - [apps/api/src/services/job-queue.service.ts](../../apps/api/src/services/job-queue.service.ts) — Postgres job claiming/requeuing, spending-cap vs. rate-limit classification, and exponential retry backoff.
  - [apps/api/src/services/session.service.ts](../../apps/api/src/services/session.service.ts) — role/end-reason validation, typed-mode AI turn guards, score aggregation, and monotonic/retry turn persistence.
  - [apps/api/src/services/evaluator.service.ts](../../apps/api/src/services/evaluator.service.ts) — delimited evaluation prompt building, Gemini schema construction, timeout cleanup, and strict/non-strict feedback validation.
  - [apps/api/src/services/resume-match.keywords.ts](../../apps/api/src/services/resume-match.keywords.ts) — boundary-aware skill regexes, keyword extraction, profile normalization, and category scoring/advice thresholds.
- **Manual-Only Execution & Gitignore**:
  - Root script `test:mutation` in [package.json](../../package.json) delegates to `bun run --filter @interview/api test:mutation` (`stryker run` in `apps/api`). It is **run by hand only** and intentionally omitted from [.github/workflows/ci.yml](../../.github/workflows/ci.yml) because running 1,618 mutants takes ~4.5 minutes.
  - Root [.gitignore](../../.gitignore) ignores `.stryker-tmp/`, `reports/`, and `stryker.log` (`cleanTempDir: 'always'` also cleans temporary sandboxes after completion).

## Reproduction Command & Environment

- **Date**: `2026-12-03`
- **Base commit**: `67c18aa` (`origin/main`) on branch `test/ts-5-mutation-testing`
- **Exact command** (from repository root):

```bash
bun run test:mutation
```

- **Environment notes**: Executed locally outside the restricted network/loopback sandbox (Vitest + Supertest tests bind `127.0.0.1` loopback sockets) with `TEST_DATABASE_URL` unset (Postgres-only integration suites are auto-skipped in both before and after runs; unit and mocked-Prisma suites run in full). Stryker writes the detailed HTML and JSON reports to gitignored `apps/api/reports/mutation/mutation.html` and `apps/api/reports/mutation/mutation.json`.

## Mutation Score Summary (Before vs. After)

New targeted mutant-killing tests were added in [apps/api/src/__tests__/mutation-testing.test.ts](../../apps/api/src/__tests__/mutation-testing.test.ts) (`18` tests, raising the Stryker dry-run suite from `733` tests to `751` tests). Across all 4 files, **2,060** mutants were instrumented, **442** static mutants were ignored (`ignoreStatic: true`), and **1,618** active mutants were tested (~4m 53s before, ~4m 33s after).

### Before Adding New Tests (`733` tests)

| File | Killed | Survived | Timed out | No coverage | Ignored (static) | Mutation Score (Total) | Mutation Score (Covered) |
|---|---|---|---|---|---|---|---|
| `src/services/evaluator.service.ts` | 228 | 98 | 1 | 23 | 3 | **65.43%** | 70.03% |
| `src/services/job-queue.service.ts` | 251 | 104 | 0 | 44 | 29 | **62.91%** | 70.70% |
| `src/services/resume-match.keywords.ts` | 112 | 327 | 0 | 43 | 409 | **23.24%** | 25.51% |
| `src/services/session.service.ts` | 332 | 42 | 1 | 12 | 1 | **86.05%** | 88.80% |
| **All files** | **923** | **571** | **2** | **122** | **442** | **57.17%** | **61.83%** |

### After Adding New Tests (`751` tests)

| File | Killed | Survived | Timed out | No coverage | Ignored (static) | Mutation Score (Total) | Mutation Score (Covered) | Delta (Total) |
|---|---|---|---|---|---|---|---|---|
| `src/services/evaluator.service.ts` | 318 | 31 | 1 | 0 | 3 | **91.14%** | 91.14% | **+25.71 pp** |
| `src/services/job-queue.service.ts` | 340 | 58 | 0 | 1 | 29 | **85.21%** | 85.43% | **+22.30 pp** |
| `src/services/resume-match.keywords.ts` | 397 | 85 | 0 | 0 | 409 | **82.37%** | 82.37% | **+59.13 pp** |
| `src/services/session.service.ts` | 376 | 9 | 1 | 1 | 1 | **97.42%** | 97.67% | **+11.37 pp** |
| **All files** | **1431** | **183** | **2** | **2** | **442** | **88.57%** | **88.68%** | **+31.40 pp** |

## Examples of Surviving Mutants Caught & Fixed

Each example below is an actual bug Stryker planted against `origin/main` (`67c18aa`) that passed all 733 baseline tests before `mutation-testing.test.ts` was added:

1. **Off-by-one boundary on monotonic turn timestamps** ([session.service.ts:281](../../apps/api/src/services/session.service.ts#L281))
   - **Planted mutant (`EqualityOperator`)**: `if (elapsedSec < lastTurn.timestampSec)` -> `if (elapsedSec <= lastTurn.timestampSec)`
   - **Bug introduced**: Emits false `[transcript-integrity] Turn timestamp out of order` warnings whenever two turns happen within the same second (`elapsedSec === lastTurn.timestampSec`).
   - **Why baseline missed it**: Existing turn tests checked normal ordering with advancing clocks or strictly backward timestamps, never exact equality on `elapsedSec === lastTurn.timestampSec`.
   - **Test added**: Pinned fake timers to `10s` after `startedAt` with `lastTurn.timestampSec = 10` and asserted `console.warn` is not called.

2. **Unique-index conflict retry condition weakened** ([session.service.ts:304-305](../../apps/api/src/services/session.service.ts#L304-L305))
   - **Planted mutant (`LogicalOperator`)**: `error?.code === 'P2002' || (Array.isArray(error?.meta?.target) && ...)` -> `error?.code === 'P2002' && ...`
   - **Bug introduced**: Drops concurrent turn-index retries whenever Prisma throws a `P2002` error without `meta.target` populated, or whenever only `meta.target` contains `'turnIndex'`.
   - **Why baseline missed it**: Existing tests only mocked full `{ code: 'P2002', meta: { target: ['turnIndex'] } }` errors, so replacing `||` with `&&` kept both parts satisfied.
   - **Test added**: Verified separate retries for `{ code: 'P2002' }` alone and `{ meta: { target: ['turnIndex'] } }` alone, plus immediate rethrow for unrelated errors (`Error` and `null`).

3. **Non-429 errors misclassified as monthly spending-cap errors** ([job-queue.service.ts:272-274](../../apps/api/src/services/job-queue.service.ts#L272-L274))
   - **Planted mutant (`BlockStatement` / `ConditionalExpression`)**: `if (typeof status === 'number' && status !== 429) { return false; }` -> `{}` / `if (false)`
   - **Bug introduced**: Any `400` or `500` HTTP error whose message mentions `"monthly spending cap exceeded"` is falsely treated as a `429`/provider billing-cap condition in `isMonthlySpendingCapError` instead of being ignored cleanly by the status guard.
   - **Why baseline missed it**: Baseline tests checked ordinary `429` rate limits and generic `503`/`404` failures, never a non-`429` numeric status paired with spending-cap wording.
   - **Test added**: Asserted `isMonthlySpendingCapError` returns `false` for both `{ status: 400, message: 'monthly spending cap exceeded' }` and `{ statusCode: 500, message: 'monthly spending cap exceeded' }`.

4. **Leaked timeout handle after successful transcript evaluation** ([evaluator.service.ts:297](../../apps/api/src/services/evaluator.service.ts#L297))
   - **Planted mutant (`ArrowFunction`)**: `.finally(() => clearTimeout(timer))` -> `.finally(() => undefined)`
   - **Bug introduced**: Never cancels the evaluation timeout timer after Gemini resolves, leaving dangling timer handles active until the timeout duration elapses.
   - **Why baseline missed it**: Evaluator tests verified returned scores and rejection paths, without spying on `globalThis.clearTimeout`.
   - **Test added**: Spied on `globalThis.clearTimeout` around a valid `evaluateTranscript(...)` call and asserted cleanup is called.

5. **Unanchored prefix check in symbol-safe skill regex builder** ([resume-match.keywords.ts:100](../../apps/api/src/services/resume-match.keywords.ts#L100))
   - **Planted mutant (`Regex`)**: `/^[a-zA-Z0-9]/.test(trimmed)` -> `/[a-zA-Z0-9]/.test(trimmed)`
   - **Bug introduced**: For dot-prefixed skills like `.NET`, the unanchored regex matches `'N'` inside `.NET` and selects the alphanumeric word prefix `(?:^|[^a-zA-Z0-9])` instead of the whitespace/delimiter prefix `(?:^|[\s,;(\[])`. That causes `createSkillRegex('.NET')` to falsely match `'C#/.NET'` across `'/'`.
   - **Why baseline missed it**: Existing tests only matched standard alphanumeric names or standalone `.NET` with surrounding spaces.
   - **Test added**: Verified `createSkillRegex('.NET').test('C#/.NET')` is `false` and `createSkillRegex('.NET').test('Uses x.NET Core')` is `false` while `createSkillRegex('.NET').test('Uses .NET Core')` is `true`.

## Remaining Survivors & Unaddressed Mutants

After adding `mutation-testing.test.ts`, overall score rose from **57.17%** to **88.57%** and uncovered mutants dropped from **122** to **2**:

- **2 remaining `NoCoverage` mutants**:
  - [job-queue.service.ts:155](../../apps/api/src/services/job-queue.service.ts#L155): Empty `catch { return null; }` inside `tryParseJsonRecord(raw)` when an error's `message`/`body` starts with `'{'` but is invalid JSON.
  - [session.service.ts:314](../../apps/api/src/services/session.service.ts#L314): Defensive post-loop `throw new Error('Failed to record turn after retrying on unique-index conflict')` message literal, unreachable because `MAX_RETRIES - 1` rethrows inside the `catch` block on the final attempt.
- **183 remaining `Survived` mutants**: Mostly concentrated in `resume-match.keywords.ts` (`85`) and `job-queue.service.ts` (`58`) — largely redundant defensive checks/TypeScript narrowing (`if (rec)`, `typeof val === 'string'`, fallback empty strings in `normalizeProfile` unused by scoring, and individual keys in `stringKeys`), boundary `>=` vs `>` comparisons where exact threshold values share adjacent branches, and regex quantifier nuances (`\s+` vs `\s` in `evaluator.service.ts` / `formatMonthlySpendingCapErrorMessage`). None of these were relaxed or masked, and static constant tables (`442` mutants) remain intentionally excluded via `ignoreStatic: true`.
