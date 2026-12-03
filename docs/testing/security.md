# Security Testing Report (`FR-27`, `NFR-07` – `NFR-12`)

- **Branch Audited:** `feat/fr-27-security-testing` (local verification; no commits or pushes performed)
- **Owner / Review Partner:** Vismay (owner) / Prakriti (review partner)
- **Requirements Covered:** `FR-27` (cross-user resource isolation with HTTP 404), `NFR-07` (password hashing/non-recoverable storage), `NFR-08` (encryption in transit / HTTPS), `NFR-09` (third-party provider credential isolation), `NFR-10` (server-side transcript integrity), `NFR-11` (30-day retention purge), `NFR-12` (third-party data minimization)
- **Dependency Commits Verified on Branch:**
  - `FX-13` (`822c5ed`): Added 5 frontend security headers in `firebase.json`.
  - `S-9` (`f1bbc6b`): Added per-user sliding-window rate limiting in `apps/api/src/middleware/rate-limit.ts` and wired it to 4 Gemini-backed endpoints.

---

## 1. Scope and Verification Approach

This security audit verified the actual implementation in `apps/api`, `apps/web`, `firebase.json`, `Dockerfile`, and `.github/workflows/deploy.yml` through:

1. **Code & Configuration Inspection:** Audited authentication middleware (`auth.ts`, `adminAuth.ts`), all Express route handlers (`routes/*.ts`), service/Prisma queries (`services/*.ts`, `errors.ts`), CORS setup (`server.ts`), rate limiting (`middleware/rate-limit.ts`), voice token minting (`voice-provider.service.ts`), retention purge (`retention.service.ts`), frontend Supabase/API clients (`apps/web/src/lib/`), and deployment configs (`firebase.json`, `.github/workflows/deploy.yml`).
2. **Automated API Security Tests (Vitest + Supertest):** Executed existing API tests and added [`apps/api/src/__tests__/security.test.ts`](../../apps/api/src/__tests__/security.test.ts) (42 tests when added in PR #401; 41 on `main` at `fe2c460` by grep count, 17 `it` cases plus 24 `it.each` route cases, after FX-12 removed the `GET /api/insights/:userId` case) with mocked Supabase Auth, multi-user in-memory Prisma query filtering, and mocked Gemini/PDF services.
3. **Environment Constraints:** `TEST_DATABASE_URL` was not configured locally, so the 5 Postgres integration test files (21 tests total) were skipped by Vitest. Live production Cloud Run / Firebase Hosting HTTPS redirects and live Google Gemini Live token single-use enforcement cannot be executed offline against local code alone and are explicitly marked **NOT VERIFIED** below.
4. **Frontend Production Build Secret Scan:** Built `apps/web/dist` via `bun run --filter @interview/web build` and scanned every generated artifact for private key and credential patterns without printing secret values.

---

## 2. Authentication Verification (`NFR-07`, `FR-27`)

### Route Inventory Audit

Inspected [`apps/api/src/server.ts`](../../apps/api/src/server.ts) and all 8 router modules:

- **Public endpoint (1):** `GET /health` — intentionally unauthenticated; returns HTTP `200` (`{ status: 'ok', message: 'Backend is running' }`).
- **Candidate-protected endpoints (24):** All routes under `/api/auth` (2), `/api/resume` + `/api/resume/:id/matches` (6), `/api/sessions` + `/api/sessions/:id/feedback` (12), `/api/insights` (2; FX-12 removed `GET /api/insights/:userId`), and `/api/me` (2) invoke `authenticate` (`createAuthMiddleware()`); since FX-9, `DELETE /api/auth/account` uses `createAuthMiddleware({ skipUserProvisioning: true })`.
- **Admin-protected endpoint (1):** `GET /api/admin/stats` invokes `adminOnly` (`adminAuthenticate` with `unauthorizedStatus: 404` + `requireAdmin`).

### Observed Results

Verified in `security.test.ts`, `auth.test.ts`, `app.test.ts`, and `admin.test.ts`:

- **All 24 candidate-protected routes** reject:
  - Missing `Authorization` header → HTTP `401` (`Authentication required`)
  - Malformed `Authorization` header (`Basic ...`, `Token ...`) → HTTP `401` (`Authentication required`)
  - Empty Bearer token (`Bearer    `) → HTTP `401` (`Authentication required`)
  - Invalid token (`supabase.auth.getUser` returns error) → HTTP `401` (`Invalid or expired token`)
  - Expired JWT (`exp` in past rejected by mocked `supabase.auth.getUser`) → HTTP `401` (`Invalid or expired token`)
  - Verified Supabase user missing `email` → HTTP `401` (`Authenticated user has no email address`)
  - `supabase.auth.getUser` throwing an error → HTTP `401` (`Invalid or expired token`)
- **`GET /api/admin/stats` (`adminOnly`)** returns HTTP `404` (`{ success: false, message: 'Not found' }`)—never `401` or `403`—for missing, malformed, empty-Bearer, invalid, expired, non-admin, and unconfirmed-email-admin tokens.
- **Password Storage (`NFR-07`):** Verified by inspection of `apps/api/prisma/schema.prisma`, `apps/api/src/routes/auth.ts`, and `apps/web/src/context/AuthContext.tsx` that `apps/api` stores no password column in `users` and exposes no password login/signup endpoints; all credential handling and salted password hashing are delegated to Supabase Auth.

---

## 3. Resource Ownership / IDOR Protection (`FR-27`)

Inspected Prisma queries and services across all user-owned models and verified with a multi-user (`user-alice` vs. `user-bob`) in-memory store in `security.test.ts` plus existing route tests (`session.test.ts`, `feedback.test.ts`, `resume-match-api.test.ts`, `insights-route.test.ts`, `me-export.test.ts`, `app.test.ts`):

| Resource | Ownership Enforcement Mechanism | Verified Behavior for Foreign / Nonexistent Resource |
|---|---|---|
| **Sessions** (`GET`, `DELETE`, `POST /turns`, `POST /end`, `PATCH /keep`, `POST /voice-token`, `POST /next-question`) | `getOwnedSession(id, userId)` queries `prisma.session.findFirst({ where: { id, userId } })` and throws `NotFoundError` | HTTP `404` (`Resource not found`); no mutation occurs; `GET /api/sessions` filters `where: { userId }` and excludes foreign sessions |
| **Session Creation (`POST /api/sessions`)** | `CreateSessionInput` Zod schema strips extra fields; `createSession(req.user!.id, ...)` uses authenticated `userId` | Client-supplied `userId` in request body is ignored; session created for authenticated user only (`201`) |
| **Session Feedback** (`GET /feedback`, `POST /feedback/retry`) | Both call `getOwnedSession(sessionId, userId)` before querying/updating `feedback` | HTTP `404` without querying `feedback` or opening `$transaction` |
| **Resumes** (`GET /api/resume/latest`, `GET /api/resume/:id`) | `getUserResourceOr404(prisma.resume.findFirst({ where: { id, userId } }))` (and `{ where: { userId } }` for `/latest`) | HTTP `404`; foreign resume content never returned |
| **Resume Matches** (`POST`, `GET`, `DELETE /api/resume/:id/matches...`) | Checks resume `{ id: resumeId, userId }`, then match `{ id: matchId, resumeId: resume.id, userId }` | HTTP `404` for foreign resume and for foreign match even when combined with caller's own `resumeId` |
| **Improvement Plans** (`GET /api/insights`, `PATCH /api/insights/progress`) | Queries/updates `where: { userId }` for the authenticated user only; a `?userId=` value is ignored (FX-12 removed `GET /api/insights/:userId` and the `requestedUserId` check) | HTTP `404` when the authenticated user has no plan or the action is not in their plan; `GET /api/insights/<otherUserId>` matches no route and gets the JSON `404` |
| **Data Export & GitHub Summary** (`GET /api/me/export`, `GET /api/me/github`) | Queries strictly by authenticated `req.user.id` (`prisma.user.findUnique({ where: { id: userId } })`); ignores query/param overrides | Returns only caller's records (`200`); foreign `?userId=` / `?login=` parameters are ignored |

---

## 4. CORS Verification

Inspected [`apps/api/src/server.ts`](../../apps/api/src/server.ts#L21):

```ts
app.use(cors({ origin: process.env.WEB_ORIGIN || 'http://localhost:5173' }));
```

- **Deployment config:** [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml#L21-L76) defines `PROJECT_ID: ai-interviewer-it314` and passes `WEB_ORIGIN=https://$PROJECT_ID.web.app` (resolving to `https://ai-interviewer-it314.web.app`) via `--set-env-vars` on Cloud Run deploy, so the workflow configures production not to fall back to `http://localhost:5173`. Live Cloud Run runtime environment variables were not queried offline.
- **Verified behavior (`security.test.ts`):**
  - Default mode (`WEB_ORIGIN` unset): `Origin: http://localhost:5173` receives `Access-Control-Allow-Origin: http://localhost:5173` on both `GET` (`200`) and `OPTIONS` preflight (`204`).
  - Unrelated origin (`Origin: https://evil.example.com`): Express `cors` does **not** echo `https://evil.example.com` and does **not** emit `*`; it returns the configured static origin (`http://localhost:5173`), which browsers reject due to origin mismatch.
  - Missing `Origin` header (non-browser clients / health checks): `GET /health` succeeds with HTTP `200`.
  - Production `WEB_ORIGIN` (`https://ai-interviewer-it314.web.app`): `Origin: https://ai-interviewer-it314.web.app` receives `Access-Control-Allow-Origin: https://ai-interviewer-it314.web.app`, while `Origin: http://localhost:5173` is not echoed.

---

## 5. HTTPS & Transport Security (`NFR-08`)

- **Frontend Hosting (`firebase.json`, `.github/workflows/deploy.yml`):** Firebase Hosting serves `apps/web/dist` at `https://ai-interviewer-it314.web.app/`. Managed HTTPS termination and HTTP-to-HTTPS redirection are provided by Firebase Hosting / Google Front End infrastructure.
- **API Hosting (`Dockerfile`, `.github/workflows/deploy.yml`):** `apps/api` runs inside a Cloud Run container listening on HTTP (`0.0.0.0:$PORT`). Cloud Run's managed ingress terminates TLS (`https://ai-interviewer-api-*.a.run.app`) before forwarding requests to the container, and `deploy.yml` injects `VITE_API_URL=${{ env.API_URL }}/api` from `gcloud run services describe --format='value(status.url)'`.
- **Supabase Client (`apps/web/src/lib/supabase.ts`):** `isSupabaseConfigured` validates `^https:\/\/[^/]+\.supabase\.co`.
- **Local Verification Limitation:** Because this task was executed locally without live network probing against deployed Cloud Run / Firebase endpoints, live HTTP-to-HTTPS redirect/rejection behavior on the deployed endpoints is **NOT VERIFIED** in this local run (platform responsibility of Firebase Hosting and Google Cloud Run).

---

## 6. Security Headers Audit (`FX-13` & Express API Hardening)

Frontend static hosting and Express API responses are served from separate origins and must be evaluated independently. In addition to `FX-13` (`822c5ed`) on Firebase Hosting, [`apps/api/src/middleware/security-headers.ts`](../../apps/api/src/middleware/security-headers.ts) and [`apps/api/src/server.ts`](../../apps/api/src/server.ts) now configure API response security headers and disable `X-Powered-By`:

| Header | Frontend Hosting (`firebase.json`) | Express API (`apps/api/src/server.ts`) | Notes |
|---|---|---|---|
| `Content-Security-Policy` | `frame-ancestors 'none'` (**Configured**) | `default-src 'none'; frame-ancestors 'none'` (**Configured**) | Strict API CSP preventing framing/active content without affecting JSON/attachment responses |
| `X-Frame-Options` | `DENY` (**Configured**) | `DENY` (**Configured**) | Configured on both frontend hosting and Express API |
| `Permissions-Policy` | `microphone=(self)` (**Configured**) | Not set (API is non-HTML) | Only needed for browser-rendered frontend pages |
| `X-Content-Type-Options` | `nosniff` (**Configured**) | `nosniff` (**Configured**) | Prevents MIME-type sniffing on both frontend and API |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (**Configured**) | `strict-origin-when-cross-origin` (**Configured**) | Configured on both frontend and API |
| `Strict-Transport-Security` (HSTS) | **Not declared in `firebase.json`** | **Conditional (`max-age=31536000; includeSubDomains`)** | Express emits HSTS only when `NODE_ENV === 'production'` and `req.secure` or `X-Forwarded-Proto: https` (omitted on local HTTP). Live Cloud Run / Firebase edge HTTPS enforcement remains unverified offline. |
| `X-Powered-By` | N/A | **Disabled (`app.disable('x-powered-by')`)** | Express fingerprint header removed |

- **Verification:** `security.test.ts` verified all 4 core API headers and absence of `X-Powered-By` across `200`, `401`, `404`, and `OPTIONS` preflight (`204`) responses, and verified HSTS is omitted on local HTTP (`NODE_ENV=test` and `NODE_ENV=production` without HTTPS) and emitted only for `NODE_ENV=production` with `X-Forwarded-Proto: https`.

---

## 7. Rate Limiting Verification (`S-9`)

Inspected [`apps/api/src/middleware/rate-limit.ts`](../../apps/api/src/middleware/rate-limit.ts) and route registrations:

| Endpoint | Middleware | Expected Limit | Observed Result |
|---|---|---|---|
| `POST /api/sessions/:id/voice-token` | `authenticate`, `voiceTokenLimiter` | 5 req/hr/user | **PASS** — 5 succeed (`200`), 6th returns `429` + `Retry-After` + `X-RateLimit-*`; second user unaffected (`rate-limit.test.ts` + `security.test.ts`) |
| `POST /api/sessions/:id/next-question` | `authenticate`, `nextQuestionLimiter` | 60 req/hr/user | **PASS** — 60 succeed (`200`), 61st returns `429` + `Retry-After` (`rate-limit.test.ts`) |
| `POST /api/resume/analyze` | `authenticate`, `resumeAnalyzeLimiter`, `upload.single('resume')` | 5 req/hr/user | **PASS** — 5 succeed (`200`), 6th returns `429` + `Retry-After` + `X-RateLimit-*`, second user unaffected (`rate-limit.test.ts` + `security.test.ts`) |
| `POST /api/sessions/:id/feedback/retry` | `authenticate`, `feedbackRetryLimiter` | 5 req/hr/user | **PASS** — 5 succeed (`200`), 6th returns `429` + `Retry-After` + `X-RateLimit-*`; second user unaffected (`rate-limit.test.ts` + `security.test.ts`) |

- **Sliding-Window Reset:** Verified in `rate-limit.test.ts` using fake timers: blocked at 59 min (`Retry-After: 60`), allowed after `ONE_HOUR_MS + 1 ms`.
- **Architectural Limitation:** Counters are stored in process memory (`Map<string, number[]>`). With Cloud Run `--max 2` (`.github/workflows/deploy.yml`), a user can reach up to `2 * max` across two instances, and counters reset on cold start or deployment.

---

## 8. Voice Token Security (`NFR-09`, `FR-27`)

Inspected [`apps/api/src/routes/sessions.ts`](../../apps/api/src/routes/sessions.ts#L118-L142) and [`apps/api/src/services/voice-provider.service.ts`](../../apps/api/src/services/voice-provider.service.ts):

1. **What our backend enforces (verified by tests):**
   - Requires valid Supabase Bearer token (`401` on missing/malformed/invalid/expired).
   - Enforces `5 req/hr/user` rate limit (`429`).
   - Calls `getOwnedSession(id, userId)` → returns `404` for foreign/nonexistent sessions without calling `mintVoiceToken`.
   - Checks `session.status === 'LIVE'` → returns `409` for `ENDED` sessions without calling `mintVoiceToken`.
   - Builds interviewer `briefing` server-side (`briefingFor`) and returns only `{ success: true, data: { token } }`.
   - Never returns `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or raw provider errors (`500` generic message, `503` on timeout).
2. **What the provider token request configures (verified via mocked `fetch` in `voice-token.test.ts` & `security.test.ts`):**
   - Calls `https://generativelanguage.googleapis.com/v1beta/auth_tokens` with `x-goog-api-key` header only.
   - Request JSON sets `uses: 1`, `expireTime` (`now + VOICE_TOKEN_TTL_MINUTES`: 20 min since FX-1 / PR #405; 30 min when this audit ran), `newSessionExpireTime` (`now + 2 min`), `bidiGenerateContentSetup` (`model: 'models/gemini-3.8-live'`, `responseModalities: ['AUDIO']`, `systemInstruction`), and `fieldMask`.
3. **What cannot be verified locally:**
   - Whether Google's Gemini Live API rejects token reuse after 1 WebSocket connection, rejects expired tokens after `expireTime`/`newSessionExpireTime`, or enforces `fieldMask` locks on live WebSocket handshakes (**NOT VERIFIED** locally because `fetch` is mocked).

---

## 9. Frontend Build Secret Scan (`NFR-09`)

1. **Source Audit:** Searched `apps/web/src` for `import.meta.env` and `process.env`. Only three public `VITE_` variables are referenced:
   - `VITE_API_URL` (`apps/web/src/lib/api.ts`)
   - `VITE_SUPABASE_URL` (`apps/web/src/lib/supabase.ts`)
   - `VITE_SUPABASE_ANON_KEY` (`apps/web/src/lib/supabase.ts`, public anon/publishable key)
2. **Production Build & Scan:** Ran `bun run --filter @interview/web build` (exit code `0`) and scanned all 8 output files in `apps/web/dist` for `AIza...`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `GITHUB_TOKEN`, `DATABASE_URL`, `ADMIN_EMAILS`, `ghp_`/`github_pat_`, `sk-...`, and `postgres(ql)://`:
   - `apps/web/dist/favicon.svg` (524 bytes): **0 matches**
   - `apps/web/dist/icons.svg` (5,031 bytes): **0 matches**
   - `apps/web/dist/index.html` (1,718 bytes): **0 matches**
   - `apps/web/dist/assets/index-1tWVuYKu.css` (62,132 bytes): **0 matches**
   - `apps/web/dist/assets/index-70w4tAvf.js` (1,519,721 bytes): **0 matches**
   - `apps/web/dist/assets/orb-mcSxNbqc.js` (929,761 bytes): **0 matches**
   - `apps/web/dist/assets/pcmCaptureWorklet-Bvk7AzHb.js` (1,249 bytes): **0 matches**
   - `apps/web/dist/orb/perlin-noise.png` (45,385 bytes): **0 matches**

---

## 10. Automated Verification Summary

*Snapshot from the PR #401 audit run (branch `feat/fr-27-security-testing`, security tests committed in `6ef2052` on 3 Dec 2026); not re-run since. Later PRs changed some totals, e.g. FX-12 removed one `security.test.ts` case. On `main` at `fe2c460`, CI's `check` job (which runs the API tests) passed.*

| Command | Scope | Result |
|---|---|---|
| `bun run --cwd apps/api typecheck` | `@interview/api` (`tsc --noEmit -p .`) | **PASS** (exit code `0`) |
| `bun run typecheck` | Workspace (`@interview/contracts`, `@interview/api`, `@interview/web`) | **PASS** (exit code `0`) |
| `bunx vitest run src/__tests__/security.test.ts` *(run from `apps/api`)* | Security-specific API test suite | **PASS** — 1 file, **42 passed / 42 total** (0 failed, 0 skipped); the file now has 41 tests (grep count) |
| `bunx vitest run src/__tests__/security.test.ts ...` *(13 files, run from `apps/api`)* | `security.test.ts`, `app.test.ts`, `auth.test.ts`, `admin.test.ts`, `voice-token.test.ts`, `session.test.ts`, `feedback.test.ts`, `resume-match-api.test.ts`, `insights-route.test.ts`, `me-export.test.ts`, `errors.test.ts`, `next-question.test.ts`, `transcript-integrity.test.ts` | **PASS** — 13 files, **271 passed / 271 total** (0 failed, 0 skipped) |
| `bunx vitest run src/ --pool=forks --maxWorkers=1 --no-file-parallelism` *(run from `apps/api`)* | Full API Vitest suite (sequential, 38 files) | **PASS (with 5 skipped Postgres integration files)** — **33 test files passed, 5 skipped; 844 tests passed, 21 skipped, 0 failed (865 total)** (`TEST_DATABASE_URL` unset) |
| `bun run --cwd apps/web vitest run src/ --pool=forks --maxWorkers=1 --no-file-parallelism` *(run from repository root)* | Full Web Vitest suite (sequential, 37 files) | **PASS** — **37 test files passed; 571 tests passed, 0 failed** |
| `bun run --filter @interview/web build` | `@interview/web` TypeScript build (`tsc -b`) + Vite production bundle | **PASS** (exit code `0`) |
| Frontend production bundle scan (`apps/web/dist`) | Static pattern scan across all built assets | **PASS** — **8 files scanned, 0 secret-pattern matches** |

---

## 11. Additional Requirements & Unresolved Limitations

- **Transcript Integrity (`NFR-10`):** Verified in `session.test.ts` and `transcript-integrity.test.ts` (4,000-char limit → `400`, `ENDED` session → `409`, server-computed `timestampSec`, unique `(sessionId, turnIndex)` retries). Residual architectural risk documented in [`docs/adr/0012-transcript-integrity.md`](../adr/0012-transcript-integrity.md): live voice audio goes directly from browser to Gemini Live, so a modified client could alter transcribed text before `POST /turns` (and typed mode client `AI` turn restriction is tracked separately).
- **Retention Purge (`NFR-11`):** `retention.service.ts` deletes `ENDED` sessions with `keep: false` and `endedAt < now - 30 days`. Live execution and `retention.integration.test.ts` were skipped locally (`TEST_DATABASE_URL` unset).
- **Third-Party Data Minimization (`NFR-12`):** Audited `fetch`, `axios`, `GoogleGenAI`, and `createClient` usage across `apps/api/src`. External calls go solely to Supabase Auth (`auth.ts`, `github.service.ts`), Google Gemini (`gemini.service.ts`, `interviewer.service.ts`, `evaluator.service.ts`, `insights.service.ts`, `resume-match.service.ts`, `voice-provider.service.ts`), and GitHub public REST API (`github.service.ts`, only for verified GitHub logins); no analytics or telemetry third parties are called.

---

## 12. Final Security Verification Matrix

| Security check | Expected result | Actual verified result | Status |
|---|---|---|---|
| Protected route authentication (24 candidate routes + 1 `adminOnly` route) | `401` on missing, malformed, empty Bearer, invalid, and expired tokens (`404` on `adminOnly`); `/health` public (`200`) | All 24 candidate routes returned `401` across all 6 token failure vectors; `/api/admin/stats` returned `404`; `/health` returned `200` (`security.test.ts`) | **PASS** |
| Password storage (`NFR-07`) | No plaintext or recoverable passwords stored by app | No password fields in Prisma schema or API auth endpoints; delegated to Supabase Auth | **PASS** |
| Resource ownership / IDOR (`FR-27`) | Cross-user and nonexistent resource access returns `404` with no data leak; queries scoped by `userId` | Sessions, turns, feedback, resumes, resume matches, insights, export, and GitHub summary enforced `userId` ownership and returned `404` (`security.test.ts` + route suites) | **PASS** |
| CORS enforcement | Configured `WEB_ORIGIN` allowed; unrelated origins not echoed; non-browser clients allowed; prod sets `WEB_ORIGIN` | Verified default (`http://localhost:5173`) and `https://ai-interviewer-it314.web.app` in `security.test.ts`; `.github/workflows/deploy.yml` sets `PROJECT_ID: ai-interviewer-it314` and `WEB_ORIGIN=https://$PROJECT_ID.web.app` (live Cloud Run env not queried offline) | **PASS** (workflow config & unit tests verified; live runtime env not probed) |
| Production HTTPS / HTTP-to-HTTPS redirect (`NFR-08`) | Web & API served over HTTPS; HTTP redirected or rejected | Repo config delegates TLS to Firebase Hosting and Cloud Run ingress; live TLS/redirect not probed offline | **NOT VERIFIED** |
| Frontend hosting security headers (`FX-13`) | `CSP`, `X-Frame-Options`, `Permissions-Policy`, `X-Content-Type-Options`, `Referrer-Policy` present in `firebase.json`; HSTS verified if enforced | The five FX-13 headers are configured and verified in `firebase.json`; HSTS is not declared in `firebase.json`, and Firebase Hosting edge HSTS behavior has not been independently verified | Five FX-13 headers: **PASS**; HSTS: **NOT VERIFIED** |
| Express API security headers | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, API `CSP`, `X-Powered-By` disabled, conditional production HTTPS `HSTS` | Added [`security-headers.ts`](../../apps/api/src/middleware/security-headers.ts) + `app.disable('x-powered-by')` in [`server.ts`](../../apps/api/src/server.ts); verified across `200`/`401`/`404`/`OPTIONS` (`204`) and conditional `HSTS` in `security.test.ts` (live Cloud Run HTTPS `X-Forwarded-Proto` not verified offline) | **PASS** (local HTTP/proxy logic verified; live Cloud Run HTTPS unverified) |
| Rate limiting (`S-9`) | 5/60/5/5 req/hr/user enforced with `429`, `Retry-After`, `X-RateLimit-*`, per-user isolation, 1h reset | All 4 limits, headers, isolation, and 1h reset passed (`rate-limit.test.ts` + `security.test.ts`) | **PASS** |
| Voice token backend & request config (`NFR-09`) | Auth + `404` foreign + `409` `ENDED` + no leaked keys + `uses: 1`, 20m/2m expiry in request (30m when audited; FX-1 set 20m) | Verified backend checks, key suppression, and `mintVoiceToken` payload (`uses: 1`, `expireTime`, `newSessionExpireTime`) | **PASS** |
| Voice provider live token reuse/expiry enforcement (`NFR-09`) | Live Gemini Live API rejects token reuse and expired tokens | Not testable locally without live Google Gemini Live WebSocket session | **NOT VERIFIED** |
| Frontend build secret scan (`NFR-09`) | Zero server-side keys/secrets in `apps/web/dist` | `bun run --filter @interview/web build` succeeded; all 8 output files had `0` secret matches | **PASS** |
| DB-backed integration tests (`TEST_DATABASE_URL`) | Retention purge (`NFR-11`), cascade delete, job queue against real Postgres | `5` test files (`21` tests) skipped because `TEST_DATABASE_URL` is unset locally | **NOT VERIFIED** |
