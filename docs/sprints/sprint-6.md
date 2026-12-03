# Sprint 6 — Final Fixes, Testing & Submission Documents

> **Dates:** Wed 2 Dec – Thu 3 Dec 2026 *(planned from the 19 Nov code review, re-checked on `main` at `0dd93a6` on 2 Dec, updated against `main` at `6e19dae` on 3 Dec; `FX-1`, `FX-9`, `FX-11`, `FX-12`, `TS-1`, `TS-9`, `D-3` and `V-9` re-checked against `main` at `fe2c460` on 3 Dec)*  
> **GitHub Milestone:** [Sprint 6](https://github.com/prayag-kachhia/AI-Interviewer/milestone/6) — Due `2026-12-03`, Closed on 3 Dec *(40 closed: 38 completed, and the stretch items `FX-16` and `FX-18` closed as not planned; `FX-20` merged behind configuration)*  
> **Source:** GitHub Milestone 6, [`docs/codebase-guide.md`](../codebase-guide.md#14-known-gaps-be-honest-about-these), [`docs/requirements.md`](../requirements.md), [`docs/contribution.md`](../contribution.md)

## Goal

Close the functional, security, and UI gaps surfaced in the 19 Nov / 2 Dec codebase reviews (`FX-*`), execute and document the white-box, black-box, mutation, GUI, performance, and security test suites (`TS-1`–`TS-10`), finish the Sprint 5 carry-overs (`S-9`, `VM-13`, `PN-6`, `RJ-16`), and complete all submission documents, diagrams, slides, and demo artifacts (`DC-1`–`DC-9`, `P-19`) for the 3 Dec deadline.

## Stories and Issues (as of 3 Dec 2026, `6e19dae`)

### Closed in Milestone 6 (`24` issues) & Sprint 5 Carry-Overs Landed on 2–3 Dec

| ID | Issue | Owner | PR / Commit | Summary |
|---|---|---|---|---|
| **FX-1** | [#329](https://github.com/prayag-kachhia/AI-Interviewer/issues/329) | Vismay | PR [#405](https://github.com/prayag-kachhia/AI-Interviewer/pull/405) | End abandoned `LIVE` interviews on the server: session lifecycle and retention |
| **FX-2** | [#330](https://github.com/prayag-kachhia/AI-Interviewer/issues/330) | Vishwa | PR [#371](https://github.com/prayag-kachhia/AI-Interviewer/pull/371) | Pause mic streaming & timer on `visibilitychange` via `syncVisibilityPause` and `VoiceSessionAdapter.setPaused(paused)` |
| **FX-3** | [#331](https://github.com/prayag-kachhia/AI-Interviewer/issues/331) | Kishan | PR [#368](https://github.com/prayag-kachhia/AI-Interviewer/pull/368) | Handle zero-answer sessions (`saveFeedback(failed, 'no_answers')`) and deduplicate turns fetch on Results |
| **FX-4** | [#332](https://github.com/prayag-kachhia/AI-Interviewer/issues/332) | Praneel | PR [#377](https://github.com/prayag-kachhia/AI-Interviewer/pull/377) | Pass `Session.level` into evaluator via `mapSessionLevelToDifficulty(level)` |
| **FX-5** | [#333](https://github.com/prayag-kachhia/AI-Interviewer/issues/333) | Prakriti | PR [#376](https://github.com/prayag-kachhia/AI-Interviewer/pull/376) | Pass `remainingSeconds` in typed mode so the 2-minute wrap-up cue triggers |
| **FX-6** | [#334](https://github.com/prayag-kachhia/AI-Interviewer/issues/334) | Vishwa | PR [#370](https://github.com/prayag-kachhia/AI-Interviewer/pull/370) | Measure voice response latency from the last spoken microphone frame (`NFR-01`) |
| **FX-7** | [#335](https://github.com/prayag-kachhia/AI-Interviewer/issues/335) | Vismay | PR [#402](https://github.com/prayag-kachhia/AI-Interviewer/pull/402) | Add backoff for transient & rate-limit retries (`requeueJob`, `calculateTransientRetryAt`, `calculateRateLimitRetryAt`, `isMonthlySpendingCapError`) |
| **FX-8** | [#336](https://github.com/prayag-kachhia/AI-Interviewer/issues/336) | Kishan | PR [#367](https://github.com/prayag-kachhia/AI-Interviewer/pull/367) | Return 413 JSON for oversized uploads and 400 (`InvalidPdfError` / `isPdfBuffer`) for invalid PDFs |
| **FX-9** | [#337](https://github.com/prayag-kachhia/AI-Interviewer/issues/337) | Raj | PR [#388](https://github.com/prayag-kachhia/AI-Interviewer/pull/388) | Safe account deletion and one shared Supabase admin client |
| **FX-10** | [#338](https://github.com/prayag-kachhia/AI-Interviewer/issues/338) | Kishan | PR [#369](https://github.com/prayag-kachhia/AI-Interviewer/pull/369) | Add `retryEnding()` in `useInterview`, auto-end backoff, and retryable load errors |
| **FX-11** | [#339](https://github.com/prayag-kachhia/AI-Interviewer/issues/339) | Rahi | PR [#379](https://github.com/prayag-kachhia/AI-Interviewer/pull/379) | 404 page (`NotFound`), safe theme storage, typed `getMe` |
| **FX-12** | [#340](https://github.com/prayag-kachhia/AI-Interviewer/issues/340) | Rahi | PR [#381](https://github.com/prayag-kachhia/AI-Interviewer/pull/381) | Remove dead code and simplify insights routes (drops `GET /api/insights/:userId`) |
| **FX-13** | [#341](https://github.com/prayag-kachhia/AI-Interviewer/issues/341) | Raj | PR [#393](https://github.com/prayag-kachhia/AI-Interviewer/pull/393) | Security headers in `firebase.json` (plus API `securityHeaders()` in PR [#401](https://github.com/prayag-kachhia/AI-Interviewer/pull/401)) |
| **FX-14** | [#342](https://github.com/prayag-kachhia/AI-Interviewer/issues/342) | Prakriti | PR [#380](https://github.com/prayag-kachhia/AI-Interviewer/pull/380) | Prompt hardening: wrap untrusted user data in markers, cap resume text, `safeParse` profile |
| **FX-15** | [#343](https://github.com/prayag-kachhia/AI-Interviewer/issues/343) | Prakriti | PR [#378](https://github.com/prayag-kachhia/AI-Interviewer/pull/378) | Reject client-submitted `AI` turns in typed mode (`TypedAiTurnError`) and make `generateNextQuestion` repeat-safe |
| **FX-17** | [#345](https://github.com/prayag-kachhia/AI-Interviewer/issues/345) | Kishan | PR [#372](https://github.com/prayag-kachhia/AI-Interviewer/pull/372) | Separate `GEMINI_INTERVIEWER_MODEL` setting via `getInterviewerModel()` |
| **FX-19** | [#374](https://github.com/prayag-kachhia/AI-Interviewer/issues/374) | Rahi | PR [#395](https://github.com/prayag-kachhia/AI-Interviewer/pull/395) | Prevent radar chart label clipping (`RubricRadarChart`) and History badge wrapping |
| **TS-1** | [#347](https://github.com/prayag-kachhia/AI-Interviewer/issues/347) | Rahi | PR [#399](https://github.com/prayag-kachhia/AI-Interviewer/pull/399) | Code coverage tooling and report (`docs/testing/coverage.md`) |
| **TS-7** | [#353](https://github.com/prayag-kachhia/AI-Interviewer/issues/353) | Praneel | PR [#394](https://github.com/prayag-kachhia/AI-Interviewer/pull/394) | Live-site acceptance test report (`docs/testing/acceptance.md`) |
| **TS-8** | [#354](https://github.com/prayag-kachhia/AI-Interviewer/issues/354) | Praneel | PR [#392](https://github.com/prayag-kachhia/AI-Interviewer/pull/392) | GUI Playwright tests & report (`docs/testing/gui.md`); run on Chromium only, Firefox/WebKit projects configured but not run |
| **TS-9** | [#355](https://github.com/prayag-kachhia/AI-Interviewer/issues/355) | Vishwa | PR [#408](https://github.com/prayag-kachhia/AI-Interviewer/pull/408) | Load and cold-start benchmark script and performance report (`docs/testing/performance.md`) |
| **TS-10** | [#356](https://github.com/prayag-kachhia/AI-Interviewer/issues/356) | Vismay | PR [#401](https://github.com/prayag-kachhia/AI-Interviewer/pull/401) | Local security audit and tests (live-site checks recorded as NOT VERIFIED), `securityHeaders()`, & `docs/testing/security.md` |
| **DC-1** | [#357](https://github.com/prayag-kachhia/AI-Interviewer/issues/357) | Prakriti | PR [#386](https://github.com/prayag-kachhia/AI-Interviewer/pull/386) | Use cases, UML diagram, and user stories (`docs/use-cases.md`, `docs/user-stories.md`) |
| **DC-2** | [#358](https://github.com/prayag-kachhia/AI-Interviewer/issues/358) | Ved | PR [#391](https://github.com/prayag-kachhia/AI-Interviewer/pull/391), PR [#407](https://github.com/prayag-kachhia/AI-Interviewer/pull/407) | Per-sprint records with sequence & class diagrams (`docs/sprints/`) |
| **DC-3** | [#359](https://github.com/prayag-kachhia/AI-Interviewer/issues/359) | Kishan | PR [#375](https://github.com/prayag-kachhia/AI-Interviewer/pull/375) | Object design and Mermaid class diagrams (`docs/object-design.md`) |
| **DC-4** | [#360](https://github.com/prayag-kachhia/AI-Interviewer/issues/360) | Kishan | PR [#382](https://github.com/prayag-kachhia/AI-Interviewer/pull/382) | Activity diagrams and complete system design (`docs/design.md`) |
| **DC-5** | [#361](https://github.com/prayag-kachhia/AI-Interviewer/issues/361) | Prakriti | PR [#389](https://github.com/prayag-kachhia/AI-Interviewer/pull/389) | Final requirements pass and not-implemented list (`docs/requirements.md`, `docs/not-implemented.md`) |
| **DC-6** | [#362](https://github.com/prayag-kachhia/AI-Interviewer/issues/362) | Prayag | `440f4e0` | Final presentation slides (`docs/presentation/AI-Interviewer-Group17-slides.pdf`) |
| **DC-8** | [#364](https://github.com/prayag-kachhia/AI-Interviewer/issues/364) | Prayag | `e8c7604`, `4f7fedf` | Theme/responsive screenshots, MIT `LICENSE`, `docs/design/DESIGN.md`, `docs/design/README.md` |
| **DC-9** | [#365](https://github.com/prayag-kachhia/AI-Interviewer/issues/365) | Prayag | `49793ec`, `fca3ce4` | Synced `docs/design.md`, `docs/codebase-guide.md`, and `AGENTS.md` |
| **S-9** *(M5)* | [#167](https://github.com/prayag-kachhia/AI-Interviewer/issues/167) | Shaurya | PR [#390](https://github.com/prayag-kachhia/AI-Interviewer/pull/390) | Per-user sliding-window rate limits (`createUserRateLimiter`, `voiceTokenLimiter`, `nextQuestionLimiter`, `resumeAnalyzeLimiter`, `feedbackRetryLimiter`) |
| **VM-13** *(M5)* | [#196](https://github.com/prayag-kachhia/AI-Interviewer/issues/196) | Vismay | PR [#396](https://github.com/prayag-kachhia/AI-Interviewer/pull/396) | Meaningful GitHub contribution scoring (`enrichAndSummarizeContributions`, `selectTopGitHubHighlights`) |
| **PN-6** *(M5)* | [#173](https://github.com/prayag-kachhia/AI-Interviewer/issues/173) | Praneel | PR [#328](https://github.com/prayag-kachhia/AI-Interviewer/pull/328), PR [#397](https://github.com/prayag-kachhia/AI-Interviewer/pull/397) | Quality review export & summary (`buildReviewCsv`, `summarizeReviews` -> 97.5% relevant questions, 95% useful feedback) |
| **RJ-16** *(M5)* | [#294](https://github.com/prayag-kachhia/AI-Interviewer/issues/294) | Raj | PR [#326](https://github.com/prayag-kachhia/AI-Interviewer/pull/326) | `/resume-match` screen (`ResumeMatchScreen`, `useResumeMatch`) |
| **V-9** *(M5)* | [#187](https://github.com/prayag-kachhia/AI-Interviewer/issues/187) | Ved | PR [#383](https://github.com/prayag-kachhia/AI-Interviewer/pull/383) | Practise a weak topic from the improvement guide |
| **D-3** *(M5)* | [#44](https://github.com/prayag-kachhia/AI-Interviewer/issues/44) | Ved | PR [#409](https://github.com/prayag-kachhia/AI-Interviewer/pull/409) | README and user guide (`docs/user-guide.md`) |

### Not Done at Submission

- `FX-16` (#344, manage resumes) and `FX-18` (#346, compare with last time; PR [#373](https://github.com/prayag-kachhia/AI-Interviewer/pull/373) not merged): stretch items, closed as not planned at submission.
- *(Closed:)* `FX-20` (#398, Gemini 4 Hydrogen text features): PR [#400](https://github.com/prayag-kachhia/AI-Interviewer/pull/400) is merged behind configuration; production pins `gemini-3.8-flash` until its five-run consistency check passes.
- Everything else closed on 3 Dec: `TS-2`–`TS-6`, `DC-7` (demo video), `P-19` (final touch-ups) and, in Milestone 5, `D-4` (#204).

## Who Did What (from PRs & Commits Merged on 2–3 Dec 2026)

| Author | Merged PRs / Commits | Key Deliverables |
|---|---|---|
| **Prayag Kachhia** | `4f7fedf`, `e8c7604`, `acd2381`, `49793ec`, `e9326b0`, `440f4e0`, `fca3ce4`, `511c8f3`, `#413`, `#414` | MIT `LICENSE`, UI/UX notes & screenshots (`DC-8`), CI repairs after batch merges, `design.md` Mermaid fixes, `docs/contribution.md`, presentation slides (`DC-6`), `codebase-guide.md` & `AGENTS.md` sync (`DC-9`), the submission-day fact-check of every document (#413), stabilised resume-match tests (#414), fix commits that let #384, #385, #387 and #325 merge, and the final coverage push |
| **Kishan Savani** | `#367`, `#368`, `#369`, `#372`, `#375`, `#382`, `#403`, `#404`, `#384`, `#385` | 413/400 upload errors (`FX-8`), zero-answer feedback & turns deduplication (`FX-3`), retry ending (`FX-10`), `GEMINI_INTERVIEWER_MODEL` (`FX-17`), `docs/object-design.md` (`DC-3`), activity/system diagrams (`DC-4`), review updates to both (`#403`, `#404`), API white-box tests (`TS-2`) and the white-box test design (`TS-4`) |
| **Prakriti Pandey** | `#376`, `#378`, `#380`, `#386`, `#389`, `#387` | Typed wrap-up cue (`FX-5`), turn integrity (`FX-15`), prompt hardening (`FX-14`), use cases & stories (`DC-1`), final requirements & not-implemented list (`DC-5`), black-box equivalence and boundary tests (`TS-6`) |
| **Praneel Sharma** | `#377`, `#392`, `#394`, `#397` *(M5 carry-over)* | Level-aware grading (`FX-4`), Chromium GUI tests (`TS-8`), live acceptance tests (`TS-7`), quality review results (`PN-6`) |
| **Vismay Solanki** | `#396` *(M5 carry-over)*, `#401`, `#402`, `#405` | Meaningful GitHub summaries (`VM-13`), security testing & API security headers (`TS-10`), transient/rate-limit retry backoff & spending-cap handling (`FX-7`), server-side end of abandoned interviews & retention (`FX-1`) |
| **Vishwa Prajapati** | `#370`, `#371`, `#408` | Voice latency timer from last speech frame (`FX-6`), pause/resume on hidden tab (`FX-2`), load/cold-start benchmark & performance report (`TS-9`) |
| **Raj Patel** | `#326` *(M5 carry-over)*, `#393`, `#388` | `/resume-match` screen (`RJ-16`), Firebase Hosting security headers (`FX-13`), safe account deletion & shared Supabase admin client (`FX-9`) |
| **Shaurya Pratap** | `#390` *(M5 carry-over)* | Per-user sliding-window rate limiters on Gemini endpoints (`S-9`) |
| **Rahi Narodia** | `#395`, `#399`, `#379`, `#381`, `#325` | Radar chart label clipping & History badge wrap fixes (`FX-19`), coverage tooling & report (`TS-1`), 404 page, safe theme storage & typed `getMe` (`FX-11`), dead-code removal (`FX-12`), test plan and report (`D-4`), demo video (`DC-7`) |
| **Ved Patel** | `#391`, `#407`, `#409` *(M5 carry-over)*, `#383` *(M5 carry-over)*, `#410`, `#412` | Sprint records in `docs/sprints/` and the Sprint 3/4 split (`DC-2`), README & user guide (`D-3`), practise a weak topic from the guide (`V-9`), web white-box coverage (`TS-3`), Stryker mutation testing (`TS-5`) |

## What Slipped / Open Risks

- **`FX-1` (#329) and `FX-9` (#337) landed on the last day:** PR [#388](https://github.com/prayag-kachhia/AI-Interviewer/pull/388) (`FX-9`) merged at 15:55 IST and PR [#405](https://github.com/prayag-kachhia/AI-Interviewer/pull/405) (`FX-1`) at 18:27 IST on 3 Dec; `FX-11` (PR [#379](https://github.com/prayag-kachhia/AI-Interviewer/pull/379), 19:34 IST) and `FX-12` (PR [#381](https://github.com/prayag-kachhia/AI-Interviewer/pull/381), 20:41 IST) followed.
- **Testing and submission tasks landed on the last evening:** `TS-2` (#384), `TS-3` (#410), `TS-4` (#385), `TS-5` (#412), `TS-6` (#387) and `D-4` (#325) merged on 3 Dec. `main` had moved under four of them (#384, #385, #387, #325), so the lead added fix commits on top of the authors' work before merging. The demo video (`DC-7`) is on YouTube: https://youtu.be/Ei8NnLFEOzg.
- **Closed as not planned:** the stretch items `FX-16` and `FX-18` (PR #373 not merged).
- **`FX-20` merged behind configuration (#400):** the code supports Gemini 4 Hydrogen with a Flash fallback, but production pins `gemini-3.8-flash` until the five-run consistency check passes; Hydrogen also costs about 2.4× more per evaluation.

## Sequence Diagram — Sprint 6 Hardening, Rate Limits & Error Recovery

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Room as InterviewRoom (useInterview)
    participant API as Express API + Middleware
    participant DB as PostgreSQL
    participant Worker as Job Worker
    participant Gemini as Gemini API

    Note over Candidate,API: S-9 Rate Limits & FX-8 Upload Guards
    Candidate->>API: POST /api/resume/analyze (or /voice-token, /next-question, /feedback/retry)
    alt Exceeds user sliding window (S-9)
        API-->>Candidate: 429 Too Many Requests (Retry-After, X-RateLimit-*)
    else File > 5 MB or invalid PDF header (FX-8)
        API-->>Candidate: 413 File too large OR 400 InvalidPdfError
    end

    Note over Candidate,Room: FX-2 Visibility Pause & FX-10 Retry Ending
    Candidate->>Room: Switches browser tab (visibilitychange)
    Room->>Room: syncVisibilityPause() -> VoiceSessionAdapter.setPaused(true)
    Candidate->>Room: Returns to tab -> setPaused(false)

    Candidate->>Room: Clicks End Interview
    Room->>API: POST /api/sessions/:id/end
    alt Network error on End (FX-10)
        API--xRoom: Failure
        Room-->>Candidate: Show retry prompt without losing transcript
        Candidate->>Room: Retry ending (retryEnding) -> POST /api/sessions/:id/end
    end

    Note over Worker,Gemini: FX-3 Zero Answers, FX-4 Level & FX-7 Retry Backoff
    Worker->>DB: Claim session.ended (SKIP LOCKED)
    alt No candidate answers (FX-3)
        Worker->>DB: saveFeedback(failed, no_answers)
    else Has candidate answers
        Worker->>Gemini: evaluateTranscript({roleId, turns, difficulty: mapSessionLevelToDifficulty(level), jobContext})
        alt Monthly spending cap error
            Worker->>DB: failJob() + saveFeedback(failed)
        else Transient or 429 error and attempts < MAX_ATTEMPTS (FX-7)
            Worker->>DB: requeueJob(jobId, error, availableAt)
        end
    end
```

## Class Diagram — Sprint 6 Landed Modules

```mermaid
classDiagram
    class JobQueueService {
        +requeueJob(jobId, error, availableAt?) Promise~void~
        +calculateTransientRetryAt(attempts, now) Date
        +calculateRateLimitRetryAt(resetAt, attempts, now) Date
        +isMonthlySpendingCapError(err) Boolean
    }

    class RateLimitMiddleware {
        +createUserRateLimiter(opts) UserRateLimiter
        +voiceTokenLimiter
        +nextQuestionLimiter
        +resumeAnalyzeLimiter
        +feedbackRetryLimiter
    }

    class FeedbackService {
        +mapSessionLevelToDifficulty(level) EvaluatorDifficulty
        +handleSessionEnded(job, options) Promise~void~
    }

    class InterviewerService {
        +getInterviewerModel(env) String
        +generateNextQuestion(sessionId, userId, options) Promise~Turn~
    }

    class PdfService {
        +isPdfBuffer(buffer) Boolean
        +InvalidPdfError
    }

    class SecurityHeadersMiddleware {
        +securityHeaders(req, res, next) void
    }

    class useInterview {
        +Boolean isTabPaused
        +syncVisibilityPause() void
        +retryEnding() void
    }

    class VoiceSessionAdapter {
        <<interface>>
        +setPaused(paused) void
    }

    class GitHubService {
        +enrichAndSummarizeContributions(contributions, options) Promise~GitHubContribution[]~
        +selectTopGitHubHighlights(contributions, maxCount) GitHubBriefingHighlight[]
    }

    class ResumeMatchScreen {
        +ResumeMatchScreen()
    }

    class useResumeMatch {
        +matches
        +activeMatch
        +handleCheckFit()
        +handleDeleteMatch(matchId)
    }

    class ExportReviewScript {
        +buildReviewCsv(sessions) String
        +summarizeReviews(csv) ReviewSummary
    }

    useInterview --> VoiceSessionAdapter : calls setPaused(paused)
    RateLimitMiddleware ..> InterviewerService : guards next-question
    FeedbackService ..> JobQueueService : uses backoff on error
    ResumeMatchScreen --> useResumeMatch : uses hook
    GitHubService ..> GithubProfile : summarizes highlights
```
