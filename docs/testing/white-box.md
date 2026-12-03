# White-Box Test Design Document (TS-4)

> **Scope:** Basis-path white-box analysis, control-flow graphs (CFGs), cyclomatic complexity ($V(G) = E - N + 2 = P + 1$), independent path mappings, and measured statement/branch coverage with the TS-2 and TS-4 white-box suites on top of `origin/main` `fe2c460`, which includes the #405 changes to `addTurn` and `endSession`.  
> **Measurement Tool:** Vitest `v5.0.2` + `@vitest/coverage-v8@5.0.2` (external `@interview/contracts` measured with `--coverage.allowExternal=true`).

## 0. Reproducible Coverage Commands

Run from `apps/api` (also wired as `bun run --filter @interview/api test:coverage` from the repo root via TS-1 `#399`):

```bash
# 1. Core API services coverage (Functions 1–5)
bun x vitest run src/ --coverage --coverage.provider=v8 --coverage.exclude="src/generated/**" --coverage.exclude="src/__tests__/**" --coverage.reporter=text --coverage.reporter=json-summary --coverage.reporter=json

# 2. Shared @interview/contracts coverage (Function 6: calculateResumeMatchOverallScore)
bun x vitest run src/__tests__/whitebox-services.test.ts src/__tests__/resume-match.test.ts src/__tests__/contracts.test.ts --coverage --coverage.provider=v8 --coverage.allowExternal=true --coverage.include="**/packages/contracts/src/index.ts" --coverage.reporter=text --coverage.reporter=json
```

Per-function statement and branch counts below are sliced directly from the generated V8 `coverage/coverage-final.json`: the `statementMap` and `branchMap` entries that start inside each function, from its declaration line to its closing brace as `fnMap` gives them, with each branch arm counted once. Command 2 rewrites `coverage/coverage-final.json`, so slice functions 1–5 before running it. On this branch command 1 ran `43` test files (`39` passed, `4` skipped; `966` tests passed, `26` skipped) and command 2 ran `3` files (`83` tests passed).

---

## Summary Matrix

| # | Function | Location | $V(G)$ | Basis Paths | Statements Covered | Branches Covered |
|---|---|---|---:|---:|---:|---:|
| 1 | `isTransientError` | `apps/api/src/services/job-queue.service.ts:356-380` | 5 | 5 | `100.00%` (`11/11`) | `100.00%` (`19/19`) |
| 2 | `calculateRateLimitRetryAt` | `apps/api/src/services/job-queue.service.ts:334-345` | 2 | 2 | `100.00%` (`4/4`) | `100.00%` (`6/6`) |
| 3 | `endSession` | `apps/api/src/services/session.service.ts:449-500` | 6 | 6 | `100.00%` (`12/12`) | `100.00%` (`12/12`) |
| 4 | `addTurn` | `apps/api/src/services/session.service.ts:365-442` | 14 | 14 (13 feasible) | `100.00%` (`25/25`)* | `100.00%` (`27/27`) |
| 5 | `evaluateTranscript` (result validation) | `apps/api/src/services/evaluator.service.ts:307-452` (CFG: `L324-L446`) | 23 | 23 | `100.00%` (`73/73`) | `100.00%` (`66/66`) |
| 6 | `calculateResumeMatchOverallScore` | `packages/contracts/src/index.ts:449-511` | 9 | 9 | `100.00%` (`30/30`) | `100.00%` (`17/17`) |

\* In `addTurn`, line 440 (`throw new Error('Failed to record turn after retrying on unique-index conflict')`) cannot run: on the final iteration (`attempt === MAX_RETRIES - 1`) the catch block rethrows the Prisma error on line 436 instead of continuing, so the loop never exits normally. It is the infeasible path P10 in section 4, so no test can cover it. On 3 Dec it was marked with a one-line `/* v8 ignore next */` hint that explains why (listed in [coverage.md](coverage.md)), and the measurement now counts `25/25` statements; before the hint it was `25/26` (`96.15%`). All `27/27` branch arms are covered.

---

## 1. `isTransientError`

- **Source:** [`apps/api/src/services/job-queue.service.ts`](../../apps/api/src/services/job-queue.service.ts#L356-L380)
- **Measured Coverage:** Statements `11/11` (`100.00%`), Branches `19/19` (`100.00%`) *(V8 includes compound boolean short-circuits for `?.`, `??`, `429 || 500..599`, regex, and the 8 `.includes()` checks)*

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (err)"]) --> D1{"D1: isMonthlySpendingCapError(err)"}
  D1 -- "True" --> R0["return false"]
  R0 --> Exit(["Exit"])
  D1 -- "False" --> S1["rec = getRecord(err); status = rec?.status ?? rec?.statusCode"]
  S1 --> D2{"D2: typeof status === 'number'"}
  D2 -- "True" --> R1["return status === 429 || (status >= 500 && status <= 599)"]
  R1 --> Exit
  D2 -- "False" --> S2["msg = getErrorMessage(err)"]
  S2 --> D3{"D3: /\\b(429|5\\d{2})\\b/.test(msg)"}
  D3 -- "True" --> R2["return true"]
  R2 --> Exit
  D3 -- "False" --> D4{"D4: lower has timeout/aborted/econn*/quota keyword"}
  D4 -- "True" --> R3["return true"]
  D4 -- "False" --> R4["return false"]
  R3 --> Exit
  R4 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `13`, Edges ($E$) = `16`, Predicate nodes ($P$) = `4` (`D1`, `D2`, `D3`, `D4`)
- $V(G) = E - N + 2 = 16 - 13 + 2 = 5$
- $V(G) = P + 1 = 4 + 1 = 5$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> D1(T) -> R0 -> Exit` | Monthly spending-cap `429` / `SPEND_CAP_EXCEEDED` error returns `false` immediately | `job-queue.test.ts` → `detects Gemini API JSON 429 monthly spending-cap errors and excludes them from transient/rate-limit retry` |
| **P2** | `Start -> D1(F) -> S1 -> D2(T) -> R1 -> Exit` | Numeric status returns `true` (`429`, `500`, `599`) or `false` (`400`, `600`) | `whitebox-services.test.ts` → `isTransientError: classifies numeric HTTP status and statusCode (TS-4 P1)` & `github.test.ts` → `requeues job on temporary Supabase admin API failure (status 503)` |
| **P3** | `Start -> D1(F) -> S1 -> D2(F) -> S2 -> D3(T) -> R2 -> Exit` | `Error` message or non-Error string matching `/\b(429|5\d{2})\b/` returns `true` | `whitebox-services.test.ts` → `isTransientError: classifies non-Error string values via regex status codes (TS-4 P2)`, `feedback.test.ts` → `identifies HTTP 429 as transient` & `identifies HTTP 5xx (500–599) as transient, but not arbitrary codes > 599` |
| **P4** | `Start -> D1(F) -> S1 -> D2(F) -> S2 -> D3(F) -> D4(T) -> R3 -> Exit` | `Error` matching transient keywords (`timed out`, `timeout`, `aborted`, `econnreset`, `econnrefused`, `resource_exhausted`, `unavailable`, `deadline_exceeded`) returns `true` | `whitebox-services.test.ts` → `isTransientError: classifies Error messages containing transient network/timeout keywords (TS-4 P4)` |
| **P5** | `Start -> D1(F) -> S1 -> D2(F) -> S2 -> D3(F) -> D4(F) -> R4 -> Exit` | Permanent error (`Invalid JSON schema`, `code 5000`) returns `false` | `whitebox-services.test.ts` → `isTransientError: returns false for permanent Error messages (TS-4 P5)` |

---

## 2. `calculateRateLimitRetryAt`

- **Source:** [`apps/api/src/services/job-queue.service.ts`](../../apps/api/src/services/job-queue.service.ts#L334-L345)
- **Measured Coverage:** Statements `4/4` (`100.00%`), Branches `6/6` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (resetAt, attempts, now)"]) --> S1["nowMs = now.getTime()"]
  S1 --> D1{"D1: valid Date resetAt and resetAt.getTime() > nowMs"}
  D1 -- "True" --> R1["return resetAt"]
  R1 --> Exit(["Exit"])
  D1 -- "False" --> S2["return calculateTransientRetryAt(attempts, now)"]
  S2 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `6`, Edges ($E$) = `6`, Predicate nodes ($P$) = `1` (`D1`)
- $V(G) = E - N + 2 = 6 - 6 + 2 = 2$
- $V(G) = P + 1 = 1 + 1 = 2$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> S1 -> D1(T) -> R1 -> Exit` | Returns future `resetAt` timestamp verbatim | `whitebox-services.test.ts` → `calculateRateLimitRetryAt: returns future resetAt timestamp verbatim (TS-4 P1)` & `github.test.ts` → `uses valid future resetAt when provided` |
| **P2** | `Start -> S1 -> D1(F) -> S2 -> Exit` | Falls back to bounded exponential backoff via `calculateTransientRetryAt` (`30s`, `60s`, `120s`, capped at `300s`) when `resetAt` is `undefined`, invalid `Date`, or in the past | `whitebox-services.test.ts` → `calculateRateLimitRetryAt: computes bounded exponential backoff for past/invalid/undefined resetAt and default now (TS-4 P2)` & `github.test.ts` → `falls back to bounded exponential backoff when resetAt is absent, invalid, or in the past` |

---

## 3. `endSession`

- **Source:** [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts#L449-L500)
- **Measured Coverage:** Statements `12/12` (`100.00%`), Branches `12/12` (`100.00%`)

Since #405, `endSession` ends the session with a conditional `updateMany` (`status: 'LIVE'` to `'ENDED'`) inside one `$transaction`, so when two requests race only the one whose update matches the row enqueues the `session.ended` job. The `??` fallbacks that decide which object is returned are drawn as decisions (`D4`, `D5`). `endReason ?? null` only picks the value that gets stored, so it is not drawn, but both of its arms count in the measured branches.

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (sessionId, userId, endReason)"]) --> D1{"D1: getOwnedSession finds an owned session"}
  D1 -- "False" --> Err404["throw NotFoundError (404)"]
  Err404 --> Exit(["Exit"])
  D1 -- "True" --> D2{"D2: session.status === 'ENDED'"}
  D2 -- "True" --> R1["return session (idempotent, no $transaction)"]
  R1 --> Exit
  D2 -- "False" --> S1["endedAt = new Date(); $transaction: tx.session.updateMany where status is LIVE"]
  S1 --> D3{"D3: updateResult.count === 0"}
  D3 -- "True" --> S2["currentSession = tx.session.findFirst(id, userId)"]
  S2 --> D4{"D4: currentSession found"}
  D4 -- "True" --> R2["return currentSession"]
  D4 -- "False" --> R3["return pre-read session"]
  R2 --> Exit
  R3 --> Exit
  D3 -- "False" --> S3["tx.job.create(session.ended, pending); updatedSession = tx.session.findFirst(id, userId)"]
  S3 --> D5{"D5: updatedSession found"}
  D5 -- "True" --> R4["return updatedSession"]
  D5 -- "False" --> R5["return ENDED copy of session (endedAt, endReason ?? null)"]
  R4 --> Exit
  R5 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `16`, Edges ($E$) = `20`, Predicate nodes ($P$) = `5` (`D1`–`D5`)
- $V(G) = E - N + 2 = 20 - 16 + 2 = 6$
- $V(G) = P + 1 = 5 + 1 = 6$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> D1(F) -> Err404 -> Exit` | Throws `NotFoundError` (`404`) for a missing session or another user's session; no `$transaction` | `session.test.ts` → `returns 404 when ending another user's session` |
| **P2** | `Start -> D1(T) -> D2(T) -> R1 -> Exit` | Already `ENDED`: returns it as is, with no `$transaction` and no second job | `whitebox-services.test.ts` → `endSession: returns idempotently without $transaction when already ENDED (TS-4 P2)` & `session.test.ts` → `TEST 12: handles duplicate end-session requests idempotently without creating duplicate jobs` |
| **P3** | `Start -> D1(T) -> D2(F) -> S1 -> D3(F) -> S3 -> D5(T) -> R4 -> Exit` | The update matches (`count === 1`): one pending `session.ended` job is created and the re-read `ENDED` row is returned (with `endReason` or `null`) | `session.test.ts` → `TEST 9: changes session status to ENDED and sets endedAt`, `TEST 10: creates a session.ended job with pending status when ending a session`, `accepts a valid endReason and records it on the session (K-10, FR-19)`, `allows candidate to decline giving an endReason and stores null (K-10, FR-19)` |
| **P4** | `Start -> D1(T) -> D2(F) -> S1 -> D3(T) -> S2 -> D4(T) -> R2 -> Exit` | Lost race: another request ended the session after the read, so the update matches nothing; returns the row as the other request left it, with no job | `whitebox-services.test.ts` → `endSession: returns the re-read row without a job when a concurrent request ended it first (TS-4 P4)` |
| **P5** | `Start -> D1(T) -> D2(F) -> S1 -> D3(T) -> S2 -> D4(F) -> R3 -> Exit` | Lost race and the row is gone when re-read: returns the session read at the start, with no job | `whitebox-services.test.ts` → `endSession: falls back to the pre-read session when the lost-race re-read finds no row (TS-4 P5)` |
| **P6** | `Start -> D1(T) -> D2(F) -> S1 -> D3(F) -> S3 -> D5(F) -> R5 -> Exit` | The update matches and the job is created, but the re-read finds no row: returns an `ENDED` copy of the pre-read session with `endedAt` and `endReason` (or `null` when none is given) | `whitebox-services.test.ts` → `endSession: builds the ENDED session when the post-update re-read finds no row (TS-4 P6)` |

---

## 4. `addTurn` (Row Lock, Session State, Typed-Mode Integrity & Concurrency Retry)

- **Source:** [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts#L365-L442)
- **Measured Coverage:** Statements `25/25` (`100.00%`; the unreachable line 440 is excluded by a documented ignore hint, see P10), Branches `27/27` (`100.00%`)
- **Helpers it calls** (same file, same run): `lockOwnedSessionForTurn` (`L318-L344`) Statements `8/8`, Branches `6/6`; `runInTurnTransaction` (`L346-L353`) Statements `4/4`, Branches `2/2`; `assertSessionActive` (`L99-L110`) Statements `4/4`, Branches `6/6`

Since #405, `addTurn` checks the text length and then does everything else inside `prisma.$transaction` (`runInTurnTransaction`). It locks the session row with `SELECT ... FOR UPDATE` (`lockOwnedSessionForTurn`, which falls back to `findFirst` on a client without `$queryRaw`), so a turn cannot be written after `endSession` or the expiry sweep has ended the session. The outcomes of the two helpers that can throw are drawn as decisions: no owned row (`D2`, `NotFoundError`), not `LIVE` (`D3`, `SessionEndedError`) and past the time limit (`D4`, `SessionExpiredError`). The transaction and `$queryRaw` fallbacks inside the helpers do not change what `addTurn` does, so they stay inside the `D2` node; their arms are covered (helper figures above). `latencyMs ?? null` only picks the stored value, so it is not drawn either; its arms are in the branch count.

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (sessionId, userId, speaker, text, latencyMs, options)"]) --> D1{"D1: text.length > 4000"}
  D1 -- "True" --> ErrLen["throw TurnTextTooLongError (400)"]
  ErrLen --> Exit(["Exit"])
  D1 -- "False" --> D2{"D2: in $transaction, lockOwnedSessionForTurn (SELECT ... FOR UPDATE) finds owned row"}
  D2 -- "False" --> Err404["throw NotFoundError (404)"]
  Err404 --> Exit
  D2 -- "True" --> D3{"D3: assertSessionActive: session.status === 'LIVE'"}
  D3 -- "False" --> ErrEnd["throw SessionEndedError (409)"]
  ErrEnd --> Exit
  D3 -- "True" --> D4{"D4: assertSessionActive: within max duration + grace period"}
  D4 -- "False" --> ErrExp["throw SessionExpiredError (409)"]
  ErrExp --> Exit
  D4 -- "True" --> D5{"D5: options.fromClient && session.mode === 'typed' && speaker === 'AI'"}
  D5 -- "True" --> ErrTyped["throw TypedAiTurnError (400)"]
  ErrTyped --> Exit
  D5 -- "False" --> D6{"D6: session.startedAt instanceof Date"}
  D6 -- "True" --> S1["startedAtMs = startedAt.getTime()"]
  D6 -- "False" --> S2["startedAtMs = Date.parse(String(startedAt))"]
  S1 --> D7{"D7: Number.isFinite(startedAtMs)"}
  S2 --> D7
  D7 -- "True" --> S3["elapsedSec = max(0, (now - startedAtMs) / 1000)"]
  D7 -- "False" --> S4["elapsedSec = 0"]
  S3 --> S5["lastTurn = tx.turn.findFirst(highest turnIndex)"]
  S4 --> S5
  S5 --> D8{"D8: lastTurn exists"}
  D8 -- "False" --> S6["attempt = 0"]
  D8 -- "True" --> D9{"D9: lastTurn.speaker === speaker"}
  D9 -- "True" --> W1["console.warn non-alternating speaker"]
  W1 --> D10{"D10: elapsedSec < lastTurn.timestampSec"}
  D9 -- "False" --> D10
  D10 -- "True" --> W2["console.warn out-of-order timestamp"]
  W2 --> S6
  D10 -- "False" --> S6
  S6 --> D11{"D11: attempt < 3"}
  D11 -- "False" --> ErrEx["throw retry-exhaustion Error (line 440, infeasible)"]
  ErrEx --> Exit
  D11 -- "True" --> D12{"D12: tx.turn.count and tx.turn.create succeed"}
  D12 -- "True" --> RetT["return created Turn (turnIndex = count + 1)"]
  RetT --> Exit
  D12 -- "False" --> D13{"D13: isUniqueIndexConflict && attempt < 2"}
  D13 -- "True" --> S7["attempt++"]
  S7 --> D11
  D13 -- "False" --> ErrTh["rethrow error"]
  ErrTh --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `32`, Edges ($E$) = `44`, Predicate nodes ($P$) = `13` (`D1`–`D13`)
- $V(G) = E - N + 2 = 44 - 32 + 2 = 14$
- $V(G) = P + 1 = 13 + 1 = 14$

### Independent Paths & Test Mapping

P4 is the baseline path; every other path changes one or two of its decisions. P1–P10 keep the numbers they had in the previous revision of this analysis, and P11–P14 are new in this revision.

| Path | Condition / Decisions Exercised | Exact Test Covering Path |
|---|---|---|
| **P1** | `D1(T)`: turn text over `4,000` characters is rejected before the transaction opens | `whitebox-services.test.ts` → `addTurn: rejects turn text exceeding 4000 characters (TS-4 P1)` & `transcript-integrity.test.ts` → `rejects turn text exceeding 4,000 characters with TurnTextTooLongError in service` |
| **P2** | `D1(F), D2(T), D3(F)`: the locked row is already `ENDED`, so `SessionEndedError` (`409`) | `whitebox-services.test.ts` → `addTurn: rejects turns when session is already ENDED (TS-4 P2)`, `transcript-integrity.test.ts` → `rejects turns for ENDED sessions with SessionEndedError (HTTP 409)` & `session-lifecycle.test.ts` → `prevents addTurn from inserting a turn if another transaction ended the session before lock acquisition` |
| **P3** | `D3(T), D4(T), D5(T)`: client-submitted `'AI'` turn in `'typed'` mode is rejected with `TypedAiTurnError` (`FX-15` / `#378`) | `whitebox-services.test.ts` → `addTurn: rejects client-submitted AI turns in typed mode (TS-4 P3 / FX-15)` & `transcript-integrity.test.ts` → `rejects client-submitted AI turns in typed mode while still allowing internal server AI turns (FX-15)` |
| **P4** | `D1(F), D2(T), D3(T), D4(T), D5(F), D6(T), D7(T), D8(F), D11(T), D12(T)`: first turn of a live session (`startedAt` is a `Date`, no earlier turn) is stored | `session.test.ts` → `TEST 5: stores a turn for the authenticated user's own live session` & `transcript-integrity.test.ts` → `accepts turn text up to 4,000 characters` |
| **P5** | `D8(T), D9(F), D10(F)`: alternating speakers with a later timestamp, no warning | `transcript-integrity.test.ts` → `does not log warnings on normal alternating turns with monotonic timestamps` |
| **P6** | `D8(T), D9(T), D10(F)`: same speaker twice logs a warning and still stores the turn | `transcript-integrity.test.ts` → `logs a warning when speakers do not alternate, but stores the turn successfully` |
| **P7** | `D8(T), D9(F), D10(T)`: clock or network jitter (`elapsedSec < lastTurn.timestampSec`) logs a warning and still stores the turn | `transcript-integrity.test.ts` → `logs a warning when timestamps are non-monotonic due to packet jitter, but stores the turn` |
| **P8** | `D11(T), D12(F), D13(T) -> D11(T), D12(T)`: a `P2002` conflict is retried and the next attempt succeeds | `transcript-integrity.test.ts` → `retries when a unique constraint conflict (P2002) occurs and succeeds on the next attempt` |
| **P9** | `D12(F), D13(T)` twice, then `D12(F), D13(F)`: the conflict persists for all 3 attempts (`meta.target` or `P2002`) and the error is rethrown | `whitebox-services.test.ts` → `addTurn: rethrows after 3 consecutive unique-index conflict attempts (TS-4 P9)` & `transcript-integrity.test.ts` → `throws when max retries are exhausted under persistent conflicts` |
| **P10** | `D11(F) -> ErrEx -> Exit`: the loop ends without returning (line 440) | **Infeasible.** Every iteration returns the turn, `continue`s, or throws. On the last attempt (`attempt === 2`) `D13` is false, so the error is rethrown (line 436) before `D11` is tested again. No input reaches line 440 without changing `session.service.ts`; it is the one uncovered statement (`25/26`). |
| **P11** | `D1(F), D2(F)`: the row lock finds no session for this user, so `NotFoundError` (`404`) | `whitebox-services.test.ts` → `addTurn: throws NotFoundError when the FOR UPDATE lock finds no owned session row (TS-4 P11)` & `session.test.ts` → `TEST 6: rejects posting turns or fetching another user's session with 404` |
| **P12** | `D3(T), D4(F)`: the session is `LIVE` but past its time limit (15 + 5 minutes by default), so `SessionExpiredError` (`409`) | `whitebox-services.test.ts` → `addTurn: rejects turns past the session time limit with SessionExpiredError (TS-4 P12)` & `session-lifecycle.test.ts` → `rejects POST /turns, POST /next-question, and POST /voice-token with 409 for expired LIVE sessions` |
| **P13** | `D6(F), D7(T)`: the raw row's `startedAt` is an ISO string, so the elapsed time is parsed from it | `whitebox-services.test.ts` → `addTurn: computes elapsed time from an ISO-string startedAt in the locked row (TS-4 P13)` |
| **P14** | `D6(F), D7(F)`: the row has no `startedAt`, so `elapsedSec` falls back to `0` | `whitebox-services.test.ts` → `addTurn: falls back to elapsedSec 0 when the locked row has no startedAt (TS-4 P14)`. Reachable only under test: `assertSessionActive` lets a missing `startedAt` through when `NODE_ENV=test` or `VITEST` is set, and throws `SessionExpiredError` everywhere else. |

---

## 5. `evaluateTranscript` (Evaluator Result & Per-Answer Validation)

- **Source:** [`apps/api/src/services/evaluator.service.ts`](../../apps/api/src/services/evaluator.service.ts#L307-L452) (the CFG below covers the result-validation block, `L324-L446`)
- **Measured Coverage:** Whole function (`L307-L452`): Statements `73/73` (`100.00%`), Branches `66/66` (`100.00%`); result-validation block (`L324-L446`): Statements `59/59` (`100.00%`), Branches `55/55` (`100.00%`); per-answer validation block (`L368-L445`): Statements `43/43` (`100.00%`), Branches `42/42` (`100.00%`)

### Control-Flow Graph (Per-Decision Decomposition)

Every control-flow decision in `L324-L446` (`try/catch`, `if`, `else if`, `for`) is given its own predicate node (`D1`–`D22`):

```mermaid
flowchart TD
  Start(["Start (raw result.text)"]) --> D1{"D1: try JSON.parse(text) ok"}
  D1 -- "False" --> ErrJson["throw invalid JSON Error"]
  ErrJson --> Exit(["Exit"])
  D1 -- "True" --> D2{"D2: try Evaluation.parse(json) ok"}
  D2 -- "True" --> D4{"D4: sorted categories !== rubric"}
  D2 -- "False" --> D3{"D3: !requirePerAnswer && object with summary & scores"}
  D3 -- "False" --> ErrSchema["rethrow ZodError"]
  ErrSchema --> Exit
  D3 -- "True" --> S_base["baseOnly.parse(json); set evaluation without perAnswer"]
  S_base --> D4
  D4 -- "True" --> ErrRub["throw rubric mismatch Error"]
  ErrRub --> Exit
  D4 -- "False" --> D5{"D5: requirePerAnswer && !perAnswer"}
  D5 -- "True" --> ErrMissPA["throw missing per-answer Error"]
  ErrMissPA --> Exit
  D5 -- "False" --> D6{"D6: evaluation.perAnswer present"}
  D6 -- "False" --> RetOk["return evaluation"]
  RetOk --> Exit
  D6 -- "True" --> S_init["init expectedQuestions, validPerAnswer, issues"]
  S_init --> D7{"D7: options.requirePerAnswer"}
  D7 -- "False" --> D10{"D10: for i < perAnswer.length"}
  D7 -- "True" --> D8{"D8: perAnswer.length < expected.length"}
  D8 -- "True" --> ErrInc["throw Incomplete count Error"]
  ErrInc --> Exit
  D8 -- "False" --> D9{"D9: perAnswer.length > expected.length"}
  D9 -- "True" --> ErrTooMany["throw Too many count Error"]
  ErrTooMany --> Exit
  D9 -- "False" --> D10
  D10 -- "False" --> D20{"D20: perAnswer.length < expected.length"}
  D10 -- "True" --> D11{"D11: expected === undefined"}
  D11 -- "True" --> SetI1["issue = no corresponding answer"]
  SetI1 --> D18{"D18: if (issue)"}
  D11 -- "False" --> D12{"D12: expected === null"}
  D12 -- "True" --> SetI2["issue = no preceding question"]
  SetI2 --> D18
  D12 -- "False" --> D13{"D13: !item.question?.trim()"}
  D13 -- "True" --> SetI3["issue = missing question"]
  SetI3 --> D18
  D13 -- "False" --> D14{"D14: !item.summary?.trim()"}
  D14 -- "True" --> SetI4["issue = missing summary"]
  SetI4 --> D18
  D14 -- "False" --> D15{"D15: strengths invalid or empty"}
  D15 -- "True" --> SetI5["issue = missing non-empty strength"]
  SetI5 --> D18
  D15 -- "False" --> D16{"D16: improvements invalid or empty"}
  D16 -- "True" --> SetI6["issue = missing non-empty improvement"]
  SetI6 --> D18
  D16 -- "False" --> D17{"D17: !normalizedReturned || !expected.includes(returned)"}
  D17 -- "True" --> SetI7["issue = question mismatch"]
  SetI7 --> D18
  D17 -- "False" --> D18
  D18 -- "True" --> D19{"D19: options.requirePerAnswer"}
  D18 -- "False" --> PushV["validPerAnswer.push(item)"]
  PushV --> D10
  D19 -- "True" --> ErrItem["throw Error(issue)"]
  ErrItem --> Exit
  D19 -- "False" --> PushI["issues.push(issue)"]
  PushI --> D10
  D20 -- "True" --> AddInc["issues.push(Incomplete)"]
  AddInc --> D21{"D21: issues.length > 0"}
  D20 -- "False" --> D21
  D21 -- "True" --> D22{"D22: for issue of issues"}
  D21 -- "False" --> AssignPA["evaluation.perAnswer = validPerAnswer"]
  D22 -- "True" --> LogW["console.warn(issue)"]
  LogW --> D22
  D22 -- "False" --> AssignPA
  AssignPA --> RetOk
```

### Cyclomatic Complexity

- Nodes ($N$) = `46`, Edges ($E$) = `67`, Predicate nodes ($P$) = `22` (`D1`–`D22`)
- $V(G) = E - N + 2 = 67 - 46 + 2 = 23$
- $V(G) = P + 1 = 22 + 1 = 23$

### Independent Paths & Test Mapping (`P1`–`P23`)

| Path | Decision Branch Exercised | Exact Test Covering Path |
|---|---|---|
| **P1** | `D1(F) -> ErrJson` — Malformed non-JSON output throws | `evaluator.test.ts` → `given a reply that is not JSON, then it fails` |
| **P2** | `D1(T), D2(F), D3(F) -> ErrSchema` — Invalid schema throws `ZodError` | `evaluator.test.ts` → `given scores outside 1–5 or a missing category, then it fails` |
| **P3** | `D1(T), D2(F), D3(T) -> S_base` — Malformed `perAnswer` degrades gracefully when non-strict | `evaluator.test.ts` → `gracefully degrades to undefined perAnswer when perAnswer has schema errors and requirePerAnswer is false` |
| **P4** | `D1(T), D2(T), D4(T) -> ErrRub` — Rubric category mismatch throws | `evaluator.test.ts` → `given scores outside 1–5 or a missing category, then it fails` |
| **P5** | `D4(F), D5(T) -> ErrMissPA` — Missing `perAnswer` when `requirePerAnswer: true` throws | `evaluator.test.ts` → `strictly enforces perAnswer when options.requirePerAnswer is true` |
| **P6** | `D5(F), D6(F) -> RetOk` — Omitted `perAnswer` returns immediately when non-strict | `evaluator.test.ts` → `maintains backward compatibility when perAnswer is omitted and requirePerAnswer is false` |
| **P7** | `D6(T), D7(T), D8(T) -> ErrInc` — Fewer `perAnswer` items than expected throws in strict mode | `evaluator.test.ts` → `rejects when perAnswer feedback has incomplete answer coverage and requirePerAnswer is true` |
| **P8** | `D7(T), D8(F), D9(T) -> ErrTooMany` — More `perAnswer` items than expected throws in strict mode | `whitebox-services.test.ts` → `evaluateTranscript: throws when requirePerAnswer is true and too many perAnswer entries exist (TS-4 P6)` |
| **P9** | `D7(T), D8(F), D9(F), D10(T)->D11..D17(F)->D18(F)->PushV->D10(F)->D20(F)->D21(F)` — All entries valid in strict mode | `evaluator.test.ts` → `accepts correct question-answer pairing` |
| **P10** | `D7(F), D10(T), D11(T)->SetI1->D18(T)->D19(F)->PushI` — Extra `perAnswer` item (`expected === undefined`) warned & filtered | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P11** | `D11(F), D12(T)->SetI2->D18(T)->D19(T)->ErrItem` — Orphaned candidate answer (`expected === null`) throws in strict mode | `evaluator.test.ts` → `rejects candidate answer without a preceding interviewer question when requirePerAnswer is true` |
| **P12** | `D12(F), D13(T)->SetI3->D18(T)->D19(T)->ErrItem` — Empty `item.question` throws in strict mode | `evaluator.test.ts` → `rejects when a perAnswer entry has an empty question and requirePerAnswer is true` |
| **P13** | `D13(F), D14(T)->SetI4->D18(T)->D19(T)->ErrItem` — Empty `item.summary` throws in strict mode | `evaluator.test.ts` → `rejects when a perAnswer entry has an empty summary and requirePerAnswer is true` |
| **P14** | `D14(F), D15(T)->SetI5->D18(T)->D19(F)->PushI` — Empty/whitespace-only `strengths` warned & filtered | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P15** | `D15(F), D16(T)->SetI6->D18(T)->D19(F)->PushI` — Empty/whitespace-only `improvements` warned & filtered | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P16** | `D16(F), D17(T)->SetI7->D18(T)->D19(T)->ErrItem` — Wrong question text throws in strict mode | `evaluator.test.ts` → `rejects a wrong question for an answer when requirePerAnswer is true` |
| **P17** | `D17(T)->SetI7->D18(T)->D19(F)->PushI` + `D18(F)->PushV` + `D20(F)` + `D21(T)` — Wrong question filtered while valid entry retained | `evaluator.test.ts` → `retains valid entries when another entry has a wrong question` |
| **P18** | `D7(F), D10(T)..D18(F), D10(F), D20(T)->AddInc->D21(T)->D22(T)->LogW` — Incomplete count appends warning in non-strict mode | `evaluator.test.ts` → `retains valid perAnswer entries when feedback coverage is incomplete and requirePerAnswer is false` |
| **P19** | `D12(T)->SetI2->D18(T)->D19(F)->PushI` — Orphaned answer (`expected === null`) filtered cleanly in non-strict mode | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P20** | `D13(T)->SetI3->D18(T)->D19(F)->PushI` — Blank `item.question` filtered cleanly in non-strict mode | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P21** | `D14(T)->SetI4->D18(T)->D19(F)->PushI` — Blank `item.summary` filtered cleanly in non-strict mode | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |
| **P22** | `D10(T)` multi-iteration (`k >= 2` valid items) + `D21(F)` | `evaluator.test.ts` → `handles multi-turn conversation preserving question-answer pairing and order` & `groups consecutive candidate turns into one answer` |
| **P23** | `D22(T)` multi-iteration warning loop (`issues.length > 1` -> warns every issue -> `D22(F)`) | `whitebox-services.test.ts` → `evaluateTranscript: filters invalid per-answer items and records incomplete warnings when requirePerAnswer is false (TS-4 P9)` |

---

## 6. `calculateResumeMatchOverallScore`

- **Source:** [`packages/contracts/src/index.ts`](../../packages/contracts/src/index.ts#L449-L511)
- **Measured Coverage:** Statements `30/30` (`100.00%`), Branches `17/17` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (categories)"]) --> D1{"D1: Array.isArray(categories)"}
  D1 -- "False" --> ErrArr["throw TypeError (not array)"]
  ErrArr --> Exit(["Exit"])
  D1 -- "True" --> D2{"D2: loop item of categories"}
  D2 -- "True" --> D3{"D3: item is object & string category"}
  D3 -- "False" --> ErrObj["throw TypeError (bad item)"]
  ErrObj --> Exit
  D3 -- "True" --> D4{"D4: seen.has(cat)"}
  D4 -- "True" --> ErrDup["throw Duplicate category Error"]
  ErrDup --> Exit
  D4 -- "False" --> D5{"D5: finite number score"}
  D5 -- "False" --> ErrNum["throw TypeError (non-finite score)"]
  ErrNum --> Exit
  D5 -- "True" --> S1["clamp score to [0, 100]; store in map"]
  S1 --> D2
  D2 -- "False" --> D6{"D6: loop expected in RESUME_MATCH_CATEGORIES"}
  D6 -- "True" --> D7{"D7: scoresByCategory.has(expected)"}
  D7 -- "False" --> ErrMiss["throw Missing category Error"]
  ErrMiss --> Exit
  D7 -- "True" --> D6
  D6 -- "False" --> D8{"D8: scoresByCategory.size !== 4"}
  D8 -- "True" --> ErrUnexp["throw Unexpected category Error"]
  ErrUnexp --> Exit
  D8 -- "False" --> Calc["round(0.4*skills + 0.3*exp + 0.2*kw + 0.1*edu) -> clamp [0,100]"]
  Calc --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `18`, Edges ($E$) = `25`, Predicate nodes ($P$) = `8` (`D1`–`D8`)
- $V(G) = E - N + 2 = 25 - 18 + 2 = 9$
- $V(G) = P + 1 = 8 + 1 = 9$

### Independent Paths & Test Mapping

| Path | Condition Exercised | Exact Test Covering Path |
|---|---|---|
| **P1** | `D1(F)` — Non-array input throws `TypeError` | `whitebox-services.test.ts` → `calculateResumeMatchOverallScore: rejects non-array input with TypeError (TS-4 P1)` |
| **P2** | `D1(T), D2(T), D3(F)` — Null / non-object item throws `TypeError` | `whitebox-services.test.ts` → `calculateResumeMatchOverallScore: rejects null/non-object category item with TypeError (TS-4 P2)` |
| **P3** | `D3(T), D4(T)` — Duplicate category entry throws `Duplicate category` | `resume-match.test.ts` → `throws when duplicate categories are provided` |
| **P4** | `D4(F), D5(F)` — `NaN`, `Infinity`, or non-number score throws `TypeError` | `resume-match.test.ts` → `handles invalid or non-finite values safely by throwing` & `whitebox-services.test.ts` → `calculateResumeMatchOverallScore: validates duplicate, NaN, missing, unexpected, and boundary clamping` |
| **P5** | `D2(F)` immediately (`[]`) or `D7(F)` — Missing required category throws `Missing required category` | `resume-match.test.ts` → `throws when any required category is missing` |
| **P6** | `D6(T), D7(T)` — Loops over all 4 expected categories | `resume-match.test.ts` → `correctly computes weighted overall score: 0.40*skills + 0.30*exp + 0.20*kw + 0.10*edu (requirement 11)` |
| **P7** | `D6(F), D8(T)` — All 4 required categories plus an unknown 5th category throws `Unexpected category` | `resume-match.test.ts` → `throws when an unexpected category is provided` |
| **P8** | `D8(F)` with in-range & fractional values — Computes exact rounded weighted sum | `resume-match.test.ts` → `rounds fractional weighted scores to the nearest integer (requirement 13)` |
| **P9** | `D5(T)->S1` clamping `< 0` to `0` and `> 100` to `100` before `D8(F)->Calc` | `resume-match.test.ts` → `correctly clamps out-of-range category scores below 0 and above 100 (requirement 12)` & `whitebox-services.test.ts` → `calculateResumeMatchOverallScore: validates duplicate, NaN, missing, unexpected, and boundary clamping` |
