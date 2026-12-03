# Performance & Latency Test Report (TS-9)

> Covers **NFR-01** (spoken response ≤ 5.0 s), **NFR-03** (structured feedback ≤ 15.0 s), and **NFR-06** (concurrent request capacity), using zero-dependency `fetch` concurrency testing in `apps/api/scripts/performance.ts` and database telemetry from Supabase Postgres.

---

## 1. How to Re-Run

```bash
# 1. Start the API locally (with worker off for isolated HTTP load testing)
WORKER=off PORT=3009 bun run --cwd apps/api src/server.ts

# 2. Run concurrent load test (adds Authorization header if PERF_AUTH_TOKEN is set)
bun run --filter @interview/api perf --base-url http://localhost:3009 --concurrency 25 --requests 250

# 3. Probe Cloud Run cold start vs. warm responses
bun run --filter @interview/api perf --cold-start https://ai-interviewer-api-bidddpdmba-el.a.run.app --warm-count 5

# 4. Query persisted production latency & feedback timing from Postgres
bun run --filter @interview/api perf --db-metrics
bun run --filter @interview/api latency
```

---

## 2. Empirical Measurements

### 2.1 Local API Concurrent Load (`apps/api/scripts/performance.ts`)

Measured against a local Bun + Express 5 server (`WORKER=off PORT=3009`) across a round-robin mix of `/health` (200) and protected route middleware checks (`/api/auth/me`, `/api/sessions`, `/api/resume/latest`, `/api/insights` returning 401 when unauthenticated; pass `--token <jwt>` for authenticated DB reads).

| Concurrency (`N`) | Total Requests | p50 Latency | p95 Latency | Max Latency | Error Rate | Throughput |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **10 workers** | 100 | 4 ms | 16 ms | 21 ms | **0.0%** (0/100) | 1,680.5 req/s |
| **25 workers** | 250 | 6 ms | 22 ms | 27 ms | **0.0%** (0/250) | 3,006.1 req/s |
| **50 workers** | 500 | 10 ms | 31 ms | 39 ms | **0.0%** (0/500) | 3,925.3 req/s |

### 2.2 Cloud Run Cold Start vs. Warm Requests

Measured against the deployed production API on Google Cloud Run (`asia-south1`, configured with `--min 0 --max 2 --memory 512Mi` in `.github/workflows/deploy.yml`, so containers scale to zero after ~15 minutes of inactivity).

| Probe Phase | Endpoint | Observed Latency | HTTP Status | Errors |
|---|---|---:|:---:|:---:|
| **Cold start (1st request after idle)** | `GET /health` | **3,458 ms** | 200 | 0 |
| **Warm follow-ups (5 sequential hits)** | `GET /health` | **48 ms** p50 / **134 ms** p95 (`[134, 45, 47, 51, 48]` ms) | 200 | 0 / 5 |

### 2.3 Production Feedback Generation Time (**NFR-03**)

Measured directly from production `Feedback` rows (`status = 'ready'`) in PostgreSQL using `Feedback.updatedAt - (Session.endedAt ?? Feedback.createdAt)` (`n = 24` evaluated sessions, bounded to `[0, 600_000]` ms):

| Metric | Measured Value | NFR-03 Target |
|---|:---:|:---:|
| Sample Size | 24 ready feedback records | — |
| Minimum | 3,076 ms (~3.1 s) | — |
| **Mean** | **27,095 ms (27.1 s)** | — |
| **p50 (Median)** | **17,201 ms (17.2 s)** | ≤ 15,000 ms |
| **p95** | **69,111 ms (69.1 s)** | ≤ 15,000 ms (≥ 95%) |
| Maximum | 224,315 ms (224.3 s) | — |
| **Within ≤ 15 s Target** | **10 / 24 (41.7%)** | ≥ 95.0% |

*Analysis:* Shorter sessions finish well within the 15 s target (min `3.1 s`, `10/24` under 15 s), while multi-answer sessions generating full per-answer feedback with Gemini 3.8 Flash thinking tokens—combined with background worker polling/retries (`max 224.3 s`)—push overall median to `17.2 s` and `p95` to `69.1 s`. Because evaluation runs asynchronously via the `session.ended` job worker (with a `60 s` Gemini timeout and exponential backoff), the UI stays non-blocking on `/interview/:id/feedback`.

### 2.4 Conversational Voice Response Latency (**NFR-01**)

- **Pre-FX-6 baseline (`n = 8` early DB turns; `n = 19` total pre-FX-6 turns before `#370`):** Early readings (`p50 = 36 ms`, `p95 = 2,588 ms`, `min = 14 ms` across initial `n = 8`; down to `0–9 ms` on several pre-fix turns) underestimated response latency because `GeminiLiveVoiceAdapter` timed from `serverContent.inputTranscription` arrival instead of candidate speech end (fixed in **FX-6 / PR #370**, merged `2026-12-02T18:10:51Z`).
- **Post-FX-6 empirical measurement (`n = 21` live voice turns after `#370` deploy):** Re-measured across `21` real Gemini Live spoken turns recorded on `2026-12-03` after FX-6 deployed to production:

| Sample Window | Turns (`n`) | Min | Mean | p50 (Median) | p90 | p95 | Max | Within ≤ 5.0 s | NFR-01 Status |
|---|:---:|---:|---:|---:|---:|---:|---:|:---:|:---:|
| **Post-FX-6 live turns (strictly after `#370`)** | **21** | **237 ms** | **2,625 ms** | **2,968 ms** | **3,501 ms** | **3,546 ms** | **3,559 ms** | **21 / 21 (100.0%)** | **Met** |
| **All persisted AI voice turns (`bun run latency`)** | **40** | 0 ms | 1,575 ms | 792 ms | 3,352 ms | 3,501 ms | 3,559 ms | 40 / 40 (100.0%) | **PASSED** |

Zero sub-200 ms readings occurred after FX-6 (`min = 237 ms`), confirming the speech-RMS timer measures genuine candidate-silence-to-first-AI-audio latency well inside the `≤ 5,000 ms` requirement (`p95 = 3,546 ms`).

---

## 3. Non-Functional Requirements Compliance Summary

| Req ID | Requirement | Status | Evidence & Notes |
|---|---|---:|---|
| **NFR-01** | Spoken response ≤ 5.0 s for ≥ 95% of turns | **Met** | Across **`n = 21` post-FX-6 live voice turns**, `100.0%` (`21/21`) responded within `5.0 s` (`p50 = 2,968 ms`, **`p95 = 3,546 ms`**, `max = 3,559 ms`). Full DB query (`n = 40`) via `bun run --filter @interview/api latency` reports `p95 = 3,501 ms` (`100% ≤ 5 s`). |
| **NFR-03** | Structured feedback ≤ 15.0 s for ≥ 95% of sessions | **Not Met** | Only **`10 / 24` (`41.7%`)** production evaluations completed within `15 s` against the `≥ 95%` target (`min = 3.1 s`, `p50 = 17.2 s`, `p95 = 69.1 s`). Async background worker architecture keeps the candidate UI responsive while full per-answer Gemini 3.8 Flash evaluation completes. |
| **NFR-06** | Sustain 100 concurrent interview sessions | **Partly Met / Deferred at 100 Live Streams** | Express API sustains 50 concurrent local workers (`500` requests, `p95 = 31 ms`, `0%` errors, `3,925 req/s`). These requests only hit `/health` and unauthenticated `401` auth checks (§2.1), so no database reads, Supabase token checks or Gemini calls were load-tested. Full 100-user concurrent Gemini Live WebSocket + Cloud Run `--max 2` load testing remains deferred due to student API budget limits. |
