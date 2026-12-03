# AI Interviewer — User Stories & Acceptance Criteria (`DC-1`)

> **Document ID:** DC-1 (Issue [#357](https://github.com/prayag-kachhia/AI-Interviewer/issues/357))  
> **Traces to:** [Software Requirements Specification (`docs/requirements.md`)](requirements.md), [Use Cases (`docs/use-cases.md`)](use-cases.md), [Final Sprints Catalogue (`docs/final-sprints.md`)](final-sprints.md)  
> **Codebase verified on:** `main` (`fe2c460`)  
> **For Acceptance Testing (`TS-7`, #353):** Each implemented story below defines user-observable acceptance criteria verifiable on the deployed site. Stories marked **Not Implemented** (`Dropped`, `Deferred`, or `Open / Pending`) are explicitly highlighted in [Section 7](#7-stories-not-implemented).

---

## Status Legend

| Badge | Meaning |
|---|---|
| **Implemented** | Merged to `main` and verified by automated tests |
| **Partial / Open on Main** | Contract/backend or partial work merged, or Sprint 5 issue still open / awaiting final PR merge |
| **Deferred** | Intentionally postponed beyond MVP with recorded rationale |
| **Dropped** | Explicitly cancelled by the team and excluded from the product |

---

## 1. Sprint 1 — Walking Skeleton & Core Infrastructure

**Sprint Goal:** Establish shared contracts, authentication, Postgres persistence, a working session lifecycle, asynchronous job queue + feedback evaluation, and basic results display.

### US-1.1 — Candidate Sign-Up & Sign-In with Email and Password
- **Story:** As a candidate, I want to register and sign in with my email address and password, so that my practice history and resume remain private to me.
- **Traces to:** `FR-01`, `FR-03`, `NFR-07`, `NFR-08` · **Issues:** `#17` (ID1), `#18` (ID2), `#19` (ID3), `#23`, `#260`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Submitting a valid email and strong password on `/login` creates a Supabase Auth user and sends a 6-digit email OTP verification code (`/verify-email`).
  - Signing in with valid credentials issues a Bearer JWT, creates/syncs the local `User` record via `GET /api/auth/me`, and redirects to `/dashboard`.
  - Clicking **Sign out** clears the browser session and blocks access to protected routes (`401 Unauthorized` on unauthenticated API calls).
  - Passwords are never transmitted to or stored in the Express API database (delegated to Supabase Auth).

### US-1.2 — Role-Selected Session Creation & Persistence
- **Story:** As a signed-in candidate, I want to select an interview role and start a mock interview session, so that questions and transcripts are scoped to a persisted session.
- **Traces to:** `FR-06`, `FR-27` · **Issues:** `#2` (L1), `#10` (LS2), `#24`, `#28`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `/new-interview` lists the roles from `@interview/contracts` (`software-engineer`, `data-analyst`, `backend-developer`).
  - Submitting a valid role creates a `LIVE` `Session` row (`POST /api/sessions` -> `201`) and navigates to `/interview/:sessionId`.
  - Submitting an unknown `roleId` returns HTTP `400`.
  - Fetching, mutating, or listing turns for another user's `sessionId` returns HTTP `404` (never `403`).

### US-1.3 — Scoped Voice Token Minting
- **Story:** As a candidate starting a spoken interview, I want the server to mint a short-lived ephemeral voice token, so that I can stream audio directly without exposing provider API keys to my browser.
- **Traces to:** `FR-12`, `FR-27`, `NFR-09` · **Issues:** `#9` (LS1), `#11` (LS3), `#24`, `#82`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `POST /api/sessions/:id/voice-token` returns HTTP `200` with `{ token }` for an owned `LIVE` session.
  - Calling `/voice-token` for another candidate's session returns HTTP `404`, and for an `ENDED` session returns HTTP `409`.
  - `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` never appear in API responses or client JS bundles.

### US-1.4 — Live Transcript Persistence & Session Completion
- **Story:** As a candidate in a mock interview, I want every spoken or answered turn stored reliably and my session ended cleanly, so that my full transcript is available for evaluation.
- **Traces to:** `FR-18`, `FR-24`, `NFR-10` · **Issues:** `#12` (LS4), `#26`, `#83`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `POST /api/sessions/:id/turns` stores each turn with a server-computed elapsed `timestampSec` and sequential `turnIndex` (disregarding spoofed client timestamps).
  - Ending a session (`POST /api/sessions/:id/end`) atomically sets `status = 'ENDED'`, records `endedAt`, and enqueues a `session.ended` job in the `jobs` table (`200 OK`).
  - Posting turns to an `ENDED` session is rejected with HTTP `409`.

### US-1.5 — Background Evaluation Worker & Live Results Polling
- **Story:** As a candidate who just ended an interview, I want feedback prepared in the background and displayed automatically when ready, so that I do not have to wait on a blocking request or manually reload the page.
- **Traces to:** `FR-20`, `FR-21`, `FR-22`, `FR-23`, `NFR-03`, `NFR-04` · **Issues:** `#13` (FB1), `#14` (FB2), `#15` (FB3), `#16` (FB4), `#25`, `#26`, `#29`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `worker.ts` claims `session.ended` jobs with `SELECT ... FOR UPDATE SKIP LOCKED` so concurrent workers never evaluate the same job twice.
  - While feedback status is `pending`, `/interview/:sessionId/feedback` shows a preparation indicator and polls `GET /api/sessions/:id/feedback` automatically until `ready` or `failed`.
  - When ready, the Results screen displays the summary, rubric scores, strengths, and improvement tips without requiring a page reload.

---

## 2. Sprint 2 — Cloud Deployment & Resume Personalisation Foundation

**Sprint Goal:** Deploy the API worker and SPA to Google Cloud Run and Firebase Hosting with automated database migrations. *(Note: several Sprint 2 functional items were carried forward and completed in Sprints 3–4.)*

### US-2.1 — Automated Cloud Deployment & Schema Migrations
- **Story:** As a platform owner, I want merges to `main` to deploy the web app, API + background worker, and pending database migrations automatically, so that candidates can access a live HTTPS environment without manual server steps.
- **Traces to:** `NFR-08`, `NFR-16` · **Issues:** `#34` (D1), `#35` (D2), `#43` (L1), PR `#46`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Merging to `main` runs `prisma migrate deploy`, deploys the Bun/Express container to Cloud Run (`asia-south1`, `--no-cpu-throttling`), and publishes static assets to Firebase Hosting (`ai-interviewer-it314.web.app`).
  - All production browser traffic uses HTTPS/WSS.
  - `/health` responds with `200 OK` after deployment before frontend publishing proceeds.

---

## 3. Sprint 3 — Real-Time Gemini Voice, Structured Interviewer & Core Reliability

**Sprint Goal:** Deliver real Gemini Live voice interviews with barge-in and session resumption, server-locked briefings with resume personalization, transcript integrity, and clean codebase architecture.

### US-3.1 — Real-Time Voice Interview with Barge-In & Automatic Reconnection
- **Story:** As a candidate taking a spoken interview, I want low-latency voice conversation with natural interruption support and resilience against brief network drops, so that practice feels like a real technical interview.
- **Traces to:** `FR-12`, `FR-14`, `NFR-01`, `NFR-02`, `NFR-05` · **Issues:** `#72` (V1), `#81`, `#91`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `GeminiLiveVoiceAdapter` opens a WebSocket using the single-use token, waits for `setupComplete`, streams 16 kHz PCM audio, and plays 24 kHz AI audio.
  - Speaking while the AI is talking triggers `interrupted`, halting AI playback cleanly and recording the candidate's response.
  - Receiving `GoAway` or encountering a brief disconnect attempts up to 3 automatic reconnects using the stored session-resumption handle (`RECONNECTING` indicator).
  - If Gemini Live cannot connect, the room automatically falls back to `BrowserWebSpeechVoiceAdapter`.

### US-3.2 — Server-Locked Interviewer Briefing & Resume Context
- **Story:** As a candidate with an uploaded resume, I want the AI interviewer to follow a structured interview persona and ask about my real projects and skills, so that my practice is realistic and personalized.
- **Traces to:** `FR-08`, `FR-09`, `FR-13`, `FR-15`, `FR-17`, `DR-01`, `DR-02` · **Issues:** `#87`, `#90`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Uploading a resume PDF (`POST /api/resume/analyze`) extracts structured `CandidateProfile` JSON (`skills`, `projects`, `experience`, `education`) without persisting the raw PDF binary on disk.
  - `briefingFor(session)` compiles role persona, 3-phase timing (`warm-up`, `deep-dive`, `pressure-test`), follow-up instructions, non-repetition rules, and the linked resume summary, locking them into the Gemini Live token.
  - The AI interviewer references at least one specific item from the candidate's resume when a resume is linked.

### US-3.3 — Account Cascade Deletion & Privacy Cleanup
- **Story:** As a candidate who already completed practice sessions, I want deleting my account to remove my profile and all associated interviews cleanly, so that my personal data is completely erased when I leave.
- **Traces to:** `FR-28`, `DR-06` · **Issues:** `#77`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Deleting an account cascades cleanly across `Resume`, `Session`, `Turn`, `Feedback`, and `Job` records without foreign-key constraint errors.

### US-3.4 — Google Sign-In
- **Story:** As a candidate, I want to register and sign in using my Google account, so that I can start practicing without creating another password.
- **Traces to:** `FR-02` · **Issues:** `#96`, `#119`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Clicking **Continue with Google** on `/login` completes Supabase Google OAuth, establishes a session, and lands on `/dashboard`.

---

## 4. Sprint 4 — End-to-End Core Features & Add-Ons

**Sprint Goal:** Ship focus/company/level customization, typed mode, server-side fallback interviewer, no cross-session repeats, per-role rubrics, session history, password reset, GitHub linking, and UI design primitives.

### US-4.1 — Role Focus, Target Company, Seniority Level & Restyled Setup
- **Story:** As a candidate preparing for a specific target role, I want to pick a focus area, target company, and seniority level during interview setup, so that the interview depth and style match my goal.
- **Traces to:** `FR-07`, `NFR-13` · **Issues:** `#132` (P-4), `#133` (P-5), `#134` (P-6), `#135` (P-7), `#136` (P-8)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Choosing a role on `/new-interview` reveals its tailored focus chips, optional experience level (`entry` / `mid` / `senior`), optional company input, and interview mode (`voice` / `typed`).
  - Switching roles clears incompatible focus selections; invalid `focus` / `level` / `mode` inputs return HTTP `400`.
  - Selected `focus`, `company`, and `level` appear in the interviewer briefing.

### US-4.2 — Typed Interview Mode & Server-Side Next-Question Endpoint
- **Story:** As a candidate without a working microphone or in a quiet environment, I want a full typed interview mode backed by the same AI interviewer brain, so that I can complete mock interviews and receive identical feedback without audio hardware.
- **Traces to:** `FR-30`, `FR-13`, `NFR-14` · **Issues:** `#148` (K-3), `#155` (PK-3), `#156` (PK-4)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Selecting **Typed** at setup skips microphone permissions and voice adapters completely, displays a `Typed Mode` badge, requests the opening question from `POST /api/sessions/:id/next-question`, and lets the candidate submit typed answers in `TypedAnswerBox`.
  - Selecting **Type instead** from an active voice session or from `VoiceFailureCard` cleanly disconnects audio adapters and switches seamlessly into typed mode for the rest of the session.

### US-4.3 — Cross-Session Question Non-Repetition
- **Story:** As a returning candidate practicing the same role repeatedly, I want the AI interviewer not to repeat questions from my last 3 sessions, so that every mock interview challenges me with fresh problems.
- **Traces to:** `FR-16` · **Issues:** `#159` (PK-7), `#215`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `recentQuestions(userId, role)` retrieves AI questions asked in the candidate's last 3 sessions for that role and injects them under `PREVIOUSLY ASKED QUESTIONS (DO NOT REPEAT)` in `briefingFor(session)`.

### US-4.4 — Per-Role Rubrics, Technology Independence & Fair Evaluation
- **Story:** As a candidate across different tracks (Software Engineer, Data Analyst, Backend Developer), I want my answers graded against a documented role-specific rubric that values reasoning regardless of language or brevity, so that scores accurately reflect interview performance.
- **Traces to:** `FR-20`, `FR-21`, `NFR-19`, `DR-03`, `DR-04`, `DR-05` · **Issues:** `#93` (PN-1), `#95` (S-4), `#161` (S-1), `#162` (S-2), `#168` (PN-2), `#170` (PN-8)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `getRubric(roleId)` applies distinct category rubrics per role (`rubrics.ts`).
  - Prompts apply STAR criteria only to behavioral questions (never penalizing technical questions for omitting STAR), score technical solutions independently of programming language/stack, and avoid cutting short concise correct answers.
  - Failed feedback jobs caused by transient Gemini errors automatically retry in the worker; permanent failures display a **Try Again** button (`POST /api/sessions/:id/feedback/retry`, `NFR-04`).

### US-4.5 — Session History, Transcript Review & Deletion
- **Story:** As a candidate, I want a history list of all my past mock interviews showing roles, dates, scores, completion status, and transcripts, plus the ability to delete any session, so that I can review or remove my past practice records.
- **Traces to:** `FR-24`, `FR-25`, `FR-26`, `FR-27`, `FR-28` · **Issues:** `#85` (RH-1), `#94` (RH-3), `#97` (VM-2), `#175` (RH-2)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `/history` (`GET /api/sessions`) lists only the authenticated user's sessions with role, date, overall score, feedback status, and early-end indicator.
  - Clicking a completed session opens its full rubric feedback and verbatim transcript panel.
  - Deleting a session permanently removes the session and its cascaded turns, feedback, and jobs.

### US-4.6 — Weaknesses Extraction & Curated Learning Resources
- **Story:** As a candidate completing multiple interviews, I want the system to identify recurring weak areas across sessions and pair them with vetted study resources, so that I know what to study next.
- **Traces to:** Builds on `FR-21`, `FR-22` · **Issues:** `#181` (V-2), `#182` (V-3)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `insights.service.ts` aggregates recurring low-scoring categories/topics after evaluation and links them to curated study links in `resources.ts`.

### US-4.7 — Password Reset, Stay Signed In, Data Export & GitHub Portfolio Link
- **Story:** As a candidate, I want to reset a forgotten password, control whether my login survives closing the browser, export all my platform data, and connect my GitHub account for open-source context, so that I have full account control and richer personalization.
- **Traces to:** `FR-04`, `FR-05`, `FR-10`, `FR-28` · **Issues:** `#192` (VM-9), `#194` (VM-11), `#195` (VM-12), `#197` (RJ-3), `#198` (RJ-4)
- **Status:** **Partial / Open on Main** *(`FR-04` is Partial in the requirements matrix: password reset sends an emailed recovery link via Supabase rather than a 6-digit typed OTP code. The other criteria are implemented.)*
- **Acceptance Criteria:**
  - Unchecking **Stay signed in** persists Supabase tokens in `sessionStorage` so closing the browser clears authentication (`FR-05`).
  - `/reset-password` enforces password strength checks and shows a clear error banner when opened without a valid recovery session.
  - `GET /api/me/export` downloads `my-data-export.json` containing profile, resumes, sessions, turns, feedback, improvement plan, GitHub profile, and resume matches.
  - Linking GitHub via OAuth enqueues `github.analyze`, which flags each public PR with deterministic meaningfulness rules, summarizes each meaningful merged PR with Gemini, and stores them in `GithubProfile` (with 24-hour refresh throttle and rate-limit backoff); `/profile` shows the summary card from `GET /api/me/github`, and up to the top 3 highlights enter the interviewer briefing (`FR-10`, `VM-13` / PR `#396`).

### US-4.8 — Wired Voice Adapter, Live Countdown, Failure Screen & Prompt Guardrails
- **Story:** As a candidate in a live interview, I want clear visual countdown and voice feedback states, resilient fallback options if my mic/connection fails, and protection against off-topic drift, so that sessions remain reliable and focused.
- **Traces to:** `FR-12`, `FR-14`, `FR-17`, `FR-18`, `DR-01`, `DR-02` · **Issues:** `#88` (VI-2), `#89` (K-2), `#141` (VI-8), `#142` (VI-3), `#147` (K-1), `#148` (K-3), `#149` (K-4), `#150` (K-5), `#188` (K-11)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Live countdown warns under 3 min / 1 min and triggers end confirmation modal or automatic end at `00:00`.
  - If both Gemini Live and Web Speech fail, `VoiceFailureCard` offers **Retry**, **Type instead**, and **End Interview**.
  - Briefing guardrails prevent persona breaking, prompt disclosure, or providing solutions directly.

---

## 5. Sprint 5 — Polish, Analytics, Accessibility, Retention & Resume Match

**Sprint Goal:** Ship UI theming/revamp, audio-worklet mic check & latency instrumentation, transcript integrity & early-end reasons, evaluator fairness/per-answer feedback, charts/badges/guide, retention purge/keep, owner dashboard, accessibility & E2E CI, and resume-vs-JD matching.

### US-5.1 — Candidate Job Description Context at Setup & Non-Resume Rejection
- **Story:** As a candidate targeting a specific job posting, I want to paste the job description at interview setup and get immediate validation if I upload a non-resume PDF, so that questions stay relevant to the role and bad uploads are caught early.
- **Traces to:** `FR-11`, `FR-08` · **Issues:** `#160` (PK-9), `#243` (RJ-11)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Optional Job Description textarea (up to 4,000 chars) on `/new-interview` persists as `Session.jobContext` (`400` if longer) and enters the briefing wrapped as untrusted domain data.
  - Uploading a non-resume PDF (such as an invoice, menu, or syllabus) returns HTTP `400` (`looksLikeResume === false`) and is not stored in `resumes`.

### US-5.2 — Transcript Integrity Protection & Early-End Reason
- **Story:** As a candidate or operator, I want transcript payloads validated on the server and optional early-exit reasons captured when ending early, so that evaluations cannot be spoofed and drop-offs are understood.
- **Traces to:** `FR-19`, `NFR-10`, `NFR-01` · **Issues:** `#146` (VI-7), `#154` (K-10), `#158` (PK-6), `#238`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `POST /api/sessions/:id/turns` enforces session ownership (`404`), `LIVE` status (`409`), 4,000-character max text length (`400`), server timestamps, and retry-safe `turnIndex` uniqueness.
  - Clicking **End Interview** opens `EndConfirmationDialog` with radio choices (*Finished early*, *Technical problem*, *Need to stop*, *Other*) plus *Decline to give a reason / Prefer not to say*, persisting valid `endReason` on `Session`.

### US-5.3 — Mic Check, AudioWorklet Capture, Thinking Silence Cue & 2-Min Wrap-Up
- **Story:** As a candidate taking a voice interview, I want to test my mic before starting, get gentle encouragement if I pause to think, and experience a natural 2-minute closing wrap-up, so that sessions never fail on mic issues or end abruptly mid-sentence.
- **Traces to:** `FR-12`, `DR-01`, `NFR-13` · **Issues:** `#143` (VI-4), `#144` (VI-5), `#145` (VI-6), `#151` (K-6), `#152` (K-7), `#153` (K-8)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `MicCheck` displays live audio levels and lets the user switch audio input devices on `/new-interview`.
  - During a voice interview, 9 seconds of silence after AI playback triggers a brief encouragement prompt (`#145`, `#296` fixed).
  - At `≤ 120` seconds remaining, a wrap-up cue tells the interviewer to begin closing (`#151`).

### US-5.4 — Per-Answer Feedback, Radar & Trend Charts, Badges & Markdown Export
- **Story:** As a candidate reviewing my performance, I want answer-by-answer feedback alongside category radar charts, historical score trends, achievement badges, and Markdown export, so that I can inspect specific answers and track progress over time.
- **Traces to:** `FR-21`, `FR-22`, `FR-25`, `FR-26` · **Issues:** `#163`–`#165` (S-5..S-7), `#169` (PN-3), `#171` (PN-4), `#174` (PN-9), `#176`–`#180` (RH-4..RH-8), `#189` (RH-9), `#304`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - `ResultsScreen` shows overall score, category radar chart, strengths/improvements/quotes per rubric category, chronological per-answer expandable feedback cards, and **Download Markdown** button.
  - `/history` renders performance-over-time charts, category trends, delete row action, and unlocked achievement badges.

### US-5.5 — Interactive Improvement Guide & Roadmap Tracking
- **Story:** As a candidate using the improvement guide, I want a prioritized study roadmap backed by my latest interviews where I can check off completed action items, so that my preparation stays organized across sessions.
- **Traces to:** Builds on `FR-21`, `FR-22` · **Issues:** `#183` (V-4), `#184` (V-5), `#185` (V-6), `#186` (V-7)
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Completing feedback automatically enqueues `insights.refresh` to update `ImprovementPlan`.
  - `/guide` renders weaknesses, roadmap steps, and curated resources; toggling checkboxes sends `PATCH /api/insights/progress` and persists across reloads.

### US-5.6 — Keep This Interview & 30-Day Retention Purge
- **Story:** As a candidate, I want to mark specific interviews to be kept beyond 30 days while knowing older unmarked sessions purge automatically, so that I retain important practice records without indefinite data retention.
- **Traces to:** `FR-29`, `NFR-11` · **Issues:** `#190` (VM-6), `#191` (VM-7)
- **Status:** **Implemented** *(Note on `NFR-11`: abandoned `LIVE` sessions are ended by the periodic `session.sweep` job (`FX-1`, PR `#405`) and then fall under the same purge)*
- **Acceptance Criteria:**
  - Toggling **Keep interview** / **Unkeep interview** (`PATCH /api/sessions/:id/keep`) flips `Session.keep`.
  - Daily `retention.purge` job deletes `ENDED` sessions whose `endedAt` is older than 30 days where `keep = false`, leaving `keep = true` sessions untouched.

### US-5.7 — Owner Platform Dashboard & Token Cost Tracking
- **Story:** As the platform owner, I want a protected dashboard reporting session counts, durations, role score averages, and Gemini token costs, so that I can monitor usage and keep spending within our student budget.
- **Traces to:** `FR-32`, `NFR-16` · **Issues:** `#166` (S-8), `#201` (RJ-10)
- **Status:** **Partial / Open on Main** *(`FR-32` is Partial: `/admin` does not show session durations or token costs. Token usage is recorded in `Feedback.usage` and priced offline by `apps/api/scripts/cost.ts`; the `OI-2` ceiling is still a proposal against a modelled cost; endpoint rate limiting `#167` merged in PR `#390`.)*
- **Acceptance Criteria:**
  - Users in `ADMIN_EMAILS` with verified email access `/admin` (`GET /api/admin/stats` -> `200 OK`); any other caller receives HTTP `404`.
  - Dashboard displays KPI metrics (total users, feedback ready/failed counts), a 14-day daily interview chart, and average scores by role.
  - *(Not built)* Session durations and recorded LLM usage/cost figures on the dashboard.

### US-5.8 — Multi-Theme UI Revamp, Accessibility & End-to-End CI Verification
- **Story:** As any candidate (including keyboard and screen-reader users), I want a cohesive, high-contrast interface across Swiss, Haute, and Graphite themes verified by automated accessibility and E2E tests, so that the platform is intuitive and dependable.
- **Traces to:** `NFR-13`, `NFR-14`, `NFR-15` · **Issues:** `#100` (P-18), `#137`–`#140` (P-9..P-12), `#172` (PN-5), `#199` (P-13), `#200` (P-14), `#266` (P-15), `#268` (P-16), `#273` (P-17), `#270`, `#307`
- **Status:** **Implemented**
- **Acceptance Criteria:**
  - Theme switcher persists `swiss`, `haute`, and `graphite` themes with no flash of wrong theme.
  - Automated `vitest-axe` checks pass on 12 of the 14 screens (all but `AdminDashboard` and `ResumeMatch`, which have no axe assertions yet) plus `Navbar` and `ThemeSwitcher`, and `styles.contrast.test.ts` checks pass for all three themes.
  - Playwright golden-path E2E test passes in CI using fake Gemini.

### US-5.9 — Resume-vs-Job-Description Match Comparison
- **Story:** As a candidate applying for a job posting, I want to compare my uploaded resume against a pasted job description and view a weighted fit score, keyword gaps, and tailored suggestions, so that I can improve my resume before interviewing.
- **Traces to:** `FR-34`, `FR-27` · **Issues:** `#292` (RJ-14), `#293` (RJ-15), `#294` (RJ-16)
- **Status:** **Implemented** *(Contracts, Postgres migration, keyword fallback, Gemini grading service, and `POST`/`GET`/`DELETE /api/resume/:id/matches` API are merged on `main`, and the frontend match screen `RJ-16` (PR `#326`) merged on 2 Dec 2026 at `/resume-match`.)*
- **Acceptance Criteria:**
  - `POST /api/resume/:id/matches` accepts 1–4,000 char `jobDescription`, enforces resume ownership (`404`), returns 4 weighted category scores (`0–100`), missing keywords, strengths, gaps, and suggestions, and falls back transparently to `scoreKeywordResumeMatch` if Gemini is unavailable.
  - The `/resume-match` web screen displays saved and new resume match reports to the owning candidate only.

---

## 6. Sprint 6 — Bug Fixes, Prompt Hardening & Acceptance Verification (Active Sprint)

Sprint 6 (`#329`–`#374`) focuses on final bug fixes (`FX-1`–`FX-19`), security/test coverage suites (`TS-1`–`TS-10`), and project documentation (`DC-1`–`DC-9`) before final submission. Notable candidate-facing fixes in Sprint 6 include (status on `main` at `fe2c460`):
- **`#333` (`FX-5`)**: Pass `remainingSeconds` in typed mode `/next-question` calls so typed interviews receive the 2-minute wrap-up cue (`FR-30`, `DR-01`). *Merged in PR `#376`.*
- **`#343` (`FX-15`)**: Reject client-submitted `AI` turns on `POST /turns` in typed mode and make `/next-question` repeat-safe (`NFR-10`). *Merged in PR `#378`.*
- **`#342` (`FX-14`)**: Wrap user-supplied text (resume, JD, company, transcript) in data markers with data-not-instructions rules, 20k char cap, and `CandidateProfile.safeParse` guard in `briefing.service.ts` (`NFR-10`). *Merged in PR `#380`.*
- **`#329`–`#341`, `#344`–`#346`, `#374`**: Server-side abandonment sweep (`FX-1`), hidden-tab pause (`FX-2`), no-answers feedback card (`FX-3`), level-aware grading (`FX-4`), latency timer fix (`FX-6`), retry backoff (`FX-7`), upload 413/400 errors (`FX-8`), safe account delete (`FX-9`), retry ending UI (`FX-10`), 404 page/polish (`FX-11`), dead code/security headers (`FX-12`, `FX-13`), stretch features (`FX-16`–`FX-18`), and chart label fixes (`FX-19`). *All merged except the stretch features `FX-16` (`#344`) and `FX-18` (`#346`).*

---

## 7. Stories Not Implemented

The planned stories / requirements in §7.1–7.2 are **not implemented on `main`** as of this snapshot and **must not be tested as working features in `TS-7`**. §7.3 records items that were open when this list was first written and have since merged:

### 7.1 Dropped
1. **US-X1 — Placement Cell Aggregate Cohort Dashboard (`FR-33`, `OI-6`, Issue `#274` / `RJ-13`) — DROPPED**
   - *Story:* As a Placement Cell coordinator, I wanted an aggregate cohort dashboard showing anonymous interview counts, completion rates, and average category scores (hiding cohorts < 5 candidates).
   - *Reason:* Officially dropped by team decision on **18 Nov 2026** (`#274` closed as *not planned*; `docs/requirements.md` §2.7 & §6).

### 7.2 Deferred Beyond MVP
2. **US-X2 — No-Code Role & Briefing Administration (`FR-31`, `NFR-17`) — DEFERRED**
   - *Story:* As a platform owner, I wanted to add, edit, or delete interview roles and briefings from an admin UI without code changes.
   - *Reason:* Roles and rubrics are centralized in TypeScript (`packages/contracts/src/index.ts`, `briefing.service.ts`, `rubrics.ts`) for strict compile-time safety across API and Web.
3. **US-X3 — 100-Concurrent-Session Load Verification (`NFR-06`) — DEFERRED**
   - *Story:* As an operator, I wanted automated load-test proof that the platform sustains 100 concurrent sessions while meeting the 5-second latency target.
   - *Reason:* Deferred due to student Cloud Run and Gemini API quota/cost constraints.
4. **US-X4 — Gamified Points Store & Dedicated Coding/DSA Round (`docs/final-sprints.md` §8) — DEFERRED**
   - *Story:* As a candidate, I wanted a points-based cosmetic store and a live interactive code-editor DSA interview round.
   - *Reason:* Cut from Sprint 4/5 scope early to protect voice stability, rubric quality, and typed mode reliability.

### 7.3 Planned Sprint 5 Stories Merged After This Document Was First Written
These four items were open when DC-1 was first written and have since merged to `main` (verified at `fe2c460`). They keep their `US-X` IDs so references from the TS-7 acceptance baseline still resolve.

5. **US-X5 — Dedicated "Practise a Weak Topic" Targeted Session (`V-9`, Issue `#187`) — IMPLEMENTED (PR `#383`)**
   - *Story:* As a candidate viewing a weak topic on `/guide`, I wanted a one-click button to launch a targeted mini-interview drilling that specific weakness.
   - *Status:* Issue `#187` closed by PR `#383` (merged 3 Dec 2026); `/guide` now links a weak topic to `/new-interview` with a matching focus.
6. **US-X6 — Judge GitHub Contribution Depth & Inject into Briefing (`VM-13`, Issue `#196`) — IMPLEMENTED (PR `#396`)**
   - *Story:* As a candidate with linked GitHub activity, I wanted the AI interviewer to filter meaningful open-source contributions and ask targeted questions about my merged PRs.
   - *Status:* Issue `#196` closed by PR `#396` (merged 2 Dec 2026): meaningful merged PRs are filtered and summarized, and up to the top 3 highlights enter `briefing.service.ts` (`FR-10`, see `US-4.7`).
7. **US-X7 — Rate-Limit Gemini-Backed API Endpoints (`S-9`, Issue `#167`, `NFR-16`) — IMPLEMENTED (PR `#390`)**
   - *Story:* As a platform owner, I wanted explicit per-user rate limiting on Gemini-backed HTTP endpoints (`voice-token`, `next-question`, `resume/analyze`, `resume/:id/matches`) to cap abuse and LLM spend.
   - *Status:* Issue `#167` closed by PR `#390` (merged 2 Dec 2026): per-user hourly limits cover `voice-token`, `next-question`, `resume/analyze` and `feedback/retry`. `POST /api/resume/:id/matches` also calls Gemini but has no limiter.
8. **US-X8 — Resume-vs-JD Web Screen (`RJ-16`, Issue `#294`, `FR-34`) — IMPLEMENTED (PR `#326`)**
   - *Story:* As a candidate, I wanted a web screen to paste a job description against my resume and inspect my match score, gaps, and suggestions visually.
   - *Status:* Backend (`#292`, `#293`) and the web screen PR `#326` (`apps/web/src/screens/resume-match`, merged 2 Dec 2026) are on `main`; covered by `US-5.9`.
