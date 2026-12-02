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

Measured directly from production `Feedback` rows (`status = 'ready'`) in PostgreSQL using `Feedback.updatedAt - (Session.endedAt ?? Feedback.createdAt)` (`n = 19` evaluated sessions, bounded to `[0, 600_000]` ms):

| Metric | Measured Value | NFR-03 Target |
|---|:---:|:---:|
| Sample Size | 19 ready feedback records | — |
| Minimum | 3,098 ms (~3.1 s) | — |
| **p50 (Median)** | **12,001 ms (12.0 s)** | ≤ 15,000 ms |
| **p95** | **69,111 ms (69.1 s)** | ≤ 15,000 ms (≥ 95%) |
| **Within ≤ 15 s Target** | **10 / 19 (52.6%)** | ≥ 95.0% |

*Analysis:* Typical shorter sessions (~12 s median) finish inside the 15 s target. Multi-answer sessions generating full per-answer feedback with Gemini 3.8 Flash thinking tokens, combined with worker polling intervals or transient retries, push long-tail p95 to ~69 s (which is why evaluation runs asynchronously in background jobs with a 60 s Gemini timeout rather than blocking HTTP requests).

### 2.4 Conversational Voice Response Latency (**NFR-01**)

- **Pre-FX-6 baseline (`n = 8` DB turns before #334 deploy):** `p50 = 36 ms`, `p95 = 2,588 ms` (`min = 14 ms`). Those early sub-100 ms readings were caused by timing from `serverContent.inputTranscription` arrival instead of candidate speech end (fixed in **FX-6 / PR #370**).
- **Post-FX-6 empirical measurement (≥ 10 real voice turns):** *Pending deployment of PR #370 (FX-6) to production, after which `bun run latency` will be re-run over ≥ 10 real turns and recorded here.*

---

## 3. Non-Functional Requirements Compliance Summary

| Req ID | Requirement | Status | Evidence & Notes |
|---|---|---:|---|
| **NFR-01** | Spoken response ≤ 5.0 s for ≥ 95% of turns | **Pending FX-6 re-measurement** | Client timer fixed in FX-6 (#334) to clock from the last PCM speech frame above `SPEECH_RMS_THRESHOLD` to first AI audio chunk; waiting on FX-6 deploy to replace the pre-FX-6 `n = 8` sample (`36 ms` p50). |
| **NFR-03** | Structured feedback ≤ 15.0 s for ≥ 95% of sessions | **Partly Met** | Median completion (`p50 = 12.0 s`) meets 15 s, while 52.6% of all `n = 19` production evaluations finished within 15 s (`p95 = 69.1 s`). Runs asynchronously in the background worker so UI remains responsive. |
| **NFR-06** | Sustain 100 concurrent interview sessions | **Partly Met / Deferred at 100 Live Streams** | Express API sustains 50 concurrent local workers (`500` requests, `p95 = 31 ms`, `0%` errors, `3,925 req/s`). Full 100-user concurrent Gemini Live WebSocket + Cloud Run `--max 2` load testing remains deferred due to student API budget limits. |
