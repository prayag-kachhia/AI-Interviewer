# AI Interviewer

Spoken mock interviews with written feedback (**IT314 Software Engineering, DA-IICT — Group 17**). A candidate signs in, uploads a resume, picks a role and holds a 15-minute interview with an AI interviewer, by voice or by typing. When it ends, they get rubric-scored feedback per category, strengths, improvements and per-answer notes, plus a history, progress charts, resume-to-job matching and a personalized improvement guide.

- **Live site:** [https://ai-interviewer-it314.web.app](https://ai-interviewer-it314.web.app)
- **Demo video:** https://youtu.be/Ei8NnLFEOzg
- **User guide:** [docs/user-guide.md](docs/user-guide.md)
- **Contributions:** [docs/contribution.md](docs/contribution.md)
- **Presentation slides:** [docs/presentation/AI-Interviewer-Group17-slides.pdf](docs/presentation/AI-Interviewer-Group17-slides.pdf)

---

## User guide

Full walkthrough with screenshots, limits and troubleshooting: **[docs/user-guide.md](docs/user-guide.md)**.

1. **Sign in** at `/login` with email & password (7-rule strength check + 6-digit email verification code), **Continue with Google**, or **Continue with GitHub**. Use **Stay signed in** to persist the session across browser restarts or **Forgot password?** to reset via `/reset-password`. Switch between the **Swiss**, **Haute** and **Graphite** themes from the navbar.
2. **Upload your resume & explore your profile** on `/dashboard` (PDF up to 5 MB). Gemini parses your profile into `/profile` (with an automatic rule-based fallback badge if AI is unavailable). You can also link GitHub on `/profile` to summarize verified public PRs, export all personal data (`my-data-export.json`), delete your account (`DELETE` confirmation), track **4 achievement badges**, or compare your resume against a job description on `/resume-match`.
3. **Configure an interview** on `/new-interview`: choose **Software Engineer**, **Data Analyst** or **Backend Developer**, an optional focus, company, level (`Entry` / `Mid` / `Senior`), target job description (up to 4,000 chars), and **Voice** (with pre-flight **MicCheck**) or **Typed** mode.
4. **Hold the 15-minute interview** on `/interview/:sessionId`: Gemini Live streams real-time audio directly from your browser with barge-in support, 9-second silence encouragement cues, automatic reconnects, tab-hide pause, and automatic browser-speech or typed fallbacks. Transcript turns save sequentially on the server; click **End Interview** at any time (with an optional early-end reason).
5. **Review feedback, history & improvement guide**:
   - `/interview/:sessionId/feedback` polls automatically for rubric scores (`1–5`), radar chart, transcript quotes, per-answer feedback, **Download Markdown**, **Keep interview** (exempts from automatic 30-day cleanup), **Delete interview**, and **Try again** if evaluation fails.
   - `/history` plots your **Performance Graph** and **Category-wise Trends** (once ≥ 3 sessions are evaluated).
   - `/guide` scores 7 core CS topics (**DBMS, OOP, OS, CN, DSA, SQL, System Design**), provides a checkable study roadmap and links curated resources.
   - Confirmed emails in `ADMIN_EMAILS` can view platform usage stats at `/admin` (returns `404` for all other users).

---

## Local setup

Requires [Bun](https://bun.com) (`1.4.2`, matching [`.bun-version`](.bun-version)) and [Node.js](https://nodejs.org) `24` (the API runs on Bun; Vite, Vitest and the Prisma CLI run on Node). Ask the lead for the development `.env` values; never paste secrets in chat or commit them.

```bash
bun install                                     # installs workspace deps and runs `prisma generate` for apps/api
cp apps/api/.env.example apps/api/.env          # fill in Supabase URL + service-role key, DATABASE_URL, GEMINI_API_KEY
cp apps/web/.env.example apps/web/.env.local    # fill in Supabase URL + anon key, VITE_API_URL
bun run dev                                     # API on http://localhost:3000, web on http://localhost:5173
```

> On Windows Command Prompt, use `copy apps\api\.env.example apps\api\.env` and `copy apps\web\.env.example apps\web\.env.local`.

Open [http://localhost:5173](http://localhost:5173) for the landing page and sign up with a test account. [http://localhost:3000/health](http://localhost:3000/health) answers `{"status":"ok"}` when the API is running.

> **Database safety:** Local development normally points at the shared Supabase Postgres. Use your own test account and never run `prisma migrate dev` or `prisma migrate reset` against the shared database; create schema migrations only against a throwaway local Postgres container.

Before opening a PR:

```bash
bun run typecheck                       # Bun (API) and Vite (web) don't check types, so this is required
bun run test                            # every API and web unit/route/component test (Gemini is mocked)
bun run --filter @interview/web build   # verify production frontend bundle
```

For running database integration tests (`TEST_DATABASE_URL`), creating Prisma migrations in Docker, running the Playwright end-to-end suite (`bun run --filter @interview/web e2e --project=chromium`, as CI does), or running without a Gemini key, see **[docs/guides/local-setup.md](docs/guides/local-setup.md)**.

---

## Production deployment & environment variables

Every merge to `main` triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) (when repository variable `DEPLOY_ENABLED == 'true'`):

1. **Authenticate** to Google Cloud (`ai-interviewer-it314`, region `asia-south1`) using GitHub Workload Identity Federation (no long-lived GCP JSON keys stored in GitHub).
2. **Migrate** the production **Supabase Postgres** database using `bun run --filter @interview/api db:migrate` (`prisma migrate deploy` with the Secret Manager `database-url` session-pooler URL).
3. **Deploy the API + in-process job worker** to **Google Cloud Run** (`ai-interviewer-api`, built from the root [`Dockerfile`](Dockerfile)) with `--no-cpu-throttling --min 0 --max 2 --memory 512Mi` ([ADR-0015](docs/adr/0015-scale-to-zero.md)), then probe `/health`.
4. **Build and publish the web app** to **Firebase Hosting** ([`ai-interviewer-it314.web.app`](https://ai-interviewer-it314.web.app)), baking `VITE_API_URL` to the deployed Cloud Run URL.

Note that Cloud Run's `--set-env-vars` replaces all non-secret variables on every deploy, so production model names and `ADMIN_EMAILS` must be changed in `deploy.yml` / GitHub variables rather than the Cloud Run console. Full operational runbook: **[docs/operations.md](docs/operations.md)**.

### Environment variables

#### API (`apps/api`) — server-only

| Variable | Purpose | Local (`apps/api/.env`) | Production (`deploy.yml` / GCP) |
|---|---|---|---|
| `PORT` | HTTP port (default `3000` locally) | `.env` (optional) | Set automatically by Cloud Run (`8080`) |
| `WEB_ORIGIN` | Allowed browser CORS origin (default `http://localhost:5173`) | `.env` | Set by `deploy.yml` (`https://ai-interviewer-it314.web.app`) |
| `SUPABASE_URL` | Supabase project URL for token verification & admin actions | `.env` (required) | GitHub repo variable `SUPABASE_URL` → `--set-env-vars` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase privilege key (never exposed to browser) | `.env` (required) | GCP Secret Manager `supabase-service-role-key` |
| `DATABASE_URL` | PostgreSQL connection string for Prisma (session pooler in prod) | `.env` (required) | GCP Secret Manager `database-url` |
| `GEMINI_API_KEY` | Server-only Gemini key (resume, evaluation, live tokens, insights) | `.env` (required for AI) | GCP Secret Manager `gemini-api-key` |
| `GITHUB_TOKEN` | Server-only GitHub REST API token for analyzing linked contributions | `.env` (optional) | GCP Secret Manager `github-token` |
| `GEMINI_EVAL_MODEL` | Model for transcript grading (default `gemini-3.8-flash`) | `.env` (optional) | Pinned in `deploy.yml` (`gemini-3.8-flash`) |
| `GEMINI_RESUME_MODEL` | Model for resume parsing & resume match (default `gemini-3.8-flash`) | `.env` (optional) | Pinned in `deploy.yml` (`gemini-3.8-flash`) |
| `GEMINI_INTERVIEWER_MODEL` | Model for `/next-question` fallback/typed mode (falls back to `GEMINI_EVAL_MODEL`) | `.env` (optional) | Pinned in `deploy.yml` (`gemini-3.8-flash`) |
| `GEMINI_LIVE_MODEL` | Model locked into ephemeral Gemini Live voice tokens (default `models/gemini-3.8-live`) | `.env` (optional) | Pinned in `deploy.yml` (`models/gemini-3.8-live`) |
| `GEMINI_INSIGHTS_MODEL` | Model for improvement guide scoring (falls back to `GEMINI_EVAL_MODEL`) | `.env` (optional) | Defaults to `GEMINI_EVAL_MODEL` (`gemini-3.8-flash`) |
| `ADMIN_EMAILS` | Comma-separated confirmed emails allowed to access `/admin` | `.env` (optional) | GitHub repo variable `ADMIN_EMAILS` → `--set-env-vars` |
| `SESSION_MAX_DURATION_MINUTES` | Interview length used for server-side expiry (`409` on late writes) and the abandoned-session sweep (default `15`) | `.env` (optional) | Not set in `deploy.yml` (default `15`) |
| `SESSION_GRACE_PERIOD_MINUTES` | Extra minutes after `SESSION_MAX_DURATION_MINUTES` before a `LIVE` session counts as expired (default `5`) | `.env` (optional) | Not set in `deploy.yml` (default `5`) |
| `WORKER` | Set to `off` to disable the in-process job worker and run `bun run --filter @interview/api worker` separately | `.env` (optional) | Unset (worker runs inside API container) |
| `NODE_ENV` | Runtime environment (`production` enables HSTS on HTTPS & container mode) | Optional | Set in [`Dockerfile`](Dockerfile) (`production`) |
| `TEST_DATABASE_URL` | Disposable Postgres URL for DB queue & cascade tests (never shared DB) | `.env` / shell (tests) | CI `TEST_DATABASE_URL` service container |

#### Web (`apps/web`) — public build-time values (`VITE_*` only)

| Variable | Purpose | Local (`apps/web/.env.local`) | Production (`deploy.yml`) |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL for browser auth | `.env.local` (required) | GitHub repo variable `SUPABASE_URL` |
| `VITE_SUPABASE_ANON_KEY` | Public Supabase anon/publishable key | `.env.local` (required) | GitHub repo variable `VITE_SUPABASE_ANON_KEY` |
| `VITE_API_URL` | API base URL (default `http://localhost:3000/api`) | `.env.local` | Set by `deploy.yml` to `<Cloud Run URL>/api` |

#### CI / Deploy / End-to-End testing

| Variable | Purpose | Where it is set |
|---|---|---|
| `DEPLOY_ENABLED` | Gates production deployment (`true` enables `deploy.yml`) | GitHub repository variable |
| `E2E_EMAIL`, `E2E_PASSWORD` | Dedicated Supabase test account for the Playwright end-to-end CI job | GitHub repository secrets (or local shell for `e2e`) |
| `FAKE_GEMINI_PORT` | Fake Gemini server port for Playwright E2E (`4100`) | Fixed at `4100` by `apps/web/playwright.config.ts`, which passes it to `fake-gemini.ts` |
| `GOOGLE_GEMINI_BASE_URL` | Points `@google/genai` at `fake-gemini.ts` during Playwright E2E | Set automatically by `apps/web/playwright.config.ts` |

---

## Project status

The core application is **deployed and live** on Firebase Hosting and Google Cloud Run across Sprints 1–6:

- **Shipped on `main`:**
  - Supabase Auth (email/password with 7-rule strength check & 6-digit OTP, password recovery, Stay Signed In, Google & GitHub OAuth) and account deletion.
  - PDF resume upload & validation (5 MB limit, non-resume rejection, AI parsing with deterministic fallback), `/profile`, Resume Match (`/resume-match`), verified public GitHub PR contribution summaries, and full JSON data export.
  - Role-based interview setup (role, focus, company, level, job description, pre-flight `MicCheck`, Voice/Typed mode) with server-authored `briefingFor` (3 timed phases, resume, GitHub highlights, job context, and recent-question deduplication).
  - Real-time **Gemini Live** voice interviews (`AudioWorklet`, barge-in, 9 s silence cues, tab-hide pause, reconnects), automatic browser-speech fallback, and full **Typed mode** with sequential server-authoritative turns and 15-minute countdown.
  - Postgres-backed job worker (`session.ended`, `session.sweep`, `insights.refresh`, `retention.purge`, `github.analyze`) with `SKIP LOCKED`, transient/429 retry backoff, role-specific & level-aware evaluation rubrics, per-answer feedback, and failed-feedback retry.
  - Results dashboard (radar chart, category details, transcript, Markdown export, Keep/Delete toggles), History analytics (performance graph, category trends), Dashboard achievement badges, Improvement Guide (`/guide` with progress tracking), Owner `/admin` dashboard, three themes (**Swiss**, **Haute**, **Graphite**), per-user rate limits, security headers, and automated unit, integration, accessibility (`vitest-axe`), Docker, and Playwright E2E checks in CI.
- **Partial, deferred, or open Sprint 6 work:** Tracked transparently in [docs/requirements.md](docs/requirements.md), [docs/not-implemented.md](docs/not-implemented.md), and [docs/sprints/sprint-6.md](docs/sprints/sprint-6.md) (for example, `FR-31`/`NFR-17` dynamic no-code role editor and `NFR-06` 100-concurrent-session load testing are deferred beyond MVP; `FR-33` Placement Cell cohort view was dropped; open Sprint 6 PRs/issues include remaining `TS-*` test reports and `DC-7` demo video).

---

## How it's built

```
packages/contracts   Zod schemas shared by both apps (roles, sessions, turns, feedback, insights, admin, resume-match, github)
apps/api             Express 5 + Prisma 7 on Supabase Postgres, run by Bun
  src/routes         auth, resume, resume-match, sessions, feedback, insights, me (export & GitHub), admin
  src/services       logic, database, and Gemini calls (resume, briefing, interviewer, evaluator, insights, resume-match, github)
  src/worker.ts      job worker (session.ended, session.sweep, insights.refresh, retention.purge, github.analyze); runs inside the API
apps/web             React 19 + Vite + Tailwind CSS v4, three themes (Swiss, Haute, Graphite)
  src/screens        one folder per screen: component, hook, tests
  src/components/ui  shared UI primitives
  src/lib            api.ts (every API call), Gemini Live and browser-speech voice adapters
  e2e/               Playwright end-to-end specs (golden path and other flows) and fake Gemini server
```

- **Voice:** Gemini Live, with audio going straight from the browser to Google using a single-use token from our API (`NFR-09`). Falls back to the browser's own speech, and typed mode works without a microphone.
- **Grading:** a Postgres-backed job queue (`FOR UPDATE SKIP LOCKED`); Gemini returns structured JSON validated against each role's rubric.
- **Deploy:** every merge to `main` runs migrations, deploys the API to Cloud Run, and publishes the web app to Firebase Hosting.

---

## Documentation

| Read | For |
|---|---|
| [docs/user-guide.md](docs/user-guide.md) | End-to-end user manual for candidates and admins |
| [docs/contribution.md](docs/contribution.md) | Team contributions, counted PRs, and effort split |
| [docs/codebase-guide.md](docs/codebase-guide.md) | How everything fits together, where to change things, evaluation Q&A |
| [docs/guides/](docs/guides/) | Local setup, how voice works, adding a role |
| [docs/operations.md](docs/operations.md) | Deploys, settings, secrets, costs, fixing production |
| [docs/design.md](docs/design.md) & [docs/object-design.md](docs/object-design.md) | System architecture, UML class/activity/sequence/ER/state diagrams |
| [docs/use-cases.md](docs/use-cases.md) & [docs/user-stories.md](docs/user-stories.md) | Use cases, UML use-case diagram, and user stories |
| [docs/diagrams/](docs/diagrams/) | UML use-case diagram (PNG and SVG) |
| [docs/adr/](docs/adr/) | Architecture Decision Records for key choices |
| [docs/requirements.md](docs/requirements.md) & [docs/not-implemented.md](docs/not-implemented.md) | SRS, traceability matrix, and partial/deferred/dropped items |
| [docs/evaluation-benchmark.md](docs/evaluation-benchmark.md) & [docs/quality-review.md](docs/quality-review.md) | Feedback consistency benchmark and 20-session quality review |
| [docs/testing/](docs/testing/) | Acceptance, GUI, security, coverage, performance, mutation, white-box and black-box test records |
| [docs/test-plan.md](docs/test-plan.md) & [docs/test-report.md](docs/test-report.md) | Test plan and test execution report |
| [docs/sprints/](docs/sprints/) & [docs/final-sprints.md](docs/final-sprints.md) | Per-sprint delivery records and task catalogue |
| [docs/design/README.md](docs/design/README.md) | UI/UX design notes and screenshots across all three themes |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Workflow, PR standard, review pairs, and AI usage rules |

---

## AI-use disclosure

AI tools were used both in **building the repository** and as **runtime capabilities of the product**:

- **Software development & UI exploration:** Team members used AI coding assistants (including Claude Code, Codex, Cursor, GitHub Copilot, and Gemini/Antigravity) to help scaffold features, write tests, refactor components, and draft documentation, guided by [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md#using-ai-tools). Initial UI direction and design tokens were explored in Google Stitch ([`docs/design/README.md`](docs/design/README.md)). Per team policy, every contributor remains responsible for every line submitted, validates changes locally with `bun run typecheck` and `bun run test` (plus CI/E2E), completes partner PR reviews, and demonstrates understanding in tool-free integration walkthroughs.
- **Application runtime AI:** The live product uses Google Gemini (`gemini-3.8-flash` on the API server for resume parsing, typed/fallback next questions, rubric grading, resume matching, improvement roadmaps, and GitHub PR summarization; `gemini-3.8-live` in the browser via short-lived, server-minted single-use tokens for spoken interviews), backed by deterministic fallbacks (heuristic resume parsing, keyword resume matching, browser speech) and schema validation (Zod).

---

## Rules & license

- **Sign-in is Supabase only.** The browser sends the access token as `Authorization: Bearer <token>`; `apps/api/src/middleware/auth.ts` checks it.
- **Another user's data answers 404, never 403**, so IDs cannot be probed.
- **One definition per shape:** shapes shared by API and web go in `packages/contracts`.
- **Database changes are new Prisma migrations**, created against a local Postgres. Never edit a committed one, and never run `prisma migrate dev` against the shared database.
- **The browser never sees provider API keys or the Supabase service-role key.**
- **Never commit** `.env` files, `dist/` or `node_modules/`.
- Conventional Commits scoped by module: `feat(sessions): …`.
- Licensed under the [MIT License](LICENSE).
