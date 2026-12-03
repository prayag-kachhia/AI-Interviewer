# AI Interviewer — Use Cases Specification (`DC-1`)

> **Document ID:** DC-1 (Issue [#357](https://github.com/prayag-kachhia/AI-Interviewer/issues/357))  
> **Traces to:** [Software Requirements Specification (`docs/requirements.md`)](requirements.md), [Architecture & Design Document (`docs/design.md`)](design.md)  
> **Codebase verified on:** `main` (`fe2c460`)

This document defines the actors, system boundary, UML use-case diagram, and detailed use-case specifications for the **AI Interviewer Platform**, traced directly to Functional Requirements (`FR-01`–`FR-34`) and implemented components on `main`.

---

## 1. UML Use-Case Diagram

![AI Interviewer UML Use-Case Diagram](diagrams/use-case-diagram.png)

*Source vector diagram:* [`docs/diagrams/use-case-diagram.svg`](diagrams/use-case-diagram.svg)

---

## 2. Actors

| Actor | Type | Role & Interaction with System |
|---|---|---|
| **Candidate** | Primary (Human) | Student preparing for technical campus placements. Signs up/in, manages resume & GitHub context, configures & completes voice or typed mock interviews, reviews structured feedback/history, follows improvement roadmaps, and exports/deletes personal data. |
| **Platform Owner** | Primary (Human) | Project team operator listed in `ADMIN_EMAILS`. Reviews aggregated platform usage metrics and role score averages (`/admin`), and oversees retention policy enforcement. Session-duration and token-cost reporting is not built yet (FR-32 is Partial; see UC-16). |
| **Supabase Auth & Postgres** | Secondary (`«system»`) | Manages candidate authentication (email/password, 6-digit email OTP, Google & GitHub OAuth, password-reset email links, admin user deletion) and hosts persistent relational storage (`users`, `resumes`, `sessions`, `turns`, `feedback`, `jobs`, `improvement_plans`, `github_profiles`, `resume_matches`). |
| **Gemini AI (Live & 3.8 Flash)** | Secondary (`«system»`) | External LLM platform: `gemini-3.8-live` powers full-duplex WebSocket spoken interviews (via ephemeral tokens), while `gemini-3.8-flash` handles resume analysis, fallback/typed next-question generation, transcript rubric evaluation, improvement guide generation, and resume-vs-JD matching. Text features can run on Gemini 4 Hydrogen with a Gemini 3.8 Flash fallback (FX-20, #400), but production pins `gemini-3.8-flash` until the five-run consistency check passes. |
| **GitHub REST API** | Secondary (`«system»`) | Public GitHub API queried server-side (`github.service.ts`) after verified GitHub OAuth login to retrieve the candidate's public pull requests and their repositories' details (stars, archived/active status, changed files) for merged-PR analysis. |

---

## 3. Use-Case Coverage Summary

| Use Case | Title | Primary Actor | Secondary Actor(s) | FR Coverage |
|---|---|---|---|---|
| **UC-01** | Register & Sign In (Email / Google / GitHub) | Candidate | Supabase | FR-01, FR-02, FR-05 |
| **UC-02** | Verify Email (OTP) & Reset Password | Candidate | Supabase | FR-01, FR-04 |
| **UC-03** | Sign Out | Candidate | Supabase | FR-03 |
| **UC-04** | Upload & Analyze Resume PDF | Candidate | Gemini AI, Supabase | FR-08 |
| **UC-05** | Match Resume Against Job Description | Candidate | Gemini AI, Supabase | FR-34 |
| **UC-06** | Link GitHub & Analyze Public Contributions | Candidate | GitHub REST API, Supabase | FR-10 |
| **UC-07** | Export or Delete Candidate Account & Data | Candidate | Supabase | FR-28 |
| **UC-08** | Configure Interview Session | Candidate | Supabase | FR-06, FR-07, FR-11 |
| **UC-09** | Conduct Voice Mock Interview | Candidate | Gemini AI, Supabase | FR-09, FR-12, FR-13, FR-14, FR-15, FR-16, FR-17 |
| **UC-10** | Conduct Typed Mock Interview | Candidate | Gemini AI, Supabase | FR-09, FR-13, FR-15, FR-16, FR-17, FR-30 |
| **UC-11** | End Interview Session (Complete / Early Exit) | Candidate | Supabase | FR-18, FR-19, FR-24 |
| **UC-12** | Generate & Retry Structured Rubric Feedback | Candidate *(via worker)* | Gemini AI, Supabase | FR-20, FR-21, FR-23 |
| **UC-13** | View Past Sessions, Transcripts & Results | Candidate | Supabase | FR-22, FR-24, FR-25, FR-26, FR-27 |
| **UC-14** | Mark Session for Retention or Delete Session | Candidate | Supabase | FR-27, FR-28, FR-29 |
| **UC-15** | View & Track Personal Improvement Guide | Candidate | Gemini AI, Supabase | Builds on FR-21, FR-22 *(post-eval insights)* |
| **UC-16** | Monitor Platform Usage, Scores & Token Costs | Platform Owner | Supabase | FR-32 |
| **UC-17** | Purge Expired Un-Kept Sessions (>30 Days) | Platform Owner *(scheduler)* | Supabase | FR-29 *(and NFR-11)* |

> **Scope Notes:**  
> - **FR-31** (*Add/edit/remove roles without code change*) is **Deferred** beyond MVP; roles remain type-safe in `packages/contracts/src/index.ts`.  
> - **FR-33** (*Placement Cell cohort analytics view*) was **Dropped** by the team on 18 Nov 2026 (`#274`).

---

## 4. Detailed Use Cases

### UC-01: Register & Sign In (Email / Google / GitHub)
- **FR IDs Covered:** FR-01, FR-02, FR-05
- **Actors:** Candidate (Primary), Supabase Auth & Postgres (Secondary)
- **Preconditions:** Candidate is on `/login` (`apps/web/src/screens/login/Login.tsx`) and has no active authenticated session (or wishes to re-authenticate).
- **Postconditions:**
  - *Success:* Candidate receives a valid Supabase JWT session stored in `localStorage` ("Stay signed in" checked) or `sessionStorage` (unchecked), application user record is synced via `GET /api/auth/me`, and candidate is navigated to `/dashboard` (or `/verify-email` if newly signed up with unconfirmed email).
  - *Failure:* Error alert displayed; no session token stored.
- **Main Flow:**
  1. Candidate opens `/login` and toggles between **Sign In** and **Sign Up**.
  2. Candidate enters email and password (or selects **Continue with Google** or **Continue with GitHub**).
  3. Candidate chooses whether to keep **Stay signed in** enabled (`authStorage.ts`).
  4. `AuthContext` authenticates with Supabase Auth (`signInWithPassword`, `signUp`, or `signInWithOAuth`).
  5. Browser requests `GET /api/auth/me` with `Authorization: Bearer <jwt>`; `auth.ts` middleware verifies the token and ensures the `User` row exists in Postgres.
  6. Candidate is redirected to `/dashboard`.
- **Alternate Flows:**
  - **A1 (Invalid email or weak password on Sign Up):** Client-side validation (`emailValidation.ts`, `passwordStrength.ts`) prevents submission and displays inline validation hints.
  - **A2 (Incorrect credentials):** Supabase returns auth error; login screen displays safe error message without exposing internal details.
  - **A3 (New email sign-up requires verification):** System redirects candidate to `/verify-email` (**UC-02**).
  - **A4 (Browser closes with "Stay signed in" unchecked):** Token was saved in `sessionStorage`, so the session ends automatically when the browser closes (FR-05).

---

### UC-02: Verify Email (OTP) & Reset Password
- **FR IDs Covered:** FR-01, FR-04
- **Actors:** Candidate (Primary), Supabase Auth & Postgres (Secondary)
- **Preconditions:**
  - *Email Verification:* Candidate signed up with an unverified email and landed on `/verify-email`.
  - *Password Reset:* Candidate requested a password reset on `/login` for a registered email address.
- **Postconditions:**
  - *Email Verification:* Account email is verified via 6-digit OTP and candidate is signed in and routed to `/dashboard`.
  - *Password Reset:* Candidate's password is updated to a strong new password via emailed Supabase reset link and candidate can sign in.
- **Main Flow (Email Verification):**
  1. Supabase dispatches a 6-digit verification OTP to the candidate's email address.
  2. Candidate enters the 6 digits in `VerifyEmail.tsx` (supports paste and digit-by-digit navigation).
  3. `AuthContext` calls `verifyOtp({ email, token, type: 'email' })`.
  4. On success, candidate is redirected to `/dashboard`.
- **Main Flow (Password Reset):**
  1. Candidate selects **Forgot password?** on `/login` and submits their registered email.
  2. Supabase sends a recovery link to the candidate's email (`FR-04` notes recovery uses an emailed link rather than an OTP).
  3. Candidate clicks the link, opening `/reset-password` (`ResetPassword.tsx`) with an active recovery session.
  4. Candidate enters and confirms a new password satisfying password-strength rules; `supabase.auth.updateUser({ password })` saves it.
- **Alternate Flows:**
  - **A1 (Wrong or expired OTP):** Error banner appears; candidate can click **Resend code** or switch to **Edit email** mode to correct a typo.
  - **A2 (Expired or missing recovery link on `/reset-password`):** Screen detects no active recovery session and shows an expired/invalid link banner prompting a new reset request.

---

### UC-03: Sign Out
- **FR IDs Covered:** FR-03
- **Actors:** Candidate (Primary), Supabase Auth (Secondary)
- **Preconditions:** Candidate has an active signed-in session.
- **Postconditions:** Supabase auth session and local/session storage tokens are cleared; protected routes redirect to `/login`.
- **Main Flow:**
  1. Candidate clicks **Sign out** in `Navbar.tsx`.
  2. `AuthContext` invokes `supabase.auth.signOut()` and clears client session state.
  3. Candidate is navigated to `/login` (or landing `/`).
- **Alternate Flows:**
  - **A1 (Network error during remote sign-out):** Client still clears local session tokens and returns candidate to `/login`.

---

### UC-04: Upload & Analyze Resume PDF
- **FR IDs Covered:** FR-08 *(and prepares context for FR-09)*
- **Actors:** Candidate (Primary), Gemini AI (`gemini-3.8-flash`) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate is signed in and on `/dashboard` (or uploads from profile/setup context). Candidate has a valid PDF resume file ≤ 5 MB.
- **Postconditions:** Extracted PDF text and validated `CandidateProfile` JSON are stored in the `resumes` table; candidate's parsed profile summary (`skills`, `projects`, `experience`, `education`) is displayed. Raw PDF binary is discarded from memory and not stored.
- **Main Flow:**
  1. Candidate selects a PDF file via the resume uploader (`Dashboard.tsx`) and submits.
  2. Browser uploads multipart form data to `POST /api/resume/analyze`.
  3. `resume.ts` + `pdf.service.ts` extracts plain text in memory (`pdf-parse`).
  4. `gemini.service.ts` prompts `gemini-3.8-flash` (`getResumeAnalysisPrompt`) to evaluate `looksLikeResume` and extract structured fields validated against `CandidateProfile`.
  5. System persists the `Resume` row (`rawText`, JSON `parsedProfile`) and returns `{ profile, source: 'ai' }` (`200 OK`).
- **Alternate Flows:**
  - **A1 (Missing file or non-PDF upload):** `POST /api/resume/analyze` rejects with HTTP `400`.
  - **A2 (File exceeds 5 MB limit):** Multer rejects oversized upload before parsing.
  - **A3 (Document does not look like a resume, e.g., menu/invoice/blank):** Both AI classifier and heuristic fallback (`isResumeHeuristically`) reject non-resume uploads with HTTP `400` and do not save a row.
  - **A4 (Gemini API unavailable/timeout or invalid JSON):** `analyzeResumeWithAI` automatically falls back to `heuristic.service.ts` (`extractResumeHeuristically`), persists the parsed profile if it looks like a resume, and returns `source: 'heuristic'`.

---

### UC-05: Match Resume Against Job Description
- **FR IDs Covered:** FR-34
- **Actors:** Candidate (Primary), Gemini AI (`gemini-3.8-flash`) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate is authenticated and has at least one uploaded resume (`Resume` row) plus target job description text (1–4,000 characters).
- **Postconditions:** A `ResumeMatch` record containing an overall fit score (0–100), 4 weighted category scores (*Skills match*, *Experience relevance*, *Keyword coverage*, *Education & credentials*), missing keywords, strengths, gaps, and suggestions is stored and returned.
- **Main Flow:**
  1. Candidate submits a job description (and optional company/title) for their resume via `POST /api/resume/:id/matches` (validated by `CreateResumeMatchInput`).
  2. API verifies resume ownership (`getUserResourceOr404` -> `404` if another user's resume).
  3. `resume-match.service.ts` sends prompt-hardened resume data + JD data to `gemini-3.8-flash`.
  4. API computes weighted overall score (`calculateResumeMatchOverallScore`), stores `ResumeMatch` row, and returns `{ match, source: 'ai' }`.
  5. Candidate can list saved matches (`GET /api/resume/:id/matches`) or delete one (`DELETE /api/resume/:id/matches/:matchId`).
- **Alternate Flows:**
  - **A1 (Gemini unavailable, timeout >30s, or invalid schema):** Service falls back transparently to `scoreKeywordResumeMatch` (`resume-match.keywords.ts`) and saves with `source: 'heuristic'`.
  - **A2 (Empty or >4,000-character job description):** Rejected with HTTP `400`.
  - **A3 (Resume or match belongs to another candidate):** Rejected with HTTP `404` (FR-27).
  - **A4 (Web screen):** The dedicated `/resume-match` screen (`RJ-16`, PR #326, merged 2 Dec 2026) runs the same flow from the browser.

---

### UC-06: Link GitHub & Analyze Public Contributions
- **FR IDs Covered:** FR-10
- **Actors:** Candidate (Primary), GitHub REST API (Secondary), Supabase Auth & Postgres (Secondary)
- **Preconditions:** Candidate is signed in and accesses `/profile` (`Profile.tsx`).
- **Postconditions:** Candidate's GitHub OAuth identity is linked in Supabase Auth, a `github.analyze` job executes asynchronously in `worker.ts`, and `GithubProfile` stores the verified login and the candidate's public PRs, each flagged by deterministic meaningfulness rules (unmerged PRs, archived or inactive repositories, typo/README-only, formatting-only and trivial changes are excluded) and, when meaningful, summarized in one line by `gemini-3.8-flash` (JSON mode + Zod validation, with a deterministic fallback).
- **Main Flow:**
  1. On `/profile`, candidate clicks **Link GitHub** (or signs in directly with GitHub OAuth in **UC-01**).
  2. Supabase verifies the GitHub OAuth identity (`githubIdentity.ts`).
  3. On `GET /api/auth/me`, `github.service.ts` detects the verified `githubUsername` and enqueues a `github.analyze` background job (with 24-hour refresh cooldown).
  4. `worker.ts` calls the GitHub REST API to fetch the user's public PRs and their repositories, applies the meaningfulness rules, summarizes each meaningful merged PR via Gemini, and upserts `GithubProfile` in Postgres.
  5. `/profile` shows the verified summary card (meaningful PR count, repository count, one-line summaries) from `GET /api/me/github`, and `briefingFor(session)` passes up to the top 3 highlights to the interviewer (FR-10).
- **Alternate Flows:**
  - **A1 (GitHub API rate limit exceeded):** `GithubRateLimitError` schedules a delayed job retry respecting the GitHub reset timestamp (or bounded exponential backoff).
  - **A2 (Candidate unlinks GitHub before worker runs):** Worker detects unlink and exits cleanly without storing stale data.
  - **A3 (Username spoofing):** Arbitrary unverified username strings are never trusted; GitHub logins are sourced strictly from Supabase-verified OAuth provider metadata.

---

### UC-07: Export or Delete Candidate Account & Data
- **FR IDs Covered:** FR-28
- **Actors:** Candidate (Primary), Supabase Auth & Postgres (Secondary)
- **Preconditions:** Candidate is signed in and on `/profile` (`Profile.tsx`).
- **Postconditions:**
  - *Export:* Candidate downloads `my-data-export.json` containing profile, resumes, sessions, turns, feedback, improvement plan, GitHub profile, and resume matches.
  - *Delete:* All application records (`User` cascade-deletes `Resume`, `Session`, `Turn`, `Feedback`, `Job`, `ImprovementPlan`, `GithubProfile`, `ResumeMatch`) and the Supabase Auth account are permanently deleted; browser session is cleared.
- **Main Flow (Data Export):**
  1. Candidate clicks **Download my data** on `/profile`.
  2. Browser calls `GET /api/me/export` (`me.ts`) with Bearer token.
  3. API returns JSON payload with `Content-Disposition: attachment; filename="my-data-export.json"`.
- **Main Flow (Account Deletion):**
  1. Candidate clicks **Delete Account** on `/profile`.
  2. AlertDialog opens requiring explicit typed confirmation (`DELETE`).
  3. Browser sends `DELETE /api/auth/account` (`auth.ts`).
  4. API deletes the `User` row (cascading to all owned child records) in a Postgres `$transaction`; after it commits, the API calls `supabase.auth.admin.deleteUser(supabaseUserId)`.
  5. Client signs out locally and navigates to `/login`.
- **Alternate Flows:**
  - **A1 (Supabase Admin deletion fails):** The local data stays deleted; the API returns HTTP `500` and the error alert asks the candidate to try again. Retrying with the same Supabase token deletes the Supabase Auth user without re-creating a local user (`FX-9`).
  - **A2 (Typed confirmation mismatch):** Delete confirmation button stays disabled until exact `DELETE` text is entered.

---

### UC-08: Configure Interview Session
- **FR IDs Covered:** FR-06, FR-07, FR-11
- **Actors:** Candidate (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate is signed in and opens `/new-interview` (`NewInterview.tsx`).
- **Postconditions:** A new `Session` row (`status = 'LIVE'`) linked to the candidate's latest `Resume` (if any) and chosen `role`, `focus`, `company`, `level`, `mode` (`voice` or `typed`), and optional `jobContext` (up to 4,000 chars) is created; candidate navigates to `/interview/:sessionId`.
- **Main Flow:**
  1. Candidate selects a required interview **Role** (`software-engineer`, `data-analyst`, or `backend-developer`) from `@interview/contracts`.
  2. Candidate optionally selects a role-specific **Focus** chip, **Experience Level** (`entry` / `mid` / `senior`), **Target Company**, and pastes a **Job Description** (`jobContext`, ≤ 4,000 chars).
  3. Candidate chooses **Interview Mode** (`voice` or `typed`) and, in `voice` mode, optionally tests microphone input levels and switches devices in `MicCheck.tsx`.
  4. Candidate clicks **Start Interview**.
  5. Web app sends `POST /api/sessions` validated by `CreateSessionInput`; server links `latestResume?.id` and returns the created `Session` (`201 Created`).
  6. Candidate enters the live room (`/interview/:sessionId`).
- **Alternate Flows:**
  - **A1 (Unknown role id or focus incompatible with role, or `jobContext` > 4,000 chars):** API rejects with HTTP `400`.
  - **A2 (Candidate has no uploaded resume):** Session is created with `resumeId = null`; interview proceeds using general/role/JD context without failing.

---

### UC-09: Conduct Voice Mock Interview
- **FR IDs Covered:** FR-09, FR-12, FR-13, FR-14, FR-15, FR-16, FR-17 *(also relates to NFR-01, NFR-02, NFR-05, NFR-09)*
- **Actors:** Candidate (Primary), Gemini AI (`gemini-3.8-live` / `gemini-3.8-flash` fallback) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** A `LIVE` voice-mode session exists and candidate is in `/interview/:sessionId` with microphone permission.
- **Postconditions:** Real-time spoken interview runs across 3 progression phases (warm-up, deep-dive, pressure-test, with 2-minute wrap-up cue); every AI and candidate turn is persisted sequentially to Postgres (`turns`) via `POST /api/sessions/:id/turns`.
- **Main Flow:**
  1. `InterviewRoom` (`useInterview.ts`) requests `POST /api/sessions/:id/voice-token`.
  2. Server runs `briefingFor(session)` incorporating role persona, focus, company, level, pasted JD, summarized `CandidateProfile` from resume (FR-09), and recent questions from the candidate's last 3 same-role sessions (`recentQuestions`, FR-16), then mints a single-use ephemeral token locked to `gemini-3.8-live` (`voice-provider.service.ts`).
  3. `GeminiLiveVoiceAdapter` opens a direct bidirectional WebSocket to Gemini Live (`16 kHz PCM` mic capture via `AudioWorklet`, `24 kHz` audio playback).
  4. AI introduces itself and asks the opening question referencing candidate context; after AI finishes playing, if the candidate is silent for 9 seconds, a gentle thinking encouragement cue is sent.
  5. Candidate speaks; `TranscriptAccumulator` merges streaming chunks into finalized turns and posts each turn to `POST /api/sessions/:id/turns` (server assigns monotonic `timestampSec` and `turnIndex`).
  6. If candidate interrupts mid-question (barge-in, FR-14), `PlaybackQueue` halts immediately, flushes the partial AI turn, and processes the candidate's spoken answer.
  7. When ≤ 2 minutes remain (`WRAP_UP_THRESHOLD_SECONDS = 120`), `WRAP_UP_CUE` is sent so AI transitions into closing remarks.
- **Alternate Flows:**
  - **A1 (Gemini Live token/WebSocket failure):** Room disconnects Live adapter and automatically switches to `BrowserWebSpeechVoiceAdapter` + `POST /api/sessions/:id/next-question` (`interviewer.service.ts` on `gemini-3.8-flash`).
  - **A2 (Transient Live drop / `GoAway` message):** `GeminiLiveVoiceAdapter` attempts up to 3 automatic reconnects using its session resumption handle, emitting `RECONNECTING`.
  - **A3 (Both Live and Browser Speech fail):** `VoiceFailureCard` offers **Retry**, **Type instead** (switches session into **UC-10**), or **End Interview**.
  - **A4 (Candidate mutes/unmutes mic or clicks "Type instead" mid-session):** Mute halts audio capture and thinking-silence timer; **Type instead** disconnects adapters cleanly and switches to typed answer input.
  - **A5 (Payload > 4,000 chars or ended session on `POST /turns`):** API rejects with HTTP `400` (`TurnTextTooLongError`) or `409` (`SessionEndedError`).

---

### UC-10: Conduct Typed Mock Interview
- **FR IDs Covered:** FR-09, FR-13, FR-15, FR-16, FR-17, FR-30
- **Actors:** Candidate (Primary), Gemini AI (`gemini-3.8-flash`) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** Session exists with `mode = 'typed'` (or candidate switched dynamically via **Type instead**), `status = 'LIVE'`, and candidate is in `/interview/:sessionId`.
- **Postconditions:** Candidate completes a full interview without microphone/audio hardware; all AI and candidate turns are saved sequentially in Postgres (`turns`).
- **Main Flow:**
  1. `useInterview.ts` detects `mode === 'typed'` and skips microphone/AudioWorklet/Gemini Live initialization.
  2. Because `turns` is empty on start, the hook calls `POST /api/sessions/:id/next-question`.
  3. Server calls `briefingFor(session)` and `interviewer.service.ts` (`gemini-3.8-flash`), persists the opening AI turn in Postgres, and returns it for display in `InterviewerCard` & `TranscriptPanel`.
  4. Candidate types their response in `TypedAnswerBox` (up to 4,000 chars) and clicks **Submit Answer** (or presses submit shortcut).
  5. Web app posts candidate turn via `POST /api/sessions/:id/turns`, then calls `POST /api/sessions/:id/next-question`.
  6. Server includes full session transcript + briefing context to generate the next tailored follow-up (or closing wrap-up when `remainingSeconds <= 120`).
- **Alternate Flows:**
  - **A1 (Session reloaded mid-interview with unanswered AI turn):** Hook displays existing `lastAi.text` without generating a duplicate opening question.
  - **A2 (Client submits empty whitespace or >4,000 chars):** Submit button remains disabled for empty input; API rejects >4,000 chars with HTTP `400`.
  - **A3 (`gemini-3.8-flash` times out >15s):** API returns HTTP `503` (`InterviewerTimeoutError`); UI shows inline error banner without losing previously saved turns.

---

### UC-11: End Interview Session (Complete / Early Exit)
- **FR IDs Covered:** FR-18, FR-19, FR-24
- **Actors:** Candidate (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate has an active `LIVE` session in `/interview/:sessionId` (either the 15-minute timer reaches `00:00`, or the candidate clicks **End Interview**).
- **Postconditions:** In one atomic Postgres `$transaction`, `Session.status` becomes `'ENDED'`, `endedAt` (and optional `endReason`) is recorded, and a `session.ended` row is inserted into `jobs`; candidate is navigated to `/interview/:sessionId/feedback`.
- **Main Flow (Candidate Ends Early or Manually):**
  1. Candidate clicks **End Interview**.
  2. `EndConfirmationDialog` opens displaying remaining time and optional early-end reason radio buttons (*Finished early*, *Technical problem*, *Need to stop*, *Other*, or *Decline to give a reason / Prefer not to say*).
  3. Candidate clicks **Yes, End Interview**.
  4. `useInterview` disconnects active voice adapters, flushes any queued `postTurn` requests, and sends `POST /api/sessions/:id/end` (with optional `endReason`).
  5. API validates `endReason` (`validateEndReason`), updates `Session` and inserts `Job(type = 'session.ended')` atomically, and returns `200 OK`.
  6. Candidate is redirected to `/interview/:sessionId/feedback` (**UC-12** / **UC-13**).
- **Main Flow (Natural Timer Completion):**
  1. Countdown reaches `00:00` (`remainingSeconds === 0`).
  2. `useInterview` automatically calls `handleEndInterview()` without confirmation prompt and transitions to `/interview/:sessionId/feedback`.
- **Alternate Flows:**
  - **A1 (Candidate cancels dialog via "Continue Interview" or `Escape`):** Dialog closes and the live interview continues uninterrupted.
  - **A2 (Invalid `endReason` string):** API rejects with HTTP `400` (`InvalidEndReasonError`).
  - **A3 (Session already `ENDED` or belongs to another user):** API rejects with HTTP `409` (`SessionEndedError`) or `404` (FR-27).

---

### UC-12: Generate & Retry Structured Rubric Feedback
- **FR IDs Covered:** FR-20, FR-21, FR-23 *(and NFR-03, NFR-04)*
- **Actors:** Candidate *(triggers via UC-11 / Retry button)*, Gemini AI (`gemini-3.8-flash`) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** A `session.ended` job exists for an `ENDED` session.
- **Postconditions:**
  - *Success:* `Feedback` record is saved with `status = 'ready'`, overall summary, per-category scores (`1–5`, comment, strengths, improvements, verbatim candidate quote), per-answer feedback breakdown, and Gemini token `usage` metrics; an `insights.refresh` job is queued.
  - *Failure:* Transcript remains intact; `Feedback.status` becomes `'failed'` (with error reason) after transient retries are exhausted.
- **Main Flow:**
  1. `worker.ts` polls `jobs` using `SELECT ... FOR UPDATE SKIP LOCKED` and claims the `session.ended` job.
  2. `feedback.service.ts` loads the session's `turns` and delegates to `evaluator.service.ts`.
  3. If candidate turns exist, `buildEvaluationPrompt` loads the role-specific rubric (`rubrics.ts`), STAR behavioral guidance (for behavioral questions only), technical/communication separation rules, and difficulty expectations, then invokes `gemini-3.8-flash` with structured JSON schema (`60s` timeout).
  4. Response is validated by Zod; `Feedback` is saved as `'ready'`, `usage` metadata is recorded, and `insights.refresh` is enqueued (`sessionId` / `userId`).
  5. Meanwhile, `ResultsScreen.tsx` (`useFeedback.ts`) automatically polls `GET /api/sessions/:id/feedback` every few seconds while `status === 'pending'`, displaying a preparation state until feedback renders automatically without manual reload (FR-23).
- **Alternate Flows:**
  - **A1 (Transient Gemini / network error):** Worker increments `attempts` and re-queues `pending` job (up to `MAX_ATTEMPTS = 3`) before marking `'failed'`.
  - **A2 (Evaluation fails permanently -> `status = 'failed'`):** `ResultsScreen` shows failure notice and **Try Again** button (`POST /api/sessions/:id/feedback/retry`); server resets feedback to `pending` and enqueues a fresh `session.ended` job in one transaction (returns `409` if feedback is not `'failed'`).
  - **A3 (Transcript has zero candidate turns):** `evaluator.service.ts` fails cleanly with `'no candidate answers'` without spending a Gemini call (refined further in Sprint 6 FX-3).

---

### UC-13: View Past Sessions, Transcripts & Results
- **FR IDs Covered:** FR-22, FR-24, FR-25, FR-26, FR-27
- **Actors:** Candidate (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate is authenticated.
- **Postconditions:** Candidate inspects their own session history, performance trends, structured feedback, and verbatim turn-by-turn transcripts; cross-user access is strictly prevented (`404`).
- **Main Flow:**
  1. Candidate opens `/history` (`HistoryPage.tsx`) or `/dashboard` (`Dashboard.tsx`).
  2. Browser requests `GET /api/sessions`; server returns only sessions matching `req.user.id`, ordered newest first, including `feedbackStatus`, `overallScore`, `categoryScores`, and `endedEarly`.
  3. History screen displays session cards, performance-over-time graph (`recharts`), category trend charts, and achievement badges.
  4. Candidate clicks any session to open `/interview/:sessionId/feedback` (`ResultsScreen.tsx`).
  5. `ResultsScreen` loads session metadata with its turns (`GET /api/sessions/:id`) and feedback (`GET /api/sessions/:id/feedback`), rendering overall score, radar chart (`recharts`), per-category cards with quotes/tips, per-answer expandable breakdown, transcript drawer/panel, and Markdown export (`Download Markdown`).
- **Alternate Flows:**
  - **A1 (Candidate requests another user's `sessionId`):** `getOwnedSession(id, userId)` returns `null` -> HTTP `404` across `GET /sessions/:id` (which includes the turns) and `GET /sessions/:id/feedback` (never `403`, per FR-27).
  - **A2 (No sessions completed yet):** Dashboard and History render clean empty states with CTA to start the first mock interview.

---

### UC-14: Mark Session for Retention or Delete Session
- **FR IDs Covered:** FR-27, FR-28, FR-29
- **Actors:** Candidate (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate is authenticated and viewing `/history` or `/interview/:sessionId/feedback`.
- **Postconditions:**
  - *Keep:* `Session.keep` toggles to `true` (exempt from automated 30-day retention purge).
  - *Delete:* Target `Session` and its cascaded `Turn`, `Feedback`, and `Job` rows are permanently removed.
- **Main Flow (Keep Toggle):**
  1. On `ResultsScreen`, candidate clicks **Keep interview** (`keep` toggle; the button then reads **Unkeep interview**).
  2. Web app calls `PATCH /api/sessions/:id/keep` with `{ keep: true }`.
  3. Server verifies ownership (`getOwnedSession`), updates `session.keep`, and returns updated session.
- **Main Flow (Delete Session):**
  1. On `HistoryPage` (row delete button) or `ResultsScreen`, candidate clicks **Delete interview**.
  2. Confirmation `AlertDialog` opens; candidate confirms deletion.
  3. Web app sends `DELETE /api/sessions/:id`; server verifies ownership and deletes the session (cascading turns, feedback, jobs).
  4. UI removes the session from the list or navigates back to `/history`.
- **Alternate Flows:**
  - **A1 (Invalid `keep` body):** API rejects non-boolean `keep` with HTTP `400`.
  - **A2 (Another user's `sessionId`):** API returns HTTP `404` (FR-27).

---

### UC-15: View & Track Personal Improvement Guide
- **FR IDs Covered:** Builds on FR-20, FR-21, FR-22 *(personalised recurring weaknesses & roadmap delivered in Sprint 4–5: V-2..V-7)*
- **Actors:** Candidate (Primary), Gemini AI (`gemini-3.8-flash`) (Secondary), Supabase Postgres (Secondary)
- **Preconditions:** Candidate has completed one or more evaluated interview sessions (triggering `insights.refresh`), and navigates to `/guide` (`GuidePage.tsx`).
- **Postconditions:** Candidate reviews recurring weaknesses, curated learning resources (`resources.ts`), and action roadmap items; toggled checklist completions persist in `ImprovementPlan`.
- **Main Flow:**
  1. Following feedback generation (**UC-12**), `worker.ts` runs `insights.refresh`: `insights.service.ts` analyzes recent feedback scores/improvements via `gemini-3.8-flash` (with heuristic topic aggregation) and updates the candidate's `ImprovementPlan` row.
  2. Candidate opens `/guide`; browser fetches `GET /api/insights`.
  3. Page displays recurring weak topics, prioritized study roadmap steps, and curated learning resources.
  4. Candidate checks/unchecks a roadmap action item (`PATCH /api/insights/progress` with `{ actionId, completed }`); UI updates optimistically and persists progress.
- **Alternate Flows:**
  - **A1 (Candidate has no completed feedback / improvement plan yet):** `GET /api/insights` returns `404`; `GuidePage` renders a helpful empty state encouraging the candidate to complete an interview.
  - **A2 (Checklist update fails):** UI reverts optimistic checkbox state and shows an error alert.
  - **A3 (Cross-user access attempt):** `GET /api/insights` and `PATCH /api/insights/progress` take no user ID; the plan is always looked up for `req.user.id`, so a candidate can never read or change another candidate's plan (FR-27).

---

### UC-16: Monitor Platform Usage, Scores & Token Costs
- **FR IDs Covered:** FR-32 *(and NFR-16 cost visibility)*
- **Actors:** Platform Owner (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Platform Owner is signed in with a verified email present in `ADMIN_EMAILS` environment config (`adminAuth.ts`) and visits `/admin` (`AdminDashboard.tsx`).
- **Postconditions:** Owner views live aggregated platform metrics: total users, interviews per day over the past 14 days, feedback ready/failed counts, and average score by role.
- **Main Flow:**
  1. Platform Owner clicks **Admin** in the navbar (visible when `/api/auth/me` returns `isAdmin: true`) to navigate to `/admin`.
  2. Browser calls `GET /api/admin/stats` (`admin.ts`).
  3. `adminAuth.ts` verifies authenticated user's `email` is verified and listed in `ADMIN_EMAILS`.
  4. `admin.service.ts` aggregates the user count, daily interview counts, feedback status counts, and average scores by role from Postgres and returns `200 OK` (`AdminStats`).
  5. `AdminDashboard.tsx` renders KPI cards, charts (`recharts`), and per-role summary tables.
- **Alternate Flows:**
  - **A1 (Non-admin candidate or unverified email accesses `/api/admin/stats`):** `adminAuth` returns HTTP `404` (conceals admin endpoint existence).
  - **A2 (Non-admin visits `/admin` in browser):** Route guard redirects/hides admin view cleanly.
- **Not built (FR-32 Partial):** The session durations and token costs named in this use case's title (and in the diagram label) are not reported: `AdminStats` has no duration or cost fields. Token usage is stored on `Feedback.usage` and can be priced offline with `apps/api/scripts/cost.ts`, but `/admin` does not show it.

---

### UC-17: Purge Expired Un-Kept Sessions (>30 Days)
- **FR IDs Covered:** FR-29 *(and NFR-11 automated data retention)*
- **Actors:** Platform Owner / Background Worker Scheduler (Primary), Supabase Postgres (Secondary)
- **Preconditions:** Server background worker (`worker.ts`) is running; one or more `ENDED` sessions have `endedAt` older than 30 days (`RETENTION_DAYS = 30`) with `keep = false`.
- **Postconditions:** Expired sessions (where `keep = false` and `status = 'ENDED'`) and their cascaded turns, feedback, and jobs are permanently deleted; sessions with `keep = true` are preserved.
- **Main Flow:**
  1. Daily scheduler in `worker.ts` enqueues a `retention.purge` job once per UTC day (idempotent daily scheduling). The worker runs inside the API process on Cloud Run (`--min 0`), so the job is queued when the first instance runs that day; a session is therefore deleted up to about a day after its 30-day mark, or later on a day with no traffic.
  2. `retention.service.ts` queries `Session` rows whose `endedAt` is older than the 30-day cutoff where `status = 'ENDED'` and `keep = false`.
  3. Expired session rows are deleted cleanly, cascading to `turns`, `feedback`, and `jobs`.
  4. Worker logs count of purged sessions and marks the job complete.
- **Alternate Flows:**
  - **A1 (`session.keep === true`):** Session is excluded from deletion regardless of age (FR-29).
  - **A2 (Session abandoned in `LIVE` status without ever ending):** A `session.sweep` job, queued every 5 minutes (`sweepExpiredLiveSessions` in `session.service.ts`, `FX-1` / PR `#405`), ends `LIVE` sessions past the 15-minute limit plus a 5-minute grace period and queues `session.ended`, so they are graded and then fall under the same 30-day purge.
