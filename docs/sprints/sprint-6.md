# Sprint 6 — Final Fixes, Testing & Submission Documents

> **Dates:** Tue 2 Dec – Thu 3 Dec 2026 *(planned from the 19 Nov code review, re-checked on `main` at `0dd93a6` on 2 Dec)*  
> **GitHub Milestone:** [Sprint 6](https://github.com/prayag-kachhia/AI-Interviewer/milestone/6) — Due `2026-12-03`, Open as of 2 Dec *(39 open issues: `#329`–`#366`, `#374`, plus 6 carry-over issues in Milestone 5)*  
> **Source:** GitHub Milestone 6, [`docs/codebase-guide.md`](../codebase-guide.md#14-known-gaps-be-honest-about-these), [`docs/requirements.md`](../requirements.md)

## Goal

Close every known functional, security, and UI gap surfaced in the 19 Nov / 2 Dec codebase reviews (`FX-1`–`FX-19`), execute and document the full white-box, black-box, mutation, GUI, latency, and security test suites (`TS-1`–`TS-10`), and complete all final submission documentation, design diagrams, slides, and demo artifacts (`DC-1`–`DC-9`, `P-19`) before the 3 Dec milestone deadline.

## Stories and Issues (Milestone 6 & Active Work)

### Already Landed on `main` (2 Dec 2026)

| Item | Commit / Issue | Owner | What Landed |
|---|---|---|---|
| **License & UI/UX notes** | `4f7fedf` | Prayag (`@prayag-kachhia`) | Added MIT `LICENSE`, `docs/design/DESIGN.md`, `docs/design/README.md`, updated `AGENTS.md` and `docs/codebase-guide.md` known gaps |
| **DC-8** | [#364](https://github.com/prayag-kachhia/AI-Interviewer/issues/364) (`e8c7604`) | Prayag (`@prayag-kachhia`) | Added app screenshots across Swiss, Haute, Graphite, and mobile viewports in `docs/design/screens/` |
| **DC-2** | [#358](https://github.com/prayag-kachhia/AI-Interviewer/issues/358) *(this PR)* | Ved (`@Patel-Ved-702`) / Shaurya (`@Shaurya9989`) | Added `docs/sprints/` with dates, goals, issues, merged PR contributions, slipped items, sequence diagrams, and class diagrams for Sprints 1–6 |

### Open Issues in Milestone 6 (39 issues as of 2 Dec 2026)

#### Bug Fixes & Hardening (`FX-1`–`FX-19`)

| ID | Issue | Owner | Summary |
|---|---|---|---|
| **FX-1** | [#329](https://github.com/prayag-kachhia/AI-Interviewer/issues/329) | Vismay | End abandoned `LIVE` interviews on the server so they are graded and eligible for 30-day purge (`NFR-11`) |
| **FX-2** | [#330](https://github.com/prayag-kachhia/AI-Interviewer/issues/330) | Vishwa | Pause microphone streaming and interview timer when browser tab is hidden (`visibilitychange`) |
| **FX-3** | [#331](https://github.com/prayag-kachhia/AI-Interviewer/issues/331) | Kishan | Handle zero-answer interviews ("You didn't answer any questions") and deduplicate turns fetch on Results |
| **FX-4** | [#332](https://github.com/prayag-kachhia/AI-Interviewer/issues/332) | Praneel | Pass the candidate's chosen `Session.level` (`entry` / `mid` / `senior`) into evaluator grading |
| **FX-5** | [#333](https://github.com/prayag-kachhia/AI-Interviewer/issues/333) | Prakriti | Trigger the 2-minute wrap-up cue reliably in typed mode |
| **FX-6** | [#334](https://github.com/prayag-kachhia/AI-Interviewer/issues/334) | Vishwa | Fix voice response latency timer (`NFR-01`) |
| **FX-7** | [#335](https://github.com/prayag-kachhia/AI-Interviewer/issues/335) | Vismay | Apply `availableAt` backoff delay to all transient worker retries, not only rate limits |
| **FX-8** | [#336](https://github.com/prayag-kachhia/AI-Interviewer/issues/336) | Kishan | Return clear `413` / `400` responses for oversized or malformed PDF uploads instead of `500` |
| **FX-9** | [#337](https://github.com/prayag-kachhia/AI-Interviewer/issues/337) | Raj | Make account deletion atomic/safe and consolidate onto a single Supabase admin client |
| **FX-10** | [#338](https://github.com/prayag-kachhia/AI-Interviewer/issues/338) | Kishan | Retry or recover cleanly when `POST /api/sessions/:id/end` fails |
| **FX-11** | [#339](https://github.com/prayag-kachhia/AI-Interviewer/issues/339) | Rahi | Web polish: 404 route page, theme storage cleanup, `getMe` response typing |
| **FX-12** | [#340](https://github.com/prayag-kachhia/AI-Interviewer/issues/340) | Rahi | Remove remaining dead code across API and web |
| **FX-13** | [#341](https://github.com/prayag-kachhia/AI-Interviewer/issues/341) | Raj | Add security headers in `firebase.json` for the web app |
| **FX-14** | [#342](https://github.com/prayag-kachhia/AI-Interviewer/issues/342) | Prakriti | Prompt hardening: delimit all candidate-supplied text as data, not instructions |
| **FX-15** | [#343](https://github.com/prayag-kachhia/AI-Interviewer/issues/343) | Prakriti | Turn integrity: block client-submitted `AI` turns in typed mode and make `next-question` repeat-safe |
| **FX-16** | [#344](https://github.com/prayag-kachhia/AI-Interviewer/issues/344) | Unassigned | *(Stretch)* Manage resumes: list and delete uploaded resumes |
| **FX-17** | [#345](https://github.com/prayag-kachhia/AI-Interviewer/issues/345) | Kishan | *(Stretch)* Separate model env setting for the interviewer (`next-question`) |
| **FX-18** | [#346](https://github.com/prayag-kachhia/AI-Interviewer/issues/346) | Rahi | *(Stretch)* Compare current interview scores with previous attempt on Results |
| **FX-19** | [#374](https://github.com/prayag-kachhia/AI-Interviewer/issues/374) | Rahi | Fix Results radar chart label clipping and History badge wrapping |

#### Testing Deliverables (`TS-1`–`TS-10`)

| ID | Issue | Owner | Summary |
|---|---|---|---|
| **TS-1** | [#347](https://github.com/prayag-kachhia/AI-Interviewer/issues/347) | Rahi | Code coverage tooling and report |
| **TS-2** | [#348](https://github.com/prayag-kachhia/AI-Interviewer/issues/348) | Kishan | Raise white-box API coverage on core services & routes |
| **TS-3** | [#349](https://github.com/prayag-kachhia/AI-Interviewer/issues/349) | Ved | Raise white-box web coverage on hooks (`useInterview`, `useFeedback`, `useAuthForm`) and `lib/` |
| **TS-4** | [#350](https://github.com/prayag-kachhia/AI-Interviewer/issues/350) | Kishan | White-box test design document |
| **TS-5** | [#351](https://github.com/prayag-kachhia/AI-Interviewer/issues/351) | Ved | Mutation testing report and surviving-mutant fixes |
| **TS-6** | [#352](https://github.com/prayag-kachhia/AI-Interviewer/issues/352) | Prakriti | Black-box system tests using equivalence classes and boundary values |
| **TS-7** | [#353](https://github.com/prayag-kachhia/AI-Interviewer/issues/353) | Praneel | Acceptance tests on the deployed live site |
| **TS-8** | [#354](https://github.com/prayag-kachhia/AI-Interviewer/issues/354) | Praneel | Cross-browser GUI tests beyond the golden path |
| **TS-9** | [#355](https://github.com/prayag-kachhia/AI-Interviewer/issues/355) | Vishwa | Performance and voice latency testing (`NFR-01`) |
| **TS-10** | [#356](https://github.com/prayag-kachhia/AI-Interviewer/issues/356) | Vismay | Security testing against the live site |

#### Documentation & Release Touch-Ups (`DC-1`–`DC-9`, `P-19`)

| ID | Issue | Owner | Summary |
|---|---|---|---|
| **DC-1** | [#357](https://github.com/prayag-kachhia/AI-Interviewer/issues/357) | Prakriti | Use cases, use-case diagram, and user stories |
| **DC-2** | [#358](https://github.com/prayag-kachhia/AI-Interviewer/issues/358) | Ved / Shaurya | Sprint details with sequence and class diagrams per sprint *(this PR)* |
| **DC-3** | [#359](https://github.com/prayag-kachhia/AI-Interviewer/issues/359) | Kishan | Object design and class diagrams |
| **DC-4** | [#360](https://github.com/prayag-kachhia/AI-Interviewer/issues/360) | Kishan | Activity diagrams and complete system design |
| **DC-5** | [#361](https://github.com/prayag-kachhia/AI-Interviewer/issues/361) | Prakriti | Final requirements pass and not-implemented list |
| **DC-6** | [#362](https://github.com/prayag-kachhia/AI-Interviewer/issues/362) | Vishwa | Presentation slides (S1–S10) |
| **DC-7** | [#363](https://github.com/prayag-kachhia/AI-Interviewer/issues/363) | Vishwa | Demo video on YouTube |
| **DC-8** | [#364](https://github.com/prayag-kachhia/AI-Interviewer/issues/364) | Prayag | UI/UX design artifacts in the repo *(landed in `e8c7604`)* |
| **DC-9** | [#365](https://github.com/prayag-kachhia/AI-Interviewer/issues/365) | Prayag | Sync developer docs to match final code |
| **P-19** | [#366](https://github.com/prayag-kachhia/AI-Interviewer/issues/366) | Prayag | Final repo and production touch-ups |

## Who Did What (from Merged Commits So Far)

| Commit / PR | Date | Author | Contribution |
|---|---|---|---|
| `4f7fedf` | 2026-12-02 | Prayag Kachhia | MIT `LICENSE`, `docs/design/DESIGN.md`, `docs/design/README.md`, updated `AGENTS.md` and `docs/codebase-guide.md` known gaps |
| `e8c7604` | 2026-12-02 | Prayag Kachhia | `DC-8` (#364) — added theme and responsive screenshots in `docs/design/screens/` |
| *This PR* | 2026-12-02 | Ved Patel | `DC-2` (#358) — added per-sprint records, sequence diagrams, and class diagrams in `docs/sprints/` |

## What Slipped / Open Risks

Because Sprint 6 is active (due 3 Dec 2026), the following items are carried forward from Sprint 5 or flagged as stretch/at-risk:

- **Carry-overs still open in Milestone 5:** `S-9` (#167 rate limiting), `V-9` (#187 Practise weak topic), `VM-13` (#196 GitHub contribution highlights), `PN-6` (#173 20-session team review sheet fill-in), `D-3` (#44), and `D-4` (#204).
- **Unmerged feature screen:** `RJ-16` (#294 `/resume-match` screen) has contracts and API merged, with the frontend screen pending.
- **Stretch items in Sprint 6:** `FX-16` (#344 resume management, unassigned), `FX-17` (#345 separate interviewer model setting), and `FX-18` (#346 Results score comparison) are explicitly marked stretch if time runs short before the 3 Dec freeze.

## Sequence Diagram — Sprint 6 Hardening & Verification Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Room as InterviewRoom (useInterview)
    participant API as Express API + Guardrails
    participant DB as PostgreSQL
    participant Worker as Job Worker

    Note over Candidate,Room: FX-2 Visibility Pause & FX-10 Retry End
    Candidate->>Room: Switches browser tab (visibilitychange -> hidden)
    Room->>Room: Mute mic stream & pause countdown timer
    Candidate->>Room: Returns to tab -> resume session

    Candidate->>Room: Clicks End Interview
    Room->>API: POST /api/sessions/:id/end
    alt Network error on End (FX-10)
        API--xRoom: Failure
        Room-->>Candidate: Show retry prompt without losing transcript
        Candidate->>Room: Click Retry End -> POST /api/sessions/:id/end
    end

    Note over Worker,DB: FX-1 Abandoned Session Sweep & FX-7 Retry Backoff
    Worker->>DB: Sweep LIVE sessions idle past threshold -> mark ENDED + enqueue session.ended
    Worker->>Worker: On transient Gemini error -> set availableAt = NOW + backoff (FX-7)
    Worker->>DB: Evaluate using Session.level (FX-4) & skip/flag 0-answer turns (FX-3)
```

## Class Diagram — Sprint 6 Hardening & Submission Modules

```mermaid
classDiagram
    class GeminiEvalAndInterviewer {
        +evaluateTranscript(input) Promise~Evaluation~
        +generateNextQuestion(sessionId, opts) Promise~Turn~
    }

    class WorkerRetryAndSweep {
        +claimNextJob(workerId, jobType) Promise~Job~
        +requeueWithBackoff(jobId, error, delayMs) Promise~void~
        +endAbandonedSessions(cutoff) Promise~Int~
    }

    class SupabaseAdminSingleton {
        +getSupabaseAdminClient() SupabaseClient
        +deleteAuthUser(supabaseUserId) Promise~void~
    }

    class InterviewRoomHardening {
        +handleVisibilityChange(hidden) void
        +retryEndSession() Promise~void~
        +sendTwoMinuteWrapUp() void
    }

    class QualityReviewKit {
        +REVIEWER_PAIRS
        +buildReviewCsv(sessions) String
        +summarizeReviewCsv(csv) Summary
    }

    class SprintDocsAndDesign {
        +String readmeDoc
        +String sprint1Doc
        +String sprint2Doc
        +String sprints34Doc
        +String sprint5Doc
        +String sprint6Doc
    }

    WorkerRetryAndSweep ..> GeminiEvalAndInterviewer : passes Session.level (FX-4)
    WorkerRetryAndSweep ..> Session : closes abandoned LIVE sessions (FX-1)
    SupabaseAdminSingleton ..> User : safe account delete (FX-9)
    InterviewRoomHardening ..> VoiceSessionAdapter : mutes on hidden tab (FX-2)
    QualityReviewKit ..> Feedback : exports 20 sessions (PN-6)
```
