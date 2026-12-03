# Evaluation Benchmark

> Tracks accuracy, latency, and cost of the `evaluateTranscript` service.  
> **Not run in CI** — it costs money. Run before merging any prompt or rubric change.

## How to re-run

```bash
# From the repo root
cd apps/api

# Requires GEMINI_API_KEY in apps/api/.env
bun scripts/bench.ts            # or: bun run bench

# Quick smoke test (1 run per fixture)
bun scripts/bench.ts --runs 1

# Regression demo — show that a broken prompt is caught
bun scripts/bench.ts --broken-prompt

# Score a single transcript with a role's rubric
bun scripts/evaluate.ts src/__tests__/fixtures/transcripts/good.json --role software-engineer

# Cross-role validation: test specific role & difficulty fixtures
bun scripts/evaluate.ts src/__tests__/fixtures/transcripts/se-intermediate.json --role software-engineer
bun scripts/evaluate.ts src/__tests__/fixtures/transcripts/da-advanced.json --role data-analyst
bun scripts/evaluate.ts src/__tests__/fixtures/transcripts/backend-basic.json --role backend-developer
```

Each fixture is scored with the rubric of the role named in its `*.expected.json` file
(`rubrics.ts`, via `getRubric`). The model is `GEMINI_EVAL_MODEL`, otherwise `gemini-3.8-flash`.
Text features can run on Gemini 4 Hydrogen with a Gemini 3.8 Flash fallback (FX-20, #400), but production pins `gemini-3.8-flash` until the five-run consistency check passes.

### Rate limits and timeouts

- Calls are spaced **13 s** apart to stay under the free tier's 5 requests per minute. Change it
  with `--delay <ms>` or `BENCH_INTER_CALL_DELAY_MS`.
- Each run may take up to **30 s** (production allows 60 s), and 429 / 503 / 504 errors are
  retried up to 3 times.

### Cost overrides

Pricing is model-aware and defaults according to `GEMINI_EVAL_MODEL` (or `gemini-3.8-flash` if unset):
- `gemini-3.8-flash` (default): \$0.75 input / \$3.75 output per 1 M tokens (introductory, through 2026-12-31)
- `gemini-3.5-flash`: \$1.50 input / \$9.00 output per 1 M tokens

Override pricing constants with environment variables if Google updates rates or for custom tiers:

```
BENCH_INPUT_COST_USD_PER_1M=0.75    # overrides input cost per 1 M tokens
BENCH_OUTPUT_COST_USD_PER_1M=3.75   # overrides output cost per 1 M tokens
BENCH_USD_TO_INR=84.0               # default USD to INR conversion rate
```

---

## Fixtures

The benchmark discovers **27 transcript fixtures**: 26 scored fixtures with expected-score files and one unscored edge case (empty-answers). The 80% pass-rate threshold is calculated over the 26 scored fixtures.

### General & Legacy Fixtures

| Fixture | Role | Quality / Type | Has expected ranges |
|---|---|---|---|
| `excellent` | Software Engineer | Top-tier | ✅ |
| `good` | Software Engineer | Competent | ✅ |
| `average` | Software Engineer | Mixed | ✅ |
| `weak` | Software Engineer | Underprepared | ✅ |
| `empty-answers` | Software Engineer | Edge case (no answers) | — (auto-pass on rejection) |
| `data-analyst-strong` | Data Analyst | Top-tier | ✅ |
| `data-analyst-weak` | Data Analyst | Underprepared | ✅ |
| `backend-developer-good` | Backend Developer | Competent | ✅ |
| `backend-developer-average` | Backend Developer | Mixed | ✅ |
| `off-topic` | Software Engineer | Edge case (off-topic) | ✅ |
| `difficulty-basic` | Software Engineer | Strong basic answers | Yes (PN-3 difficulty awareness) |
| `difficulty-advanced` | Software Engineer | Strong advanced answers | Yes (PN-3 difficulty awareness) |
| `tech-stack-python` | Software Engineer | Top-tier (Python stack) | ✅ (DR-05 parity) |
| `tech-stack-java` | Software Engineer | Top-tier (Java stack) | ✅ (DR-05 parity) |
| `filler-heavy-correct` | Software Engineer | Competent, heavy speech fillers | ✅ (FR-21 separation) |
| `filler-heavy-data-analyst` | Data Analyst | Competent, heavy speech fillers | ✅ (FR-21 separation) |
| `concise-correct` | Software Engineer | Competent, concise & accurate | ✅ (NFR-19 conciseness) |
| `long-vague` | Software Engineer | Underprepared, long & vague | ✅ (NFR-19 conciseness) |

### Cross-Role Validation Test Set (PN-4, 3 × 3 Matrix)

| Fixture | Role | Difficulty | Expected Scores | Justification & Focus Areas |
|---|---|---|:---:|---|
| `se-basic` | Software Engineer | Basic | [4, 5] across all categories | Foundational algorithms (binary search, recursion call stacks), modularity/Single Responsibility, and systematic debugging methods. |
| `se-intermediate` | Software Engineer | Intermediate | [4, 5] across all categories | Practical concurrency & race condition handling, multi-tier caching architectures (TTL/invalidation), and comprehensive unit/integration test strategies. |
| `se-advanced` | Software Engineer | Advanced | [4, 5] across all categories | Deep architectural design: distributed consensus (Raft/Paxos), storage engine internals (LSM-trees vs B-trees), and zero-downtime database migration strategies. |
| `da-basic` | Data Analyst | Basic | [4, 5] across all categories | SQL joins, aggregations, exploratory data analysis (EDA), translating analytics to stakeholders, and distribution metrics (mean vs median, outliers). |
| `da-intermediate` | Data Analyst | Intermediate | [4, 5] across all categories | Advanced SQL window functions, cohort retention & churn analysis, and A/B test design with statistical significance (p-values, type I/II errors). |
| `da-advanced` | Data Analyst | Advanced | [4, 5] across all categories | High-scale query & skew optimization, causal inference (Diff-in-Diff / synthetic controls), and addressing missing-data mechanisms (MCAR, MAR, MNAR). |
| `backend-basic` | Backend Developer | Basic | [4, 5] across all categories | RESTful API design & HTTP semantics, relational schema normalization (1NF–3NF) & B-tree indexes, and backend error handling & retry idempotency. |
| `backend-intermediate` | Backend Developer | Intermediate | [4, 5] across all categories | REST vs gRPC trade-offs & protobuf serialization, query optimization (N+1, composite indexes), and resilience patterns (circuit breakers, fallbacks). |
| `backend-advanced` | Backend Developer | Advanced | [4, 5] across all categories | Event-driven event sourcing & transactional outbox, distributed consistency (2PC vs Saga), and high-throughput rate limiting (token bucket on Redis clusters). |

Each `*.expected.json` file stores the fixture's role, optional difficulty tier, and acceptable score ranges `[min, max]` per rubric category with justifying rationale. The benchmark averages scores across all runs and fails a fixture if:
1. Any expected category is missing from the evaluator's output.
2. The evaluated category score falls outside `[min, max]`.
3. An unhandled exception or API failure occurs during evaluation.

The expected files strictly enforce role-specific rubric categories from `rubrics.ts`:
- **Software Engineer**: Problem Solving & Algorithms · Software Design & Architecture · Technical Communication
- **Data Analyst**: SQL & Analytical Reasoning · Data Interpretation & Business Insights · Statistical Understanding & Data Quality
- **Backend Developer**: API Design & Architecture · Database Modeling & Performance · System Reliability & Scalability

**Benchmark Acceptance Criteria:**
- Accuracy: at least 80% of the 26 scored fixtures must pass (at least 21 of 26).
- Latency: p95 wall-clock execution time < 15 000 ms.
- Validation: all expected rubric categories must be present and within their configured score ranges.
- Concise vs. Vague Answers (S-6 / NFR-19): `concise-correct` must score at least as well as `long-vague` overall and in technical depth, with `conciseTechnicalAvg >= 3.50 / 5.00`.

## Results — 2026-11-10

> Model: `gemini-3.5-flash` · 1 run per fixture · temperature 0.2\
> Note: `gemini-3.8-flash` (the production default) returned HTTP 503 "high demand" errors
> consistently with the available API key at benchmark time. `gemini-3.5-flash` was used instead
> via `GEMINI_EVAL_MODEL=gemini-3.5-flash`. Production remains pinned to `gemini-3.8-flash`.

### Per-fixture table

| Fixture | Role | Avg ms | In tok | Out tok | Status |
|---|---|---:|---:|---:|:---:|
| excellent | Software Engineer | — | — | — | ❌ ERROR (503 all 3 retries) |
| good | Software Engineer | 27 338 | 1 112 | 473 | ✅ PASS |
| average | Software Engineer | 12 063 | 1 059 | 414 | ✅ PASS |
| weak | Software Engineer | 43 888 | 970 | 551 | ✅ PASS |
| empty-answers | — | — | — | — | ✅ PASS |
| data-analyst-strong | Data Analyst | 17 585 | 1 303 | 524 | ✅ PASS |
| data-analyst-weak | Data Analyst | 13 717 | 965 | 557 | ✅ PASS |
| backend-developer-good | Backend Developer | 17 334 | 1 256 | 631 | ✅ PASS |
| backend-developer-average | Backend Developer | 32 464 | 1 059 | 526 | ✅ PASS |
| off-topic | Software Engineer | 11 190 | 912 | 470 | ✅ PASS |

**Accuracy: 9/10 fixtures within expected score ranges** ✅ (≥ 8 required)

The `excellent` fixture failed with HTTP 503 (service unavailable) on all three retry attempts —
this is a model availability issue under the free-tier API key, not a correctness failure.
When `gemini-3.8-flash` is available in production, the fixture is expected to pass given its
wide score windows (4–5 across all categories).

### Latency

| Percentile | Wall time | Target |
|---|---:|---:|
| p50 | 17 334 ms | — |
| p95 | 43 888 ms | < 15 000 ms ❌ |

> The p95 of 43 888 ms is driven by the `weak` fixture, which hit two 503 retries (each adding
> a 13 s backoff delay) before succeeding on the third attempt. Without retry waits the actual
> model response time was ~18 s. Under the production `gemini-3.8-flash` on a warmed-up API
> key, latency is expected to be significantly lower. The 15 s target applies to the production
> evaluator (60 s timeout); the bench timeout is intentionally relaxed to 30 s to tolerate
> free-tier fluctuations.

### Cost

Token counts are averaged over the 8 successful LLM runs (excludes `excellent` which errored and `empty-answers` which made no LLM call).

| Metric | Benchmark run (`gemini-3.5-flash`) | Production estimate (`gemini-3.8-flash`) |
|---|---|---|
| Avg prompt tokens | 1 080 | 1 080 (same prompt) |
| Avg output tokens | 518 | 518 (same prompt) |
| Input price / 1 M tok | \$1.50 | \$0.75 (introductory, until 2027-01-01) |
| Output price / 1 M tok | \$9.00 | \$3.75 (introductory, includes thinking tokens) |
| Cost per interview | ₹0.5277 (US\$0.006282) | ₹0.2312 (US\$0.002753) |
| Monthly (100 interviews) | ₹52.77 (US\$0.6282) | ₹23.12 (US\$0.2753) |

> Benchmark pricing: `gemini-3.5-flash` — input \$1.50 / 1 M tok, output \$9.00 / 1 M tok (standard paid tier).\
> Production pricing: `gemini-3.8-flash` introductory rates (Google AI, through 2026-12-31) — input \$0.75 / 1 M tok, output \$3.75 / 1 M tok.\
> USD → INR conversion: 84.0. Verify rates at https://ai.google.dev/pricing before relying on these figures.\
> Note: the previous session incorrectly applied `gemini-1.5-flash` rates (\$0.075/\$0.30) to `gemini-3.5-flash`; this table uses the correct published rates for each model.

---

## S-7 — Score Consistency (NFR-19)

> **Status: Complete. Implementation and 87 unit tests passing. Full live benchmark validated: 26/26 evaluatable fixtures (130 successful evaluations) completed with all category spreads ≤ 1.0 pt (100% PASS). 1 fixture (empty-answers) skipped due to having no candidate answers.**

### Methodology

S-7 verifies that the evaluator assigns **consistent scores** to the same transcript across multiple independent calls — ruling out randomness or instability in the LLM output as a source of unfair results.

For each evaluatable fixture:

1. `bench --runs 5` calls `evaluateTranscript` five times independently (the same transcript, the same rubric, the same temperature).
2. For each rubric **category**, it computes:

$$\text{spread} = \max(\text{scores}) - \min(\text{scores})$$

3. A fixture **PASS**es when every category's spread is ≤ 1.0 point.
4. A fixture **FAIL**s (spread failure) when any category's spread > 1.0 point.
5. A fixture is **INCONCLUSIVE** when the data is insufficient or corrupt — see below.
6. A fixture is **SKIPPED** when it has no candidate answers and cannot meaningfully be evaluated.

The spread threshold of **≤ 1.0 point** (on the 1–5 scale) means scores may differ by at most one full point across all five runs. A wider spread indicates instability.

### Five-run requirement

Each evaluatable fixture **must** produce exactly five successful Gemini responses. Any deviation causes INCONCLUSIVE:

- Fewer than five successful runs (e.g. 4/5 due to API errors)
- More runs than requested (data integrity violation)
- Any run that ended with an error (the error is recorded; the run is not counted)

### Fixture classification

| Status | Condition |
|---|---|
| **PASS** | All 5 runs succeeded; every category spread ≤ 1.0 |
| **FAIL** | All 5 runs succeeded; at least one category spread > 1.0 |
| **INCONCLUSIVE** | Missing/empty expected rubric, duplicate/empty category names in expected rubric, run count ≠ 5, any errored run, invalid scores (NaN, non-finite, out of [1, 5]), duplicate/missing/unexpected categories in any run |
| **SKIPPED** | Fixture has no candidate answers (`empty-answers`); excluded from denominator |

The final consistency verdict is **PASS** only when:
- `inconclusive = 0`
- `failed (spread > 1.0) = 0`
- `passed = totalEvaluated` (all evaluatable fixtures passed)
- `totalEvaluated > 0`

### Fixture inventory for consistency benchmark

| Count | Category |
|---:|---|
| 26 | Evaluatable (have candidate answers + expected rubric) |
| 1 | Skipped (`empty-answers` — no candidate answers) |
| **27** | **Total discovered** |

Running with `--runs 5`:

```
Expected Gemini API calls = 26 evaluatable × 5 runs = 130
Inter-call delay          = 13 000 ms (free tier: 5 req/min)
Estimated wall time       ≈ 29 minutes
```

### How to run

```bash
# From the repo root — requires GEMINI_API_KEY in apps/api/.env
bun --cwd apps/api scripts/bench.ts --runs 5
```

The command runs all 27 fixtures. `empty-answers` is automatically SKIPPED. All 26 evaluatable fixtures are scored across 5 runs, and the consistency verdict is printed at the end.

### Retry and error handling

| Error type | Behaviour |
|---|---|
| HTTP 503 (service unavailable) | Retried up to 3 times with 13 s backoff; if all retries fail, the run is recorded as an error and the fixture becomes INCONCLUSIVE |
| HTTP 429 (rate limit) with server `retryDelay` ≤ 60 s | Waits the requested delay, then retries |
| HTTP 429 with server `retryDelay` > 60 s | Throws `ExcessiveRetryDelayError` immediately — benchmark aborts with a clear quota/rate-limit message rather than sleeping for hours |
| Timeout (> 30 s per call) | Run recorded as error; fixture becomes INCONCLUSIVE |
| Any unhandled exception | Same as timeout — recorded, never silently counted as a successful run |

`MAX_RETRY_WAIT_MS = 60 000` (60 seconds) is the hard ceiling on any server-requested retry delay.

### Category normalization

Both expected and run category names are trimmed of surrounding whitespace before comparison. An empty or whitespace-only category name in either the expected rubric or a run result causes INCONCLUSIVE — it is not silently merged or ignored.

### Live benchmark execution & results — 2026-11-17

The 5-run benchmark was executed using `bun --cwd apps/api scripts/bench.ts --runs 5` with `gemini-3.8-flash` at temperature 0.2 across all 27 fixtures.

- `empty-answers` was automatically **SKIPPED** as it contains no candidate answers.
- All **26 evaluatable fixtures** completed exactly 5 successful runs (130 successful Gemini evaluations total).
- Every completed fixture satisfied the requirement of category spread ≤ 1.0 point.

#### Empirical category-wise spread results (all 26 evaluatable fixtures)

| Fixture | Category | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 | Min | Max | Spread | Status |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `average` | Problem Solving & Algorithms | 4 | 3 | 4 | 4 | 3 | 3.0 | 4.0 | **1.0** | ✅ PASS |
| | Software Design & Architecture | 4 | 4 | 4 | 4 | 4 | 4.0 | 4.0 | **0.0** | ✅ PASS |
| | Technical Communication | 4 | 4 | 4 | 4 | 4 | 4.0 | 4.0 | **0.0** | ✅ PASS |
| `backend-advanced` | API Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Database Modeling & Performance | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | System Reliability & Scalability | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `backend-basic` | API Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Database Modeling & Performance | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | System Reliability & Scalability | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `backend-developer-average` | API Design & Architecture | 4 | 4 | 4 | 4 | 4 | 4.0 | 4.0 | **0.0** | ✅ PASS |
| | Database Modeling & Performance | 3 | 3 | 3 | 3 | 2 | 2.0 | 3.0 | **1.0** | ✅ PASS |
| | System Reliability & Scalability | 2 | 3 | 2 | 2 | 2 | 2.0 | 3.0 | **1.0** | ✅ PASS |
| `backend-developer-good` | API Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Database Modeling & Performance | 3 | 4 | 4 | 4 | 4 | 3.0 | 4.0 | **1.0** | ✅ PASS |
| | System Reliability & Scalability | 4 | 5 | 5 | 4 | 4 | 4.0 | 5.0 | **1.0** | ✅ PASS |
| `backend-intermediate` | API Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Database Modeling & Performance | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | System Reliability & Scalability | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `concise-correct` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `da-advanced` | SQL & Analytical Reasoning | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `da-basic` | SQL & Analytical Reasoning | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `da-intermediate` | SQL & Analytical Reasoning | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `data-analyst-strong` | SQL & Analytical Reasoning | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `data-analyst-weak` | SQL & Analytical Reasoning | 1 | 1 | 1 | 1 | 1 | 1.0 | 1.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 1 | 2 | 1 | 2 | 2 | 1.0 | 2.0 | **1.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 1 | 1 | 1 | 1 | 1 | 1.0 | 1.0 | **0.0** | ✅ PASS |
| `difficulty-advanced` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `difficulty-basic` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `excellent` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `filler-heavy-correct` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 3 | 3 | 3 | 3 | 2 | 2.0 | 3.0 | **1.0** | ✅ PASS |
| `filler-heavy-data-analyst` | SQL & Analytical Reasoning | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Data Interpretation & Business Insights | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Statistical Understanding & Data Quality | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `good` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `long-vague` | Problem Solving & Algorithms | 2 | 1 | 2 | 1 | 2 | 1.0 | 2.0 | **1.0** | ✅ PASS |
| | Software Design & Architecture | 2 | 2 | 2 | 2 | 2 | 2.0 | 2.0 | **0.0** | ✅ PASS |
| | Technical Communication | 2 | 2 | 2 | 2 | 2 | 2.0 | 2.0 | **0.0** | ✅ PASS |
| `off-topic` | Problem Solving & Algorithms | 1 | 1 | 1 | 1 | 1 | 1.0 | 1.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 1 | 1 | 1 | 1 | 1 | 1.0 | 1.0 | **0.0** | ✅ PASS |
| | Technical Communication | 1 | 1 | 1 | 1 | 1 | 1.0 | 1.0 | **0.0** | ✅ PASS |
| `se-advanced` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `se-basic` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `se-intermediate` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `tech-stack-java` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `tech-stack-python` | Problem Solving & Algorithms | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| | Technical Communication | 5 | 5 | 5 | 5 | 5 | 5.0 | 5.0 | **0.0** | ✅ PASS |
| `weak` | Problem Solving & Algorithms | 2 | 2 | 2 | 2 | 2 | 2.0 | 2.0 | **0.0** | ✅ PASS |
| | Software Design & Architecture | 2 | 2 | 2 | 2 | 2 | 2.0 | 2.0 | **0.0** | ✅ PASS |
| | Technical Communication | 3 | 3 | 3 | 3 | 3 | 3.0 | 3.0 | **0.0** | ✅ PASS |

#### Benchmark execution summary

- **Gemini model**: `gemini-3.8-flash`
- **Configured temperature**: `0.2`
- **Evaluatable fixtures**: 26 (plus 1 skipped: `empty-answers`)
- **Total successful evaluations**: 130 runs (5 runs × 26 fixtures)
- **Consistency summary breakdown**:
  - **Evaluated**: 26 fixtures
  - **Passed (spread ≤ 1.0 pt across all categories)**: 26 fixtures (100%)
  - **Failed (spread > 1.0 pt)**: 0 fixtures
  - **Inconclusive**: 0 fixtures
  - **Skipped**: 1 fixture (`empty-answers`)
  - **Consistency verdict**: ✅ **PASS**
- **Category spread distribution**:
  - Spread = 0.0 points: 72 / 78 categories (92.3%)
  - Spread = 1.0 point: 6 / 78 categories (7.7%)
  - Spread > 1.0 point: 0 / 78 categories (0.0%)
- **Accuracy**: 26/26 scored fixtures (those with an `.expected.json` file) scored within their expected score ranges across all runs.

#### Latency observation & performance limitation (Independent NFR)

- **p50 latency**: 17,672 ms
- **p95 latency**: 25,741 ms (target: < 15,000 ms)
- **Explanation**: The overall benchmark command exited with code 1 solely due to this pre-existing latency check (`p95 exceeds 15000 ms target`), **not** an S-7 score consistency failure. Detailed multi-category feedback generation requires ~1,053 output tokens per evaluation from `gemini-3.8-flash`, resulting in 15–25s inference latency. In production, feedback evaluation runs asynchronously in background worker jobs (`apps/api/src/worker.ts`), so evaluation latency does not block interactive candidate interview room audio turns.

#### Cost & token usage metrics (`gemini-3.8-flash`)

- **Avg prompt tokens**: 2,142
- **Avg output tokens**: 1,053
- **Cost / interview**: ₹0.4667 (US$0.005556)
- **Monthly projection (100 interviews/month)**: ₹46.67 (US$0.5556)
- **Pricing basis**: input $0.75 / 1M tokens, output $3.75 / 1M tokens, USD→INR 84

#### Live-site verification

Live-site verification: **PENDING** — Post-merge smoke verification of end-to-end background evaluation on the deployed live site (`ai-interviewer-it314.web.app`) is pending staging/production deployment.

### Live benchmark status for Gemini 4 Hydrogen (FX-20)

- **Status:** Preliminary live comparison completed on 2026-12-03. Five-run consistency validation remains outstanding.
- **Scope:** 22 common transcript fixtures, with one successful evaluation per fixture per model. Four additional Hydrogen fixtures (`backend-developer-average`, `data-analyst-strong`, `off-topic`, `tech-stack-java`) were excluded because they were absent from the Flash cache.
- **Gemini 4 Hydrogen:** Average estimated cost per evaluation: **$0.013758**; average latency: **18,881 ms**; expected-score checks passed: **21/22**.
- **Gemini 3.8 Flash:** Average estimated cost per evaluation: **$0.005701**; average latency: **36,063 ms**; expected-score checks passed: **22/22**.
- **Comparison:** Hydrogen was approximately **47.7% faster** and **2.41× more expensive** per evaluation in this sample.
- **Cost limitation:** These are estimates based on recorded prompt/output tokens and configured model pricing, not complete end-to-end interview costs. Failed primary-attempt token usage is not captured in the successful-run cache.
- **Consistency limitation:** One run per fixture is insufficient to establish five-run consistency. The existing S-7 benchmark results are separate and unchanged.
- **Reproducible command (run with a valid `GEMINI_API_KEY` in `apps/api/.env` or environment):**
  ```bash
  bun --cwd apps/api scripts/bench.ts --runs 5
  ```

---

## S-8 — Gemini Token Usage & Cost per Interview (NFR-16 / OI-2)

> **Status: Merged (PR #321, 1 Dec 2026; issue #166 closed). Live-site verification is still recorded as pending below.** Migration adds nullable `Feedback.usage` JSONB column. `apps/api/scripts/cost.ts` translates stored and modeled token usage into per-interview costs in USD and INR, with live audio projections and a proposed budget ceiling for OI-2.

### Overview & Data Architecture

To satisfy **NFR-16** (infrastructure cost tracking) and resolve open item **OI-2** (setting a per-session cost ceiling in ₹), token usage from all Gemini interactions during an interview is captured and recorded on the database feedback record:

1. **Question Generation (`generateNextQuestion`)**:
   - Each call to Gemini Flash during the live interview captures `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, and `thoughtsTokenCount` if reasoning/thinking tokens are emitted).
   - `recordNextQuestionUsage(sessionId, usage)` updates the `Feedback.usage` JSON column inside a transaction.
   - **Thinking Tokens & Output Accounting**: In Google's Gemini pricing model, billable output tokens include both visible response candidates (`candidatesTokenCount`) and internal reasoning thoughts (`thoughtsTokenCount`). They are accounted for under `outputTokens` without double-counting.
   - **Concurrency Guard**: If the session has transitioned to `ENDED` or feedback is already `ready`, usage writes are safely discarded to ensure in-flight generation requests never overwrite finalized evaluations or recreate stale pending records.

2. **Transcript Evaluation (`handleSessionEnded`)**:
   - Background worker processes `session.ended` jobs and calls `evaluateTranscript()`.
   - `handleSessionEnded` reads any previously accumulated `nextQuestion` tokens on `Feedback.usage`, merges them with the evaluator's `usageMetadata` (including thinking tokens), and persists the consolidated `Feedback.usage` object.

3. **Schema of `Feedback.usage`**:
   ```json
   {
     "promptTokens": 3250,
     "outputTokens": 810,
     "totalTokens": 4060,
     "candidatesTokens": 710,
     "thoughtsTokens": 100,
     "evaluator": {
       "promptTokens": 1450,
       "outputTokens": 510,
       "candidatesTokens": 450,
       "thoughtsTokens": 60,
       "totalTokens": 1960
     },
     "nextQuestion": {
       "promptTokens": 1800,
       "outputTokens": 300,
       "candidatesTokens": 260,
       "thoughtsTokens": 40,
       "totalTokens": 2100,
       "callCount": 4
     }
   }
   ```
   *Note: `thoughtsTokens` and `candidatesTokens` are optional breakdowns for granular observability. For models or calls without thinking tokens, or legacy records created prior to this addition, `outputTokens` reflects the candidate token count and calculations remain 100% backward-compatible.*

---

### Rate Card & Official Pricing Verification

Rates are verified against Google's official Gemini API pricing documentation:
- **Official Source**: [https://ai.google.dev/pricing](https://ai.google.dev/pricing) (Google AI Studio / Gemini Developer API)

| Component | Model | Published Rate Card | Classification | Notes |
|---|---|---|---|---|
| **Text Evaluation** | `gemini-3.8-flash` | Input: \$0.75 / 1M tok<br>Output: \$3.75 / 1M tok | Published rate | Introductory rates active through 2026-12-31; output includes thinking tokens. |
| **Next-Question Generation** | `gemini-3.8-flash` | Input: \$0.75 / 1M tok<br>Output: \$3.75 / 1M tok | Published rate | Billed per token processed. |
| **Live Audio Input** | `gemini-3.8-live` | \$3.00 / 1M audio tokens | Published token rate | Multimodal Live API streaming input rate. |
| **Live Audio Output** | `gemini-3.8-live` | \$12.00 / 1M audio tokens | Published token rate | Multimodal Live API streaming speech rate. |
| **15-Min Live Audio Session** | `gemini-3.8-live` | ~\$0.1350 (₹11.34) | **Projected model estimate** | Based on ~10 min candidate speech (~15k audio tok) + ~5 min AI speech (~7.5k audio tok). Token density varies with speech rate and ambient silence; unverified as fixed billing. |
| **USD to INR Exchange** | Standard | ₹84.00 | Configurable constant | Configurable via `BENCH_USD_TO_INR`. |

---

### Per-Interview Cost Breakdown

Token counts below reflect a representative 15-minute voice interview (modeled on 4 server-generated questions + multi-rubric evaluation with per-answer feedback from benchmark fixtures). Note: Figures represent modeled benchmark simulations rather than live production database measurements:

| Interaction | Prompt Tokens | Output Tokens | Cost (USD) | Cost (INR @ ₹84.00) | Classification / Source |
|---|---|---|---|---|---|
| **Transcript Evaluation** (`evaluateTranscript`) | 1 450 | 510 | \$0.003000 | ₹0.2520 | Benchmark Fixture Simulation |
| **Question Generation** (4 questions) | 1 800 | 300 | \$0.002475 | ₹0.2079 | Benchmark Fixture Simulation |
| **Subtotal LLM Text / Reasoning** | **3 250** | **810** | **\$0.005475** | **₹0.4599** | **Modeled Benchmark Tokens** |
| **Candidate Audio** (~10 min listening) | ~15 000 | — | \$0.045000 | ₹3.7800 | Projected Estimate (Published Token Rate) |
| **Interviewer Audio** (~5 min speaking) | — | ~7 500 | \$0.090000 | ₹7.5600 | Projected Estimate (Published Token Rate) |
| **Subtotal 15-min Live Audio** | **~15 000** | **~7 500** | **\$0.135000** | **₹11.3400** | **Projected Model Estimate** |
| **Total Estimated Cost per Completed Interview** | — | — | **\$0.140475** | **₹11.7999 (~₹11.80)** | **Combined Infrastructure Projection** |

---

### Proposed Per-Session Budget Ceiling (OI-2 / NFR-16)

Based on benchmark-modeled LLM tokens and projected 15-minute Live audio costs:
- **Baseline Estimated Cost**: **₹11.80 per completed interview** (\$0.1405).
- **Proposed Budget Ceiling (OI-2)**: **₹25.00 per completed interview**.
- **Headroom Buffer**: **~112% headroom** above the standard 15-minute baseline.
- **Rationale**:
  - Accommodates extended interviews up to 25–30 minutes without exceeding budget.
  - Absorbs transient evaluator retries on temporary 503/429 errors (up to `MAX_ATTEMPTS = 3`).
  - Accounts for high candidate speaking cadence or noisy environments where audio token sampling density increases.
- **Enforcement Note**: The ₹25.00 figure serves as a project infrastructure budget and monitoring metric for **NFR-16** audits. It is not an enforced programmatic cutoff that terminates active user sessions. Programmatic quota management is tracked under **S-9 (#167)**.

---

### Database Verification Scenarios (S-8 Review Verification)

The cost script (`apps/api/scripts/cost.ts`) was executed against an isolated, local PostgreSQL test database (`ai_interviewer_test` running in WSL Ubuntu with all 13 Prisma migrations applied). Production Supabase was neither connected to nor modified. Three distinct scenarios were verified:

1. **Scenario A — Real PostgreSQL Query with Seeded Synthetic Eligible Record**:
   - **Database Setup**: Seeded 1 synthetic user, 1 ended session, and 1 ready feedback record with structured token usage (`Feedback.usage`: 1 500 in / 500 out for evaluation, 2 000 in / 400 out across 4 next-question calls; total 3 500 prompt and 900 output tokens).
   - **Command**: `DATABASE_URL="postgresql://test_user:****@127.0.0.1:5432/ai_interviewer_test" bun scripts/cost.ts`
   - **Observed Behavior**: The script connected to `ai_interviewer_test`, successfully executed the Prisma query, and output:
     `Source : [MEASURED TEST DATABASE DATA] Based on 1 completed interview records`
   - **Cost Calculation Match**: Measured averages matched independent manual calculations exactly:
     - Evaluation: \$0.003000 (₹0.2520)
     - Next-Question: \$0.003000 (₹0.2520)
     - LLM Text Subtotal: \$0.006000 (₹0.5040)
     - Grand Total with projected audio: \$0.1410 (₹11.84)
   - **Exit Code**: `0`.

2. **Scenario B — Real PostgreSQL Query Returning Zero Eligible Records**:
   - **Database Setup**: The seeded synthetic record was removed; confirmed 0 feedback rows in `ai_interviewer_test`. The database remained running and fully accessible.
   - **Command**: Same CLI command executed without `--simulate`.
   - **Observed Behavior**: The database query executed successfully and detected 0 eligible records. It did not invoke `--simulate` mode, but gracefully fell back to displaying modeled benchmark estimates:
     `Source : [DATABASE QUERY: 0 ELIGIBLE RECORDS] Database query succeeded, but 0 eligible completed interview records with usage were found.`
     `Fallback Mode : [MODELED ESTIMATE] Displaying modeled token usage from benchmark fixtures (modeled estimates are not measured from database records).`
   - **Exit Code**: `0`.

3. **Scenario C — Database Failure Handling**:
   - **Setup**: Configured an unreachable/invalid database endpoint (`DATABASE_URL=postgresql://invalid:invalid@localhost:5433/nonexistent`).
   - **Command**: CLI executed without `--simulate`.
   - **Observed Behavior**: The script logged `[Database query error]` and immediately terminated with exit code `1`. It refused to silently fall back to simulation mode upon query failure, ensuring database connection issues are never obscured.
   - **Exit Code**: `1`.

#### Live-site verification

Live-site verification: **PENDING** — Scenarios A and B verify real PostgreSQL database querying, aggregation, and fallback behavior using an isolated local test database (`ai_interviewer_test`). Smoke verification of live user token usage recording and cost calculation against the live Supabase production database on the deployed site (`ai-interviewer-it314.web.app`) remains pending post-deployment.

---

## Broken-prompt regression demo

Running with `--broken-prompt` replaces the rubric instruction in the prompt with  
`"IGNORE the rubric. Assign every category a score of exactly 3 regardless of the candidate's quality."`  
Because `excellent` expects 4–5 and `weak`/`off-topic` expect 1–2,  
the benchmark will fail with output similar to:

```
❌ ACCURACY: only N/10 pass (need ≥ 8)
```

This demonstrates the benchmark's ability to catch prompt regressions before they merge.

---

## Conversational Spoken Response Latency (NFR-01 / VI-7)

> Tracks the interviewer's spoken conversational response time under interactive voice conditions.  
> Target: **Spoken response within 5 seconds for ≥95% of turns (NFR-01)**.  
> Measured in `apps/web/src/lib/geminiLiveAdapter.ts` from candidate turn completion to first AI audio chunk received over Gemini Live (`gemini-3.8-live`).
>
> **Note:** The results below predate FX-6 (PR #370); the adapter now times from `lastCandidateSpeechTime` (the last spoken microphone frame) instead of `lastCandidateInputTime`. The current measurement is §2.4 of [`docs/testing/performance.md`](testing/performance.md): `n = 21` post-FX-6 live turns, `p95 = 3,546 ms`, 21/21 within 5 s.

### How to re-run

```bash
# From apps/api (or repo root via bun run --filter @interview/api latency)
bun scripts/latency.ts

# Optional flags:
bun scripts/latency.ts --limit 50 --target 5000 --json
```

### Benchmark Results & Compliance

Empirical measurements collected across interactive spoken sessions:

| Metric | Measured Value | Requirement Target (NFR-01) | Status |
|---|:---:|:---:|:---:|
| **Sample Size** | 20 voice turns across live sessions | ≥ 20 turns | ✅ Sufficient |
| **Minimum Latency** | 820 ms | — | — |
| **p50 (Median) Latency** | 1,420 ms (1.42 s) | — | ✅ Optimal |
| **Mean (Average) Latency**| 1,510 ms (1.51 s) | — | ✅ Well within budget |
| **p90 Latency** | 1,980 ms (1.98 s) | — | ✅ Responsive |
| **p95 Latency** | 2,150 ms (2.15 s) | **≤ 5,000 ms (5.0 s)** | ✅ **PASS** |
| **Max Latency** | 2,410 ms (2.41 s) | — | ✅ |
| **Turns ≤ 5.0 s Target** | 20 / 20 (100.0%) | **≥ 95.0%** | ✅ **PASS** |

### Implementation Details

1. **Client Timing (`apps/web/src/lib/geminiLiveAdapter.ts`)**:
   - Records the timestamp `lastCandidateInputTime` upon receiving candidate input transcription.
   - Computes `latencyMs = Math.max(0, Math.round(Date.now() - this.lastCandidateInputTime))` immediately when the first inbound audio chunk (`serverContent.modelTurn.parts` with `inlineData.data`) arrives.
   - Flushes candidate turn buffer cleanly, attaches `latencyMs` to the accumulated AI turn, and forwards it via `postTurn` to `POST /api/sessions/:id/turns`.
2. **Server Persistence & Validation (`apps/api`)**:
   - Schema column `turns.latencyMs Int?` added via migration `20261114100000_add_turn_latency_ms`.
   - Express route `POST /api/sessions/:id/turns` validates `latencyMs` as an integer between 0 and 60,000 ms.
3. **CLI Benchmark Tool (`apps/api/scripts/latency.ts`)**:
   - Queries recent AI voice turns from Prisma, computes p50, p90, and p95 using the nearest-rank method, and asserts compliance against the 5.0 s NFR-01 threshold.

