# White-Box Test Design Document (TS-4)

> **Scope:** Basis-path white-box analysis, control-flow graphs (CFGs), cyclomatic complexity ($V(G) = E - N + 2 = P + 1$), independent path mappings, and measured statement/branch coverage after **TS-2**.  
> **Measurement Tool:** Vitest `v5.0.2` + `@vitest/coverage-v8@5.0.2` (external `@interview/contracts` measured with `--coverage.allowExternal=true`).

## Summary Matrix

| # | Function | Location | $V(G)$ | Basis Paths | Statements Covered | Branches Covered |
|---|---|---|---:|---:|---:|---:|
| 1 | `isTransientError` | `apps/api/src/services/job-queue.service.ts:181-201` | 5 | 5 | `100.00%` (`8/8`) | `100.00%` (`19/19`) |
| 2 | `calculateRateLimitRetryAt` | `apps/api/src/services/job-queue.service.ts:157-170` | 2 | 2 | `100.00%` (`6/6`) | `100.00%` (`6/6`) |
| 3 | `endSession` | `apps/api/src/services/session.service.ts:310-337` | 3 | 3 | `100.00%` (`5/5`) | `100.00%` (`4/4`) |
| 4 | `addTurn` | `apps/api/src/services/session.service.ts:237-303` | 9 | 9 | `95.65%` (`22/23`)* | `100.00%` (`19/19`) |
| 5 | `evaluateTranscript` (result validation) | `apps/api/src/services/evaluator.service.ts:313-434` | 12 | 12 | `100.00%` (`73/73`) | `100.00%` (`65/65`) |
| 6 | `calculateResumeMatchOverallScore` | `packages/contracts/src/index.ts:405-467` | 9 | 9 | `100.00%` (`30/30`) | `100.00%` (`17/17`) |

\* In `addTurn`, line 302 (`throw new Error('Failed to record turn after retrying on unique-index conflict')`) is an unreachable TypeScript loop-exhaustion fallback because the final iteration (`attempt === MAX_RETRIES - 1`) rethrows the Prisma error directly on line 298. All `19/19` runtime branches are covered.

---

## 1. `isTransientError`

- **Source:** [`apps/api/src/services/job-queue.service.ts`](../../apps/api/src/services/job-queue.service.ts#L181-L201)
- **Measured Coverage:** Statements `8/8` (`100.00%`), Branches `19/19` (`100.00%`) *(V8 includes compound boolean short-circuits for `??`, `429 || 500..599`, `?:`, regex, and the 8 `.includes()` checks)*

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (err)"]) --> D1{"D1: typeof status === 'number'"}
  D1 -- "True" --> R1["return status === 429 || (status >= 500 && status <= 599)"]
  R1 --> Exit(["Exit"])
  D1 -- "False" --> D2{"D2: err instanceof Error"}
  D2 -- "True" --> S2a["msg = err.message"]
  D2 -- "False" --> S2b["msg = String(err)"]
  S2a --> D3{"D3: /\\b(429|5\\d{2})\\b/.test(msg)"}
  S2b --> D3
  D3 -- "True" --> R2["return true"]
  R2 --> Exit
  D3 -- "False" --> D4{"D4: lower has timeout/aborted/econn*/quota keyword"}
  D4 -- "True" --> R3["return true"]
  D4 -- "False" --> R4["return false"]
  R3 --> Exit
  R4 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `12`, Edges ($E$) = `15`, Predicate nodes ($P$) = `4` (`D1`, `D2`, `D3`, `D4`)
- $V(G) = E - N + 2 = 15 - 12 + 2 = 5$
- $V(G) = P + 1 = 4 + 1 = 5$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> D1(T) -> R1 -> Exit` | Returns `true` (`429`, `500`, `599`) or `false` (`400`, `600`) | `whitebox-services.test.ts` → `classifies transient vs permanent errors across status, statusCode, regex codes, non-Error values, and keywords` |
| **P2** | `Start -> D1(F) -> D2(F) -> S2b -> D3(T) -> R2 -> Exit` | Non-Error string containing `429`/`503` returns `true` | `whitebox-services.test.ts` → `classifies transient vs permanent errors across status, statusCode, regex codes, non-Error values, and keywords` |
| **P3** | `Start -> D1(F) -> D2(T) -> S2a -> D3(T) -> R2 -> Exit` | `Error` with `503`/`429` in message returns `true` | `github.test.ts` → `requeues job on temporary Supabase admin API failure (status 503)` |
| **P4** | `Start -> D1(F) -> D2(T) -> S2a -> D3(F) -> D4(T) -> R3 -> Exit` | `Error` matching transient keywords (`timed out`, `timeout`, `aborted`, `econnreset`, `econnrefused`, `resource_exhausted`, `unavailable`, `deadline_exceeded`) returns `true` | `whitebox-services.test.ts` → `classifies transient vs permanent errors across status, statusCode, regex codes, non-Error values, and keywords` |
| **P5** | `Start -> D1(F) -> D2(T) -> S2a -> D3(F) -> D4(F) -> R4 -> Exit` | Permanent error (`Invalid JSON schema`, `code 5000`) returns `false` | `whitebox-services.test.ts` → `classifies transient vs permanent errors across status, statusCode, regex codes, non-Error values, and keywords` |

---

## 2. `calculateRateLimitRetryAt`

- **Source:** [`apps/api/src/services/job-queue.service.ts`](../../apps/api/src/services/job-queue.service.ts#L157-L170)
- **Measured Coverage:** Statements `6/6` (`100.00%`), Branches `6/6` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (resetAt, attempts, now)"]) --> S1["nowMs = now.getTime()"]
  S1 --> D1{"D1: valid Date resetAt and resetAt.getTime() > nowMs"}
  D1 -- "True" --> R1["return resetAt"]
  R1 --> Exit(["Exit"])
  D1 -- "False" --> S2["backoff = min(300, 30 * 2^(max(0, attempts - 1))); return nowMs + backoff * 1000"]
  S2 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `6`, Edges ($E$) = `6`, Predicate nodes ($P$) = `1` (`D1`)
- $V(G) = E - N + 2 = 6 - 6 + 2 = 2$
- $V(G) = P + 1 = 1 + 1 = 2$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> S1 -> D1(T) -> R1 -> Exit` | Returns future `resetAt` timestamp verbatim | `whitebox-services.test.ts` → `calculates rate-limit retry time across future resetAt, invalid/past resetAt, exponential backoff, and 300s cap` & `github.test.ts` → `uses resetAt timestamp when valid and in the future` |
| **P2** | `Start -> S1 -> D1(F) -> S2 -> Exit` | Falls back to bounded exponential backoff (`30s`, `60s`, `120s`, capped at `300s`) when `resetAt` is `undefined`, invalid `Date`, or in the past | `whitebox-services.test.ts` → `calculates rate-limit retry time across future resetAt, invalid/past resetAt, exponential backoff, and 300s cap` & `github.test.ts` → `caps exponential backoff at 5 minutes (300s)` |

---

## 3. `endSession`

- **Source:** [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts#L310-L337)
- **Measured Coverage:** Statements `5/5` (`100.00%`), Branches `4/4` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (sessionId, userId, endReason)"]) --> S1["getOwnedSession(sessionId, userId)"]
  S1 --> D1{"D1: owned session found"}
  D1 -- "False" --> Err404["throw NotFoundError (404)"]
  Err404 --> Exit(["Exit"])
  D1 -- "True" --> D2{"D2: session.status === 'ENDED'"}
  D2 -- "True" --> R1["return session (idempotent)"]
  R1 --> Exit
  D2 -- "False" --> S2["$transaction: session.update(ENDED, endReason ?? null) + job.create(session.ended)"]
  S2 --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `8`, Edges ($E$) = `9`, Predicate nodes ($P$) = `2` (`D1`, `D2`)
- $V(G) = E - N + 2 = 9 - 8 + 2 = 3$
- $V(G) = P + 1 = 2 + 1 = 3$

### Independent Paths & Test Mapping

| Path | Node Sequence | Outcome | Exact Test Covering Path |
|---|---|---|---|
| **P1** | `Start -> S1 -> D1(F) -> Err404 -> Exit` | Throws `NotFoundError` (`404`) when missing or owned by another user | `session.test.ts` → `TEST 4: authenticated user can access their own session and turns, while another user gets 404` |
| **P2** | `Start -> S1 -> D1(T) -> D2(T) -> R1 -> Exit` | Idempotent return without second `$transaction` or duplicate job | `session.test.ts` → `TEST 12: handles duplicate end-session requests idempotently without creating duplicate jobs` & `whitebox-services.test.ts` → `covers validateEndReason, addTurn conflict retry exhaustion, and endSession idempotency` |
| **P3** | `Start -> S1 -> D1(T) -> D2(F) -> S2 -> Exit` | Atomically marks session `ENDED` (with `endReason` or `null`) and creates pending `session.ended` job | `session.test.ts` → `TEST 9`, `TEST 10`, `TEST 11`, `accepts a valid endReason and records it on the session (K-10, FR-19)`, `allows candidate to decline giving an endReason and stores null (K-10` |

---

## 4. `addTurn` (Turn Validation & Concurrency Retry)

- **Source:** [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts#L237-L303)
- **Measured Coverage:** Statements `22/23` (`95.65%`), Branches `19/19` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (sessionId, userId, speaker, text, latencyMs)"]) --> D1{"D1: text.length > 4000"}
  D1 -- "True" --> ErrLen["throw TurnTextTooLongError (400)"]
  ErrLen --> Exit(["Exit"])
  D1 -- "False" --> S1["session = getOwnedSession(sessionId, userId)"]
  S1 --> D2{"D2: session.status !== 'LIVE'"}
  D2 -- "True" --> ErrEnd["throw SessionEndedError (409)"]
  ErrEnd --> Exit
  D2 -- "False" --> S2["lastTurn = prisma.turn.findFirst(...)"]
  S2 --> D3{"D3: lastTurn exists"}
  D3 -- "False" --> S3["attempt = 0"]
  D3 -- "True" --> D4{"D4: lastTurn.speaker === speaker"}
  D4 -- "True" --> W1["console.warn non-alternating speaker"]
  W1 --> D5{"D5: elapsedSec < lastTurn.timestampSec"}
  D4 -- "False" --> D5
  D5 -- "True" --> W2["console.warn out-of-order timestamp"]
  W2 --> S3
  D5 -- "False" --> S3
  S3 --> D6{"D6: attempt < 3"}
  D6 -- "False" --> ErrEx["throw retry-exhaustion Error"]
  ErrEx --> Exit
  D6 -- "True" --> D7{"D7: turn.create succeeds"}
  D7 -- "True" --> RetT["return created Turn"]
  RetT --> Exit
  D7 -- "False" --> D8{"D8: unique conflict && attempt < 2"}
  D8 -- "True" --> S5["attempt++"]
  S5 --> D6
  D8 -- "False" --> ErrTh["rethrow error"]
  ErrTh --> Exit
```

### Cyclomatic Complexity

- Nodes ($N$) = `21`, Edges ($E$) = `28`, Predicate nodes ($P$) = `8` (`D1`–`D8`)
- $V(G) = E - N + 2 = 28 - 21 + 2 = 9$
- $V(G) = P + 1 = 8 + 1 = 9$

### Independent Paths & Test Mapping

| Path | Condition / Decisions Exercised | Exact Test Covering Path |
|---|---|---|
| **P1** | `D1(T)` — Turn text exceeds `4,000` characters | `transcript-integrity.test.ts` → `rejects turn text exceeding 4,000 characters with TurnTextTooLongError in service` |
| **P2** | `D1(F), D2(T)` — Session already `ENDED` rejects with `409` | `transcript-integrity.test.ts` → `rejects turns for ENDED sessions with SessionEndedError (HTTP 409)` & `session.test.ts` → `TEST 8` |
| **P3** | `D1(F), D2(F), D3(F), D6(T), D7(T)` — First turn on live session succeeds | `session.test.ts` → `TEST 5: stores a turn for the authenticated user's own live session` |
| **P4** | `D3(T), D4(F), D5(F), D7(T)` — Normal alternating turn with monotonic timestamp | `transcript-integrity.test.ts` → `does not log warnings on normal alternating turns with monotonic timestamps` |
| **P5** | `D3(T), D4(T), D5(F), D7(T)` — Non-alternating speaker logs warning and saves turn | `transcript-integrity.test.ts` → `logs a warning when speakers do not alternate, but stores the turn successfully` |
| **P6** | `D3(T), D4(F), D5(T), D7(T)` — Clock/network jitter (`elapsedSec < lastTurn.timestampSec`) logs warning and saves | `transcript-integrity.test.ts` → `logs a warning when timestamps are non-monotonic due to packet jitter, but stores the turn` |
| **P7** | `D6(T), D7(F), D8(T) -> retry -> D7(T)` — Transient `P2002` conflict retries and succeeds | `transcript-integrity.test.ts` → `retries when a unique constraint conflict (P2002) occurs and succeeds on the next attempt` |
| **P8** | `D6(T), D7(F), D8(T) x2 -> D8(F)` — Conflict persists for all 3 attempts (`meta.target` or `P2002`) and rethrows | `whitebox-services.test.ts` → `covers validateEndReason, addTurn conflict retry exhaustion, and endSession idempotency` & `transcript-integrity.test.ts` → `throws when max retries are exhausted under persistent conflicts` |
| **P9** | `D6(T), D7(F), D8(F)` (attempt 0) — Non-unique DB error fails immediately | `transcript-integrity.test.ts` → `Concurrency retry on unique-index conflict` (rethrow guard) |

---

## 5. `evaluateTranscript` (Evaluator Result & Per-Answer Validation)

- **Source:** [`apps/api/src/services/evaluator.service.ts`](../../apps/api/src/services/evaluator.service.ts#L313-L434)
- **Measured Coverage:** Statements `73/73` (`100.00%`), Branches `65/65` (`100.00%`); Per-answer validation block (`L360-L425`): Statements `36/36` (`100.00%`), Branches `38/38` (`100.00%`)

### Control-Flow Graph

```mermaid
flowchart TD
  Start(["Start (raw result.text)"]) --> D1{"D1: JSON.parse(text) ok"}
  D1 -- "False" --> ErrJson["throw invalid JSON Error"]
  ErrJson --> Exit(["Exit"])
  D1 -- "True" --> D2{"D2: Evaluation.parse or baseOnly ok"}
  D2 -- "False" --> ErrSchema["rethrow ZodError"]
  ErrSchema --> Exit
  D2 -- "True" --> D3{"D3: sorted categories match rubric"}
  D3 -- "False" --> ErrRub["throw rubric mismatch Error"]
  ErrRub --> Exit
  D3 -- "True" --> D4{"D4: requirePerAnswer && !perAnswer"}
  D4 -- "True" --> ErrMissPA["throw missing per-answer Error"]
  ErrMissPA --> Exit
  D4 -- "False" --> D5{"D5: evaluation.perAnswer present"}
  D5 -- "False" --> RetOk["return evaluation"]
  RetOk --> Exit
  D5 -- "True" --> D6{"D6: requirePerAnswer count != expected"}
  D6 -- "True" --> ErrCnt["throw count mismatch Error"]
  ErrCnt --> Exit
  D6 -- "False" --> D7{"D7: loop i < perAnswer.length"}
  D7 -- "True" --> D8{"D8: expected & fields & question match ok"}
  D8 -- "True" --> PushV["validPerAnswer.push(item)"]
  PushV --> D7
  D8 -- "False" --> D9{"D9: options.requirePerAnswer"}
  D9 -- "True" --> ErrItem["throw issue Error"]
  ErrItem --> Exit
  D9 -- "False" --> PushI["issues.push(issue)"]
  PushI --> D7
  D7 -- "False" --> D11{"D11: perAnswer.length < expected.length"}
  D11 -- "True" --> AddInc["issues.push(Incomplete)"]
  AddInc --> D12{"D12: issues.length > 0"}
  D11 -- "False" --> D12
  D12 -- "True" --> LogW["console.warn issues; set perAnswer = validPerAnswer"]
  LogW --> RetOk
  D12 -- "False" --> RetOk
```

### Cyclomatic Complexity

- Nodes ($N$) = `24`, Edges ($E$) = `34`, Predicate nodes ($P$) = `11` (`D1`–`D9`, `D11`, `D12`)
- $V(G) = E - N + 2 = 34 - 24 + 2 = 12$
- $V(G) = P + 1 = 11 + 1 = 12$

### Independent Paths & Test Mapping

| Path | Condition Exercised | Exact Test Covering Path |
|---|---|---|
| **P1** | `D1(F)` — Malformed non-JSON output throws | `evaluator.test.ts` → `given a reply that is not JSON, then it fails` |
| **P2** | `D1(T), D2(F)` — Out-of-range scores or invalid Zod schema throws | `evaluator.test.ts` → `given scores outside 1–5 or a missing category, then it fails` |
| **P3** | `D1(T), D2(T), D3(F)` — Score categories differ from role rubric | `evaluator.test.ts` → `given scores outside 1–5 or a missing category, then it fails` |
| **P4** | `D3(T), D4(T)` — Missing `perAnswer` when `requirePerAnswer: true` throws | `evaluator.test.ts` → `strictly enforces perAnswer when options.requirePerAnswer is true` |
| **P5** | `D4(F), D5(F)` — Omitted `perAnswer` allowed when `requirePerAnswer` is `false` (`baseOnly` fallback supported) | `evaluator.test.ts` → `maintains backward compatibility when perAnswer is omitted and requirePerAnswer is false` |
| **P6** | `D5(T), D6(T)` — Fewer or more `perAnswer` entries than candidate answers when `requirePerAnswer: true` | `whitebox-services.test.ts` → `covers evaluator per-answer validation issues across strict and non-strict modes` |
| **P7** | `D6(F), D7(T), D8(T), D7(F), D11(F), D12(F)` — All per-answer entries match questions cleanly | `evaluator.test.ts` → `accepts correct question-answer pairing` & `handles multi-turn conversation preserving question-answer pairing and order` |
| **P8** | `D8(F), D9(T)` — Invalid item (`empty question`, `empty summary`, `wrong question`, `null` expected question) throws under `requirePerAnswer: true` | `evaluator.test.ts` → `rejects when a perAnswer entry has an empty question and requirePerAnswer is true`, `rejects a wrong question for an answer when requirePerAnswer is true`, `rejects candidate answer without a preceding interviewer question when requirePerAnswer is true` |
| **P9** | `D8(F [expected undefined/null, blank fields]), D9(F), D11(T), D12(T)` — Non-strict mode filters invalid entries, records incomplete warning, and preserves valid items | `whitebox-services.test.ts` → `covers evaluator per-answer validation issues across strict and non-strict modes` & `evaluator.test.ts` → `retains valid entries when another entry has a wrong question` |
| **P10–P12** | Loop repetition variants (`0` iterations / `k >= 2` mixed valid & invalid entries / `D11(F)+D12(T)`) | `evaluator.test.ts` → `retains valid entries when another entry has a wrong question` & `groups consecutive candidate turns into one answer` |

---

## 6. `calculateResumeMatchOverallScore`

- **Source:** [`packages/contracts/src/index.ts`](../../packages/contracts/src/index.ts#L405-L467)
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
| **P1** | `D1(F)` — Non-array input throws `TypeError` | `whitebox-services.test.ts` → `validates all error and clamping branches of calculateResumeMatchOverallScore` |
| **P2** | `D1(T), D2(T), D3(F)` — Null / non-object item throws `TypeError` | `whitebox-services.test.ts` → `validates all error and clamping branches of calculateResumeMatchOverallScore` |
| **P3** | `D3(T), D4(T)` — Duplicate category entry throws `Duplicate category` | `resume-match.test.ts` → `throws when duplicate categories are provided` |
| **P4** | `D4(F), D5(F)` — `NaN`, `Infinity`, or non-number score throws `TypeError` | `resume-match.test.ts` → `handles invalid or non-finite values safely by throwing` & `whitebox-services.test.ts` |
| **P5** | `D2(F)` immediately (`[]`) or `D7(F)` — Missing required category throws `Missing required category` | `resume-match.test.ts` → `throws when any required category is missing` |
| **P6** | `D6(T), D7(T)` — Loops over all 4 expected categories | `resume-match.test.ts` → `correctly computes weighted overall score: 0.40*skills + 0.30*exp + 0.20*kw + 0.10*edu (requirement 11)` |
| **P7** | `D6(F), D8(T)` — All 4 required categories plus an unknown 5th category throws `Unexpected category` | `resume-match.test.ts` → `throws when an unexpected category is provided` |
| **P8** | `D8(F)` with in-range & fractional values — Computes exact rounded weighted sum | `resume-match.test.ts` → `rounds fractional weighted scores to the nearest integer (requirement 13)` |
| **P9** | `D5(T)->S1` clamping `< 0` to `0` and `> 100` to `100` before `D8(F)->Calc` | `resume-match.test.ts` → `correctly clamps out-of-range category scores below 0 and above 100 (requirement 12)` & `whitebox-services.test.ts` |
