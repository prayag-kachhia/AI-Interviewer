# AI Interview Platform — Requirements Specification & Traceability Matrix

This document is the official Software Requirements Specification (SRS) and Requirements Traceability Matrix for the AI Interview Platform project (IT314, DA-IICT).

> **For PR Authors:** Whenever you implement or modify a requirement, update its row in [Section 6: Requirements Traceability Matrix](#6-requirements-traceability-matrix) with your Issue / PR number, the primary code files, the test files verifying it, and mark its status as **Done** (or **In Progress**).

---

## 1. Stakeholders

| # | Stakeholder | Interest in the system | Standing |
|---|---|---|---|
| **SH-1** | Candidates — students preparing for campus placements | Realistic practice and feedback that shows whether they are improving | Primary user |
| **SH-2** | Recent graduates who completed placements in the last year | Know what real interviews demanded; shape question and rubric content | Informant |
| **SH-3** | Interviewers and recruiters (alumni, industry) | Define what a good answer looks like from the evaluating side | Informant |
| **SH-4** | Placement Cell | Wants students better prepared; may already run mock interviews the system must fit alongside | Institutional stakeholder |
| **SH-5** | Platform owner and maintainer (the project team) | Must run the service within a student budget and keep it maintainable as requirements change | Operator |
| **SH-6** | Institutional data-handling expectations | Candidates' recorded answers are personal data held by a university-adjacent tool | Proxy stakeholder |

---

## 2. Functional Requirements

### 2.1 Account and Access

| ID | Requirement | Priority |
|---|---|---|
| **FR-01** | The system shall allow a candidate to create an account using an email address and password. | Must |
| **FR-02** | The system shall allow a candidate to create an account and sign in using a Google account. | Should |
| **FR-03** | The system shall allow a signed-in candidate to sign out. | Must |
| **FR-04** | The system shall allow a candidate who has forgotten their password to set a new one by confirming a one-time code sent to their registered email address. | Should |
| **FR-05** | The system shall end a candidate’s signed-in session when the browser closes, unless the candidate explicitly chooses to stay signed in. | Should |

### 2.2 Interview Setup

| ID | Requirement | Priority |
|---|---|---|
| **FR-06** | The system shall present a list of available interview roles and allow a candidate to select one before starting a session. | Must |
| **FR-07** | The system shall allow a candidate to select an interview focus within the chosen role. | Should |
| **FR-08** | The system shall allow a candidate to upload a resume file. | Should |
| **FR-09** | The system shall ask at least one question that refers to specific content from an uploaded resume, where a resume has been provided. | Should |
| **FR-10** | The system shall verify GitHub ownership via OAuth linking, analyze public merged PRs on non-archived active repositories using deterministic meaningfulness rules (excluding unmerged, typo/README-only, formatting-only, and trivial changes, as well as legacy rows lacking verified `merged` and `isMeaningful` flags), summarize each meaningful PR via Gemini JSON mode + Zod validation (with deterministic fallback), display the verified summary card (meaningful count, repository count, and one-line summaries) via `GET /api/me/github` on the Profile page with stale-profile protection, and pass up to the top 3 verified highlights into `briefingFor`. | Could |
| **FR-11** | The system shall allow a candidate to paste or upload their own professional profile text for use as question context. | Could |

### 2.3 Conducting the Interview

| ID | Requirement | Priority |
|---|---|---|
| **FR-12** | The system shall conduct a spoken interview in which it asks questions aloud and the candidate answers aloud, without the candidate typing during the session. | Must |
| **FR-13** | The system shall ask at least one follow-up question that refers to the content of the candidate’s immediately preceding answer. | Must |
| **FR-14** | The system shall stop speaking when the candidate begins to speak over it, and shall treat what the candidate then says as their answer to the current question. | Should |
| **FR-15** | The system shall not ask the same question, or a question testing the same specific point, more than once within a single session. | Must |
| **FR-16** | The system shall not repeat a question the same candidate has been asked in their previous three sessions for the same role. | Could |
| **FR-17** | The system shall apply an interviewer persona appropriate to the selected role and focus. | Should |
| **FR-18** | The system shall allow a candidate to end a session at any point before its natural conclusion. | Must |
| **FR-19** | The system shall offer a candidate who ends a session early the option to record a reason, and shall allow them to decline to give one. | Could |

### 2.4 Evaluation and Feedback

| ID | Requirement | Priority |
|---|---|---|
| **FR-20** | The system shall evaluate a completed session against a documented rubric specific to the selected role. | Must |
| **FR-21** | The system shall generate structured feedback for a completed session, stating at minimum the candidate’s strengths and specific areas for improvement. | Must |
| **FR-22** | The system shall display generated feedback to the candidate after the session ends. | Must |
| **FR-23** | The system shall inform the candidate that feedback is being prepared, and shall display it without requiring the candidate to reload or navigate manually. | Should |

### 2.5 History and Candidate Data Control

| ID | Requirement | Priority |
|---|---|---|
| **FR-24** | The system shall store a transcript of each completed session. | Must |
| **FR-25** | The system shall list a candidate’s past sessions with the role, date, and whether the session completed or ended early. | Should |
| **FR-26** | The system shall allow a candidate to view the transcript and feedback of any of their own past sessions. | Should |
| **FR-27** | The system shall prevent any candidate from viewing another candidate’s sessions, transcripts, or feedback. | Must |
| **FR-28** | The system shall allow a candidate to delete any of their own past sessions, including its transcript and any recording. | Must |
| **FR-29** | The system shall allow a candidate to mark a session’s recording and transcript for retention beyond the default retention period. | Could |

### 2.6 Accessibility

| ID | Requirement | Priority |
|---|---|---|
| **FR-30** | The system shall provide a text-entry alternative to speaking, allowing a candidate to complete a full interview session and receive feedback without using a microphone. | Should |

### 2.7 Operator and Institutional

| ID | Requirement | Priority |
|---|---|---|
| **FR-31** | The system shall allow the platform owner to add, edit, or remove an interview role and its interviewer briefing without a code change. | Should |
| **FR-32** | The system shall report to the platform owner the number of sessions run, their durations, and the resulting infrastructure cost over a chosen period. | Should |
| **FR-33** | The system shall show the Placement Cell anonymous, aggregate cohort statistics (interviews per role per week, completion rate, average score per category), shall never reveal an individual candidate’s identity, transcript or scores, and shall hide any group of fewer than 5 candidates. **Dropped on 18 Nov 2026 (see §6).** | Could |
| **FR-34** | The system shall let a candidate compare their uploaded resume with a pasted job description and see a fit score with gaps and suggestions, visible only to them. | Could |

---

## 3. Non-Functional Requirements

### 3.1 Performance

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-01** | When a candidate finishes speaking during a session under normal campus network conditions, the interviewer shall begin its spoken response within 5 seconds, for at least 95% of turns. | Timestamped turn boundaries across 20 recorded sessions | Must |
| **NFR-02** | When a candidate speaks over the interviewer, the interviewer shall stop speaking within 500 ms. | Audio analysis of 50 interruption events | Should |
| **NFR-03** | The system shall display structured feedback within 15 seconds of a session ending, for at least 95% of sessions. | Server-side timing over all sessions in a 2-week window | Must |

### 3.2 Reliability and Capacity

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-04** | If evaluation fails after a session ends, the system shall retain the complete transcript and allow evaluation to be retried without the candidate repeating the interview. | Fault injection: force evaluation failure, confirm transcript intact and retry succeeds | Must |
| **NFR-05** | The system shall recover from a network interruption of up to 10 seconds during a session without losing any part of the transcript recorded before the interruption. | Fault injection on 10 sessions | Should |
| **NFR-06** | The system shall sustain 100 concurrent interview sessions while continuing to meet NFR-01. | Load test | Should |

### 3.3 Security

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-07** | The system shall not store candidate passwords in a recoverable form. Where the system stores credentials itself, it shall use a memory-hard key derivation function with a per-user salt. | Code and configuration review | Must |
| **NFR-08** | All traffic between the candidate’s browser and the system shall be encrypted in transit. | Configuration review; connection inspection | Must |
| **NFR-09** | Credentials for any third-party evaluation or voice provider shall never be transmitted to the browser. | Network inspection of a full session from the client side | Must |
| **NFR-10** | The system shall not accept client-submitted transcript content as the sole basis for evaluation without server-side corroboration. | Attempt to submit a falsified transcript and confirm it does not alter the result | Must |

### 3.4 Privacy

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-11** | The system shall delete a session’s recording and transcript within 30 days of the session, unless the candidate has marked it for retention under FR-29. | Query stored data for records older than 30 days not marked for retention | Must |
| **NFR-12** | The system shall not transmit candidate personal data or session content to any third party other than the evaluation and voice providers required to deliver the service. | Network inspection; review of third-party integrations | Must |

### 3.5 Usability and Accessibility

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-13** | A candidate who has never used the system shall be able to start their first interview session within 5 minutes of arriving, without instruction from anyone. | Observed trial with 5 first-time users; at least 4 succeed unaided | Should |
| **NFR-14** | All non-audio interface elements shall meet WCAG 2.1 Level AA for contrast, keyboard operability, and screen-reader labelling. | Automated accessibility scan plus manual keyboard traversal | Should |
| **NFR-15** | The system shall function on the current and immediately preceding major versions of Chrome, Firefox, Edge, and Safari on desktop. | Manual test matrix before each release | Should |

### 3.6 Cost and Maintainability

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-16** | The average infrastructure cost per completed session shall not exceed the target ceiling (measured in ₹ via FR-32 / OI-2). | Total provider spend divided by completed sessions, monthly | Must |
| **NFR-17** | Adding a new interview role shall require no change to application code outside the role catalogue and its briefing content. | Add a role end to end and inspect the resulting diff | Should |

### 3.7 Interview Quality

| ID | Requirement | Measurement | Priority |
|---|---|---|---|
| **NFR-18** | At least 80% of questions asked in a session shall be judged relevant to the selected role and focus by two independent reviewers applying the rubric. | 20 recorded sessions, two reviewers, disagreements resolved by a third party | Must |
| **NFR-19** | At least 80% of feedback items generated shall be judged specific and actionable, rather than generic, by two independent reviewers applying the rubric. | Same sample and method as NFR-18 | Must |

---

## 4. Domain Requirements

| ID | Requirement | Domain Rationale |
|---|---|---|
| **DR-01** | An interview session shall follow a structure recognizable from campus recruitment: an introduction, one or more question rounds, and a closing. | Practice transfers only if the shape matches the real thing. An open-ended chat rehearses a different activity. |
| **DR-02** | A session’s duration shall be comparable to a real campus interview slot, typically 15 to 45 minutes. | Sustaining composure over a realistic duration is part of what is being practiced. |
| **DR-03** | Interview norms, question types, and evaluation criteria differ by role, and the system shall reflect those differences rather than treating all roles alike. | An observable fact about recruitment, independent of this system. How it is reflected is a design decision. |
| **DR-04** | Evaluation of behavioral answers shall be framed against an established approach such as the STAR method, rather than unstructured impression. | This is how interview panels are trained to assess behavioral answers in this domain. |
| **DR-05** | Evaluation of technical answers shall consider correctness, the reasoning and complexity of the approach, and clarity of communication — not correctness alone. | Real technical interviews grade the reasoning, not just the final answer. A tool that grades only correctness teaches the wrong thing. |
| **DR-06** | Because the system holds candidates’ recorded answers, it is subject to the personal-data handling expectations that apply to any recruitment-adjacent tool, independent of which specific regulation the team ultimately cites. | Arises from the category of data held, not from a stakeholder request. |

---

## 5. Open Items and Known Gaps

| ID | Item | Blocks | Owner | Resolution |
|---|---|---|---|---|
| **OI-1** | Confirm scope decision in section 2: practice tool, not marketplace. | All of section 4 | Team lead | Recorded as an architecture decision. |
| **OI-2** | Set per-session cost ceiling in ₹. | NFR-16 | Platform owner | Proposed `₹25.00`/interview ceiling documented in `docs/evaluation-benchmark.md`. The only cost figure is a modelled `~₹11.80` per interview (benchmark tokens plus projected Live audio); `scripts/cost.ts` has been run only against a local test database, so no measured production cost per session exists yet. |
| **OI-3** | Write per-role evaluation rubrics. | FR-20, NFR-18, NFR-19 | Elicitation pair | Closed: role rubrics implemented in `apps/api/src/services/rubrics.ts`. |
| **OI-4** | Validate 100-concurrent-session figure. | NFR-06 | Placement Cell liaison | Deferred with NFR-06 beyond MVP student budget. |
| **OI-5** | Decide whether FR-30 (text alternative) is in scope. | FR-30, NFR-14 | Team lead | Closed: typed interview mode implemented in Sprint 4 (`#156`). |
| **OI-6** | Consult Placement Cell on desired aggregate data. | FR-33 | Placement Cell liaison | Closed on 18 Nov 2026: FR-33 was dropped, so the consultation is no longer needed. |

---

## 6. Requirements Traceability Matrix

Every requirement maps to code, tests, and verified delivery status on `main`. See [`docs/not-implemented.md`](not-implemented.md) for a plain-language catalogue of all requirements and items that are Partial, Deferred, or Dropped.

### Status Legend
- **Done**: Fully implemented and verified by automated test, configuration check, or recorded review.
- **In Progress**: Active work in current sprint.
- **Partial**: Works, but does not yet meet the full requirement; the note says what is missing.
- **Deferred**: Postponed beyond MVP with recorded justification.
- **Dropped**: The team decided not to build it; kept in the table so requirement IDs stay stable.

| Req ID | Priority | Description | Issue / PR | Code File(s) | Test File(s) | Status | Notes / Deferral Reason |
|---|---|---|---|---|---|---|---|
| **FR-01** | Must | Email/password account creation & sign in | #23, #119, #194, #260 | `apps/web/src/context/AuthContext.tsx`, `apps/web/src/screens/login/Login.tsx`, `apps/api/src/routes/auth.ts` | `apps/api/src/__tests__/auth.test.ts`, `apps/web/src/screens/login/Login.test.tsx`, `apps/web/src/context/AuthContext.test.tsx` | Done | Backed by Supabase Auth (Email/password, 6-digit email OTP, Google & GitHub OAuth) |
| **FR-02** | Should | Google OAuth account creation & sign in | #96, #119 | `apps/web/src/screens/login/Login.tsx`, `apps/web/src/context/AuthContext.tsx` | `apps/web/src/screens/login/Login.test.tsx` | Done | Google OAuth via Supabase |
| **FR-03** | Must | Candidate sign out | #23 | `apps/web/src/context/AuthContext.tsx`, `apps/web/src/components/Navbar.tsx` | `apps/web/src/screens/login/Login.test.tsx` | Done | Invalidates active session |
| **FR-04** | Should | Password reset via email code | #197, #259 | `apps/web/src/screens/reset-password/ResetPassword.tsx`, `apps/web/src/screens/login/useAuthForm.ts` | `apps/web/src/screens/reset-password/ResetPassword.test.tsx` | Partial | Works via Supabase emailed recovery link rather than a typed one-time code (sign-up email confirmation uses 6-digit OTP `#260`). Documented in `not-implemented.md` |
| **FR-05** | Should | End session on browser close unless 'stay signed in' | #198 | `apps/web/src/lib/authStorage.ts`, `apps/web/src/context/AuthContext.tsx` | `apps/web/src/lib/authStorage.test.ts`, `apps/web/src/screens/login/Login.test.tsx` | Done | "Stay signed in" picks local or session storage for the Supabase session |
| **FR-06** | Must | Role selection list before session start | #24 | `apps/web/src/screens/new-interview/NewInterview.tsx`, `packages/contracts/src/index.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/web/src/screens/new-interview/NewInterview.test.tsx` | Done | Shared contract `ROLES` catalogue |
| **FR-07** | Should | Select interview focus within role | #135 | `apps/web/src/screens/new-interview/NewInterview.tsx`, `apps/api/src/services/session.service.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/briefing.test.ts`, `apps/web/src/screens/new-interview/NewInterview.test.tsx` | Done | Focus chips on the setup screen; stored on the session (P-7) |
| **FR-08** | Should | Resume file upload | #25, #123, #243, #367 | `apps/api/src/routes/resume.ts`, `apps/api/src/services/gemini.service.ts`, `apps/web/src/screens/dashboard/Dashboard.tsx` | `apps/api/src/__tests__/resume.test.ts`, `apps/api/src/__tests__/resume-summary.test.ts`, `apps/api/src/__tests__/session.test.ts`, `apps/web/src/screens/new-interview/NewInterview.test.tsx` | Done | PDF read in memory only; non-resume docs rejected (`400`) and oversized >5 MB uploads return `413` (`FX-8`, `#367`) |
| **FR-09** | Should | Ask question referencing resume content | #87, #123 | `apps/api/src/services/briefing.service.ts`, `apps/api/src/services/resume-summary.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/voice-token.test.ts` | Done | Injected into `briefingFor(session)` for both Gemini Live and `/next-question` |
| **FR-10** | Could | Verified GitHub contributions summary & briefing highlights | #194, #195, #196 (#396) | `packages/contracts/src/index.ts`, `apps/web/src/screens/profile/Profile.tsx`, `apps/web/src/types/index.ts`, `apps/web/src/lib/api.ts`, `apps/web/src/context/AuthContext.tsx`, `apps/web/src/lib/githubIdentity.ts`, `apps/api/src/services/github.service.ts`, `apps/api/src/services/briefing.service.ts`, `apps/api/src/services/interviewer.service.ts`, `apps/api/src/routes/me.ts`, `apps/api/src/routes/sessions.ts`, `apps/api/src/services/job-queue.service.ts` | `apps/web/src/screens/profile/Profile.test.tsx`, `apps/web/src/lib/githubIdentity.test.ts`, `apps/web/src/context/AuthContext.test.tsx`, `apps/api/src/__tests__/github.test.ts`, `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/voice-token.test.ts`, `apps/api/src/__tests__/interviewer.test.ts`, `apps/api/src/__tests__/next-question.test.ts`, `apps/api/src/__tests__/contracts.test.ts` | Done | Verified GitHub OAuth linking (VM-11), contribution fetching & daily refresh (VM-12), deterministic meaningfulness rules + Gemini JSON/Zod PR summarization with per-item fallback, strict Option B legacy exclusion & stale-profile protection, top-3 `briefingFor` highlights across voice/text modes, `GET /api/me/github`, and Profile card (VM-13 / `#396`; verified across API, contracts, and web Vitest suites) |
| **FR-11** | Could | Custom profile text context upload | #160 | `apps/api/src/services/briefing.service.ts`, `apps/web/src/screens/new-interview/NewInterview.tsx` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/session.test.ts`, `apps/web/src/screens/new-interview/NewInterview.test.tsx` | Done | Implemented as a job description pasted at setup (`Session.jobContext`, 4k chars), not candidate-authored profile text; it is injected as passive context into briefing & evaluation (PK-9) |
| **FR-12** | Must | Spoken interview without typing | #54, #110, #141, #143, #144, #145 | `apps/web/src/lib/voiceAdapter.ts`, `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/web/src/screens/new-interview/MicCheck.tsx`, `apps/web/src/screens/interview-room/useInterview.ts` | `apps/web/src/lib/geminiLiveAdapter.test.ts`, `apps/web/src/lib/voiceAdapter.test.ts`, `apps/web/src/screens/new-interview/MicCheck.test.tsx`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Done | `GeminiLiveVoiceAdapter` wired with `BrowserWebSpeechVoiceAdapter` + `/next-question` fallback (`ADR-0014`), 9 s silence prompt (`#145`), and `MicCheck` (`#143`). Hidden-tab mic pause (`FX-2`, `#330`) merged in `#371` |
| **FR-13** | Must | Dynamic follow-up question based on preceding answer | #87, #113, #155 | `apps/api/src/services/briefing.service.ts`, `apps/api/src/services/interviewer.service.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/next-question.test.ts`, `apps/api/src/__tests__/interviewer.test.ts` | Done | Contextual prompt guidance across voice and `/next-question` |
| **FR-14** | Should | Interruption handling (barge-in stops AI speech) | #54, #105, #141, #88 | `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/web/src/lib/transcriptAccumulator.ts`, `apps/web/src/screens/interview-room/useInterview.ts` | `apps/web/src/lib/geminiLiveAdapter.test.ts`, `apps/web/src/lib/__tests__/transcriptAccumulator.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Done | Live barge-in stops `PlaybackQueue` immediately and flushes turns sequentially |
| **FR-15** | Must | No repeated questions in same session | #87 | `apps/api/src/services/briefing.service.ts`, `apps/api/src/services/interviewer.service.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/next-question.test.ts` | Done | Enforced in briefing & next-question prompt instructions |
| **FR-16** | Could | No repeated questions across last 3 sessions | #159, #215 | `apps/api/src/services/session.service.ts`, `apps/api/src/services/briefing.service.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/recent-questions.test.ts` | Done | AI turns from last 3 sessions for the role injected into briefing (PK-7) |
| **FR-17** | Should | Interviewer persona matching role and focus | #87 | `apps/api/src/services/briefing.service.ts` | `apps/api/src/__tests__/briefing.test.ts` | Done | Role, focus, company, and seniority persona prompt |
| **FR-18** | Must | Early exit from interview session | #26, #126, #369 | `apps/web/src/screens/interview-room/useInterview.ts`, `apps/api/src/services/session.service.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Done | `POST /api/sessions/:id/end` with failed-end retry UX (`FX-10`, `#369`) |
| **FR-19** | Could | Record early-end reason | #154, #238 | `packages/contracts/src/index.ts`, `apps/api/src/services/session.service.ts`, `apps/web/src/screens/interview-room/EndConfirmationDialog.tsx`, `apps/web/src/screens/results/ResultsScreen.tsx` | `apps/api/src/__tests__/session.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx`, `apps/web/src/screens/results/ResultsScreen.test.tsx`, `apps/web/src/screens/history/HistoryPage.test.tsx` | Done | Confirmation dialog with accessible fieldset/legend radio reasons + decline option (K-10) |
| **FR-20** | Must | Evaluation against role-specific rubric | #27, #122, #168, #332 (#377) | `apps/api/src/services/evaluator.service.ts`, `apps/api/src/services/rubrics.ts` | `apps/api/src/__tests__/evaluator.test.ts` | Done | Per-role rubric prompts calibrated to chosen session `level` (`FX-4`, `#377`) |
| **FR-21** | Must | Structured feedback with strengths and improvement areas | #27, #122, #163, #174 | `apps/api/src/services/evaluator.service.ts`, `apps/api/src/services/rubrics.ts`, `packages/contracts/src/index.ts` | `apps/api/src/__tests__/evaluator.test.ts`, `apps/web/src/screens/results/PerAnswerFeedbackSection.test.tsx` | Done | Validated by Zod contract; S-5 separates technical & communication scores; PN-9 adds per-answer breakdown |
| **FR-22** | Must | Display feedback after session ends | #28, #176, #331 (#368) | `apps/web/src/screens/results/ResultsScreen.tsx`, `apps/web/src/screens/results/useFeedback.ts` | `apps/web/src/screens/results/ResultsScreen.test.tsx` | Done | Radar chart, scores, quotes, per-answer breakdown, and clean empty-answers card (`FX-3`, `#368`) |
| **FR-23** | Should | Live feedback preparation notice without reload | #28 | `apps/web/src/screens/results/ResultsScreen.tsx`, `apps/web/src/screens/results/useFeedback.ts` | `apps/web/src/screens/results/ResultsScreen.test.tsx` | Done | Auto-polling until ready or failed |
| **FR-24** | Must | Transcript persistence for completed session | #26, #106, #88 | `apps/api/src/services/session.service.ts`, `apps/web/src/lib/api.ts`, `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/web/src/screens/interview-room/useInterview.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/web/src/lib/geminiLiveAdapter.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Done | Stored in `turns` table via sequential `postTurn` |
| **FR-25** | Should | List past sessions with role and outcome | #94, #127, #175 | `apps/web/src/screens/history/HistoryPage.tsx`, `apps/api/src/routes/sessions.ts` | `apps/web/src/screens/history/HistoryPage.test.tsx`, `apps/api/src/__tests__/session.test.ts` | Done | History screen with session cards & trends |
| **FR-26** | Should | View past transcripts and feedback | #85, #125 | `apps/web/src/screens/history/HistoryPage.tsx`, `apps/web/src/screens/results/ResultsScreen.tsx` | `apps/web/src/screens/history/HistoryPage.test.tsx`, `apps/web/src/screens/results/ResultsScreen.test.tsx`, `apps/api/src/__tests__/session.test.ts` | Done | Historical review views & Markdown export |
| **FR-27** | Must | Restrict access to candidate's own sessions (404) | #26, #27 | `apps/api/src/services/session.service.ts` (`getOwnedSession`), `apps/api/src/errors.ts` (`getUserResourceOr404`) | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/feedback.test.ts`, `apps/api/src/__tests__/resume-match-api.test.ts` | Done | Ownership checks return 404 across sessions, feedback, insights, resumes, matches |
| **FR-28** | Must | Delete own past sessions & data | #97, #124, #192, #193 | `apps/api/src/services/session.service.ts`, `apps/api/src/routes/sessions.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/me.ts`, `apps/web/src/screens/results/ResultsScreen.tsx`, `apps/web/src/screens/history/HistoryPage.tsx` | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/session-deletion.integration.test.ts`, `apps/api/src/__tests__/me-export.test.ts`, `apps/web/src/screens/results/ResultsScreen.test.tsx` | Done | Cascade delete on session/account + JSON data export |
| **FR-29** | Could | Mark session for retention past 30 days | #191 | `apps/api/src/services/session.service.ts`, `apps/api/src/services/retention.service.ts`, `apps/web/src/screens/results/ResultsScreen.tsx` | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/retention.integration.test.ts` | Done | `PATCH /api/sessions/:id/keep`; daily purge skips kept sessions |
| **FR-30** | Should | Full typed interview mode (no microphone needed) | #156, #333 (#376) | `apps/web/src/screens/interview-room/TypedAnswerBox.tsx`, `apps/web/src/screens/interview-room/useInterview.ts`, `apps/api/src/routes/sessions.ts` | `apps/web/src/screens/interview-room/InterviewRoom.test.tsx`, `apps/api/src/__tests__/next-question.test.ts` | Done | Typed answers (`PK-4`) and 2-minute wrap-up cue (`FX-5`, `#376`). Repeat-safe `/next-question` & typed-AI turn guard (`FX-15`, `#343`) merged in `#378` |
| **FR-31** | Should | Add/edit roles without code change | — | `packages/contracts/src/index.ts` | — | Deferred | Out of scope for MVP; roles & rubrics intentionally live in typed contracts (`docs/guides/add-a-role.md`) |
| **FR-32** | Should | Owner dashboard reporting session count, duration, cost | #201, #166 | `apps/web/src/screens/admin/AdminDashboard.tsx`, `apps/api/src/services/admin.service.ts`, `apps/api/scripts/cost.ts` | `apps/api/src/__tests__/admin.test.ts`, `apps/api/src/__tests__/cost.test.ts`, `apps/web/src/screens/admin/AdminDashboard.test.tsx` | Partial | `/admin` reports total users, 14-day daily interview counts, feedback ready/failed counts, and average score by role; token cost (`Feedback.usage` / `cost.ts`) exists in backend/CLI, but `/admin` does not display session **durations**, **costs**, or date-range filters |
| **FR-33** | Could | Aggregate cohort statistics for the Placement Cell, no individual data | #274 | — | — | Dropped | Dropped by team decision on 18 Nov 2026; `RJ-13` (#274) closed as not planned |
| **FR-34** | Could | Compare uploaded resume with pasted job description (fit score, gaps, suggestions) | #292 (#317), #293 (#320), #294 (#326) | `packages/contracts/src/index.ts`, `apps/api/src/routes/resume-match.ts`, `apps/api/src/services/resume-match.service.ts`, `apps/api/src/services/resume-match.keywords.ts`, `apps/web/src/screens/resume-match/ResumeMatch.tsx`, `apps/web/src/screens/resume-match/useResumeMatch.ts` | `apps/api/src/__tests__/resume-match.test.ts`, `apps/api/src/__tests__/resume-match-api.test.ts`, `apps/web/src/screens/resume-match/ResumeMatch.test.tsx` | Done | End-to-end resume match feature: contracts & keyword scorer (`#317`), Gemini + fallback API (`#320`), and Resume Match web screen (`#326`) merged on `main` |
| **NFR-01** | Must | Spoken response within 5 seconds for ≥95% of turns | #146, #334 (#370) | `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/api/scripts/latency.ts` | `apps/web/src/lib/geminiLiveAdapter.test.ts`, `apps/api/src/__tests__/latency-script.test.ts` | Done | Measured over 21 live voice turns (turns, not the 20 sessions the measurement column describes) after the `FX-6` (`#370`) timer fix: p50 = 2.97 s, p95 = 3.55 s, 21/21 within the 5.0 s threshold (`docs/testing/performance.md`). Earlier VI-7 readings timed from transcription arrival and underestimated latency |
| **NFR-02** | Should | Barge-in interruption stops audio within 500 ms | #105, #110, #141 | `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/web/src/screens/interview-room/useInterview.ts` | `apps/web/src/lib/geminiLiveAdapter.test.ts`, `apps/web/src/lib/__tests__/transcriptAccumulator.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Partial | Client stops `PlaybackQueue` immediately on `interrupted` event (`ADR-0014`), verified in mocked unit tests; no barge-in timing trial has been recorded (the `TS-9` report, `docs/testing/performance.md`, has no barge-in measurement), so the 500 ms target is unverified |
| **NFR-03** | Must | Structured feedback within 15 seconds for ≥95% of sessions | #86, #122 | `apps/api/src/services/evaluator.service.ts`, `apps/api/src/worker.ts` | `apps/api/src/__tests__/evaluator.test.ts`, `apps/api/src/__tests__/evaluate-cli.test.ts` | Partial | Background worker runs asynchronously; per-answer grading on full 10–20 answer interviews exceeds 15 s, so `EVALUATION_TIMEOUT_MS` was raised to 60 s (`evaluator.service.ts`). Measured on 24 production evaluations (`docs/testing/performance.md`): 10/24 (41.7%) within 15 s, p95 = 69.1 s, so the ≥95% target is not met |
| **NFR-04** | Must | Retain transcript on evaluation failure & allow retry | #92, #129 | `apps/api/src/services/feedback.service.ts`, `apps/api/src/routes/feedback.ts`, `apps/api/src/worker.ts` | `apps/api/src/__tests__/feedback.test.ts` | Done | Transcript intact on failure; transient backoff for non-rate-limit errors added in `FX-7` (`#335`, merged in `#402`) |
| **NFR-05** | Should | Recover from network drop ≤10s without losing transcript | #91, #120, #142, #216 | `apps/web/src/lib/geminiLiveAdapter.ts` | `apps/web/src/lib/geminiLiveAdapter.test.ts` | Partial | Session-resumption reconnect loop (3 attempts) verified with mocked sockets; 10-session live fault-injection trial (`D-4`, `#204`) pending |
| **NFR-06** | Should | Sustain 100 concurrent sessions | — | — | — | Deferred | Deferred due to student Cloud Run / Gemini quota ceiling (`--max 2` instances in production) |
| **NFR-07** | Must | Passwords stored salted/hashed (no plaintext) | #23 | Supabase Auth (bcrypt hashes) | `apps/api/src/__tests__/auth.test.ts` | Done | Delegated to Supabase Auth, which stores bcrypt hashes; the system never stores credentials itself |
| **NFR-08** | Must | All traffic encrypted in transit (TLS/HTTPS/WSS) | #15, #341 (#393) | Cloud Run, Firebase Hosting (`firebase.json`) | Verification via TLS config & deployment | Done | Enforced by Firebase Hosting & Cloud Run TLS termination, plus Hosting security headers (`FX-13`, `#393`) |
| **NFR-09** | Must | Third-party provider keys never exposed to browser | #87, #113 | `apps/api/src/services/voice-provider.service.ts`, `apps/api/src/routes/sessions.ts` | `apps/api/src/__tests__/voice-token.test.ts` | Done | Ephemeral single-use voice tokens only (`GEMINI_API_KEY` server-only) |
| **NFR-10** | Must | Server-side transcript corroboration for evaluation | #158, #342 (#380) | `apps/api/src/services/session.service.ts`, `apps/api/src/routes/sessions.ts`, `apps/api/src/prompts/resume.prompt.ts`, `apps/api/src/services/briefing.service.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/transcript-integrity.test.ts`, `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/evaluator.test.ts`, `apps/api/src/__tests__/next-question.test.ts`, `apps/api/src/__tests__/resume.test.ts` | Done | Server-authoritative turn index, timestamps, 4k char cap, `ADR-0012`, and data-marker prompt hardening (`FX-14`, `#380`). Typed AI-turn rejection & repeat-safe `/next-question` (`FX-15`, `#343`) merged in `#378` |
| **NFR-11** | Must | Auto-delete sessions & recordings within 30 days | #190, FX-1 #329 (#405) | `apps/api/src/services/retention.service.ts`, `apps/api/src/services/session.service.ts`, `apps/api/src/services/voice-provider.service.ts`, `apps/api/src/worker.ts` | `apps/api/src/__tests__/retention.integration.test.ts`, `apps/api/src/__tests__/session-lifecycle.test.ts`, `apps/api/src/__tests__/voice-token.test.ts` | Done | Periodic `session.sweep` ends abandoned `LIVE` sessions past `SESSION_MAX_DURATION_MINUTES` + `SESSION_GRACE_PERIOD_MINUTES` (15 + 5 min) and queues `session.ended`; `/turns`, `/next-question`, and `/voice-token` reject expired sessions with 409; Gemini Live token TTL is 20 min; daily `retention.purge` deletes un-kept `ENDED` sessions whose `endedAt` is >30 days old and completed jobs >30 days. The purge is queued once per UTC day by the worker inside the API process (Cloud Run `--min 0`), so a session is deleted up to about a day after the 30-day mark, later if no instance starts that day |
| **NFR-12** | Must | No personal data transmitted to non-essential third parties | Architecture | `apps/api/src/server.ts`, `apps/api/src/services/` | Codebase audit | Done | The API sends session content only to Gemini (the evaluation and voice provider); if Gemini Live fails, the browser-speech fallback uses the browser's own speech recognition service. Supabase Auth/Postgres is the hosting and auth processor that stores data on the system's behalf, and the GitHub REST API is called only for candidates who opt in by linking GitHub, to read their public contributions |
| **NFR-13** | Should | First-time user can start session unaided in <5 minutes | UX | `apps/web/src/screens/new-interview/NewInterview.tsx`, `apps/web/src/screens/new-interview/MicCheck.tsx` | `apps/web/src/screens/new-interview/NewInterview.test.tsx`, `apps/web/src/screens/new-interview/MicCheck.test.tsx` | Done | 2-click setup flow with pre-flight microphone check (`#143`). No observed trial with first-time users has been recorded; the evidence is unit tests only |
| **NFR-14** | Should | Non-audio interface meets WCAG 2.1 AA | #172, #307, #374 (#395) | `apps/web/src/screens/`, `apps/web/src/components/`, `apps/web/src/styles.css` | `vitest-axe` screen tests, `apps/web/src/styles.contrast.test.ts` | Partial | Automated `vitest-axe` passes across 14 test suites (`12` of the `14` screens plus `Navbar` & `ThemeSwitcher`; `AdminDashboard` & `ResumeMatch` lack axe assertions) and 45 contrast checks pass; dialog overflow (`#307`) and radar label / badge wrap bugs (`FX-19`, `#395`) fixed. Formal release audit pending |
| **NFR-15** | Should | Cross-browser support (Chrome, Firefox, Edge, Safari) | #172, #354 (#392) | `apps/web/src/lib/voiceAdapter.ts`, `apps/web/src/lib/geminiLiveAdapter.ts`, `apps/web/playwright.config.ts` | `apps/web/src/lib/voiceAdapter.test.ts`, `apps/web/e2e/*.e2e.ts` | Partial | `playwright.config.ts` defines `chromium`, `firefox`, and `webkit` across 8 E2E specs (`TS-8`, `#392`) and manual Chrome/Firefox/Edge/Safari checks passed; CI runs `--project=chromium` only |
| **NFR-16** | Must | Average infrastructure cost per session within ceiling | #166 (#318/#321), #167 (#390) | `apps/api/src/middleware/rate-limit.ts`, `apps/api/src/services/feedback.service.ts`, `apps/api/src/services/interviewer.service.ts`, `apps/api/scripts/cost.ts`, `.github/workflows/deploy.yml` | `apps/api/src/__tests__/rate-limit.test.ts`, `apps/api/src/__tests__/cost.test.ts`, `apps/api/src/__tests__/bench-pricing.test.ts` | Done | Per-user sliding-window rate limits on `voice-token`, `next-question`, `resume/analyze` and `feedback/retry` (`#390`; `POST /api/resume/:id/matches` also calls Gemini but has no limiter), `Feedback.usage` token recording, `scripts/cost.ts` (`~₹11.80` modelled, not measured, baseline vs `₹25.00` proposed `OI-2` ceiling), Cloud Run `--min 0 --max 2` scale-to-zero ([ADR-0015](adr/0015-scale-to-zero.md)), and `₹500`/mo GCP budget alert |
| **NFR-17** | Should | Role addition requires no code changes outside catalogue | Architecture | `packages/contracts/src/index.ts`, `docs/guides/add-a-role.md` | Architecture review | Deferred | Adding a role updates typed `ROLES` contract, `briefing.service.ts` persona, and `rubrics.ts`; no-code role editor deferred (`FR-31`) |
| **NFR-18** | Must | ≥80% questions judged relevant to role & focus | #87, #123, #173 (#328/#397) | `apps/api/src/services/briefing.service.ts`, `apps/api/scripts/export-review.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/export-review.test.ts`, `docs/quality-review.md` | Done | `PN-6` consolidated quality review (`#397`) across 20 sessions / 40 entries recorded **97.5% (39/40 Yes)** relevance, meeting the `≥80%` target (sample limits documented in `docs/quality-review.md`) |
| **NFR-19** | Must | ≥80% feedback items judged specific & actionable | #86, #122, #163, #164, #165 (#321), #173 (#328/#397) | `apps/api/src/services/evaluator.service.ts`, `apps/api/scripts/bench.ts`, `apps/api/scripts/export-review.ts` | `apps/api/src/__tests__/evaluator.test.ts`, `apps/api/src/__tests__/bench-pricing.test.ts`, `apps/api/src/__tests__/export-review.test.ts`, `docs/evaluation-benchmark.md`, `docs/quality-review.md` | Done | `S-7` (`#321`) verified `≤ 1.0 pt` category spread across 5 runs on all 26 benchmark fixtures (130 runs, 100% pass), and `PN-6` review (`#397`) recorded **95.0% (38/40 Yes)** specific & actionable feedback, meeting the `≥80%` target |
| **DR-01** | Domain | Recognizable recruitment structure: Intro, rounds, closing | Domain, #333 (#376) | `apps/api/src/services/briefing.service.ts`, `apps/web/src/screens/interview-room/useInterview.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/web/src/screens/interview-room/InterviewRoom.test.tsx` | Done | 3-phase progression + wrap-up cue in both voice and typed mode (`FX-5`, `#376`) |
| **DR-02** | Domain | Realistic session duration (15–45 minutes) | Domain | `apps/web/src/screens/interview-room/useInterview.ts`, `apps/api/src/services/briefing.service.ts` | `apps/api/src/__tests__/briefing.test.ts`, `apps/api/src/__tests__/voice-token.test.ts` | Done | 15-min default timer & phase allocation |
| **DR-03** | Domain | Distinct norms, question types, and rubrics per role | Domain | `packages/contracts/src/index.ts`, `apps/api/src/services/rubrics.ts`, `apps/api/src/services/evaluator.service.ts` | `apps/api/src/__tests__/evaluator.test.ts` | Done | Custom rubrics for SWE, Data Analyst, Backend Dev |
| **DR-04** | Domain | Behavioral answers evaluated against STAR method | Domain | `apps/api/src/services/evaluator.service.ts` | `apps/api/src/__tests__/evaluator.test.ts` | Done | STAR criteria conditional on behavioral questions |
| **DR-05** | Domain | Technical answers grade reasoning and complexity, not just correctness | Domain, #332 (#377) | `apps/api/src/services/evaluator.service.ts`, `apps/api/src/services/rubrics.ts` | `apps/api/src/__tests__/evaluator.test.ts` | Done | Rubric balances complexity, architecture, rationale, and chosen difficulty level (`FX-4`, `#377`) |
| **DR-06** | Domain | Personal-data handling compliance for candidate audio/transcripts | Domain | `apps/api/src/services/session.service.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/me.ts` | `apps/api/src/__tests__/session.test.ts`, `apps/api/src/__tests__/auth.test.ts`, `apps/api/src/__tests__/me-export.test.ts` | Done | Strict ownership isolation (404), user-triggered deletion, JSON export, TLS |
