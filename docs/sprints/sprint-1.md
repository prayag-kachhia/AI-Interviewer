# Sprint 1 — Walking Skeleton

> **Dates:** Thu 24 Sep – Sun 27 Sep 2026 *(bug fixes and integration window: Mon 28 Sep – Sun 4 Oct 2026)*  
> **GitHub Milestone:** [Sprint 1](https://github.com/prayag-kachhia/AI-Interviewer/milestone/1) — Due `2026-09-27`, Closed `2026-11-02` *(18 issues closed: 15 completed, 3 closed as not planned/superseded)*  
> **Source Plan:** [`docs/archive/sprint-1.md`](../archive/sprint-1.md), [`docs/archive/Sprint1_Documentation.md`](../archive/Sprint1_Documentation.md)

## Goal

Build a working **walking skeleton** end to end: a candidate signs in, picks an interview role, holds a short spoken mock interview, persists transcript turns to Postgres, ends the session, and views AI-generated feedback produced asynchronously by a worker claiming jobs from a database queue.

## Stories and Issues Done

| ID | Issue | Owner | Status | Summary |
|---|---|---|---|---|
| **L1** | [#2](https://github.com/prayag-kachhia/AI-Interviewer/issues/2) | Prayag (`@prayag-kachhia`) | Completed (PR [#28](https://github.com/prayag-kachhia/AI-Interviewer/pull/28)) | Shared Zod contracts in `packages/contracts` for roles, sessions, turns, feedback, and voice tokens |
| **L2** | [#3](https://github.com/prayag-kachhia/AI-Interviewer/issues/3) | Prayag (`@prayag-kachhia`) | Not planned | Stub auth middleware — superseded when real Supabase auth arrived in the Slice A base (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) |
| **L3** | [#4](https://github.com/prayag-kachhia/AI-Interviewer/issues/4) | Prayag (`@prayag-kachhia`) | Completed (PR [#27](https://github.com/prayag-kachhia/AI-Interviewer/pull/27)) | GitHub Actions CI running `bun run typecheck`, Prisma migrations, and Vitest on every PR |
| **L4** | [#5](https://github.com/prayag-kachhia/AI-Interviewer/issues/5) | Prayag (`@prayag-kachhia`) | Completed (PR [#1](https://github.com/prayag-kachhia/AI-Interviewer/pull/1)) | Sprint 1 plan, labels, task/PR templates, and milestone board |
| **L5** | [#6](https://github.com/prayag-kachhia/AI-Interviewer/issues/6) | Prayag (`@prayag-kachhia`) | Not planned | Mid-sprint stub integration check — superseded by direct integration of Slice A (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) |
| **L6** | [#7](https://github.com/prayag-kachhia/AI-Interviewer/issues/7) | Prayag (`@prayag-kachhia`) | Not planned | End-of-sprint demo tracking issue — superseded by direct integration and PRs [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)–[#29](https://github.com/prayag-kachhia/AI-Interviewer/pull/29) |
| **L7** | [#8](https://github.com/prayag-kachhia/AI-Interviewer/issues/8) | Prayag (`@prayag-kachhia`) | Completed (`da54637`) | Approved generic 3-category evaluation rubric (Communication, Technical depth, Structure) |
| **LS1** | [#9](https://github.com/prayag-kachhia/AI-Interviewer/issues/9) | Vishwa (`@Vishwa7399`) | Completed (PR [#64](https://github.com/prayag-kachhia/AI-Interviewer/pull/64)) | Throwaway Gemini Live voice spike in `spike/` confirming GO for live audio + transcriptions |
| **LS2** | [#10](https://github.com/prayag-kachhia/AI-Interviewer/issues/10) | Kishan (`@kishan-savani-ops`) | Completed (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) | Role picker and `POST /api/sessions` creating `Session` rows |
| **LS3** | [#11](https://github.com/prayag-kachhia/AI-Interviewer/issues/11) | Vishwa (`@Vishwa7399`) | Completed (PR [#24](https://github.com/prayag-kachhia/AI-Interviewer/pull/24)) | `POST /api/sessions/:id/voice-token` minting short-lived tokens with ownership check (404) |
| **LS4** | [#12](https://github.com/prayag-kachhia/AI-Interviewer/issues/12) | Kishan (`@kishan-savani-ops`) | Completed (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) | Live interview screen, `POST /api/sessions/:id/turns`, and `POST /api/sessions/:id/end` |
| **FB1** | [#13](https://github.com/prayag-kachhia/AI-Interviewer/issues/13) | Praneel (`@Praneel2309`) | Completed (PR [#26](https://github.com/prayag-kachhia/AI-Interviewer/pull/26)) | Results screen polling `GET /api/sessions/:id/feedback` with `pending`, `ready`, and `failed` states |
| **FB2** | [#14](https://github.com/prayag-kachhia/AI-Interviewer/issues/14) | Ved (`@Patel-Ved-702`) | Completed (PR [#25](https://github.com/prayag-kachhia/AI-Interviewer/pull/25)) | `jobs` and `feedback` Prisma migration plus `SELECT ... FOR UPDATE SKIP LOCKED` worker |
| **FB3** | [#15](https://github.com/prayag-kachhia/AI-Interviewer/issues/15) | Shaurya (`@Shaurya9989`) | Completed (PR [#29](https://github.com/prayag-kachhia/AI-Interviewer/pull/29)) | `session.ended` job handler and `GET /api/sessions/:id/feedback` with FR-27 404 ownership check |
| **FB4** | [#16](https://github.com/prayag-kachhia/AI-Interviewer/issues/16) | Feedback team / Rahi (`@Rahi2310`) | Completed (PR [#29](https://github.com/prayag-kachhia/AI-Interviewer/pull/29)) | Generic rubric draft (`da54637`) and Gemini evaluator service (`evaluator.service.ts`) |
| **ID1** | [#17](https://github.com/prayag-kachhia/AI-Interviewer/issues/17) | Raj (`@Raj-PaTel-007`) | Completed (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) | Supabase Postgres & Prisma configuration (`users`, `Resume`, `Session`, `Turn` initial schema) |
| **ID2** | [#18](https://github.com/prayag-kachhia/AI-Interviewer/issues/18) | Prakriti (`@PrakritiPandey24`) | Completed (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) | Supabase sign-in/sign-up screen and Bearer token injection in `apps/web/src/lib/api.ts` |
| **ID3** | [#19](https://github.com/prayag-kachhia/AI-Interviewer/issues/19) | Vismay (`@vismay0101`) | Completed (PR [#23](https://github.com/prayag-kachhia/AI-Interviewer/pull/23)) | JWT authentication middleware (`auth.ts`) and 404 isolation for non-owned resources |

## Who Did What (from Merged PRs)

| Merged PR | Date | Author(s) | Contribution |
|---|---|---|---|
| **#1** | 2026-09-24 | Prayag Kachhia | Sprint 1 plan (`docs/archive/sprint-1.md`), team assignments, `CONTRIBUTING.md`, issue & PR templates |
| **#23** | 2026-09-28 | Prayag Kachhia *(importing Slice A built by Identity & Live Session teams: Kishan, Raj, Prakriti, Vismay)* | Express 5 + Prisma 5 API (`apps/api`) and React 19 + Vite web app (`apps/web`), Supabase auth, CORS fix, sessions/turns/end/resume baseline |
| **#24** | 2026-09-28 | Vishwa Prajapati (ported by Prayag) | Voice token endpoint (`LS3`) and unit tests |
| **#25** | 2026-09-28 | Ved Patel (ported by Prayag) | `jobs` + `feedback` migration and `SKIP LOCKED` job queue worker (`FB2`) |
| **#26** | 2026-09-28 | Praneel Sharma (ported by Prayag) | Results screen with polling and `pending` / `ready` / `failed` states (`FB1`) |
| **#27** | 2026-09-28 | Prayag Kachhia | CI workflow (`.github/workflows/ci.yml`) running typecheck, Postgres migrations, and Vitest (`L3`) |
| **#28** | 2026-09-28 | Prayag Kachhia | Shared Zod schemas in `packages/contracts` (`L1`) |
| **#29** | 2026-09-28 | Prayag Kachhia, Shaurya Pratap, Rahi Narodia | `session.ended` feedback job, `GET /api/sessions/:id/feedback`, and generic Gemini evaluator (`FB3`, `FB4`) |
| **#30** | 2026-09-28 | Prayag Kachhia | Recorded Sprint 1 outcome and Express/Prisma/Bun ADR context |
| **#31** | 2026-09-29 | Prayag Kachhia | Contributor name typo fix |
| **#55** | 2026-10-15 | Prakriti Pandey | Added Sprint 1 user and developer guide (`docs/archive/Sprint1_Documentation.md`) |
| **#58** | 2026-10-25 | Prayag Kachhia, Rahi Narodia, Ved Patel, Vishwa Prajapati, Praneel Sharma | Backfilled teammates' original Sprint 1 commits into `main` history |
| **#64** | 2026-10-25 | Vishwa Prajapati (ported by Prayag) | Merged the Gemini Live voice spike prototype (`spike/`, `LS1`) |

## What Slipped

Moved out of Sprint 1 (recorded on 28 Sep in [`docs/archive/sprint-1.md`](../archive/sprint-1.md#moved-to-sprint-2-after-exams)):

- **Browser-side Gemini Live adapter:** Sprint 1 shipped the server token endpoint (`LS3`) and the throwaway spike (`LS1`), while live interviews in `apps/web` still used `BrowserWebSpeechVoiceAdapter` and a local question provider.
- **Per-role rubrics (OI-3):** Evaluator shipped with one generic rubric (`Communication`, `Technical depth`, `Structure`).
- **Feedback retry on failure (NFR-04):** Failed evaluations stayed failed with no retry endpoint or button.
- **Data control & privacy:** Deleting individual sessions, cascade account deletion (`FR-28`), and 30-day retention purge (`NFR-11`).
- **GitHub context (`FR-10`):** Deferred past Sprint 1.
- **Latency & quality tooling:** Measuring `NFR-01` / `NFR-03` response times, ESLint import boundaries, and Prettier.

## Sequence Diagram — Walking Skeleton Interview Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate as Candidate
    participant Web as Web App (React SPA)
    participant Supa as Supabase Auth
    participant API as API Server (Express 5)
    participant DB as PostgreSQL (Prisma)
    participant Worker as Job Worker
    participant Gemini as Gemini API

    Candidate->>Web: Sign in (email / password)
    Web->>Supa: signInWithPassword()
    Supa-->>Web: JWT Access Token

    Candidate->>Web: Pick role and start session
    Web->>API: POST /api/sessions { roleId } (Bearer JWT)
    API->>Supa: Verify JWT -> req.user
    API->>DB: INSERT INTO sessions (status: LIVE)
    DB-->>API: Session row
    API-->>Web: 201 Created { session }

    loop Spoken turns via BrowserWebSpeechVoiceAdapter
        Web->>Candidate: Speak question (SpeechSynthesis)
        Candidate-->>Web: Spoken answer (SpeechRecognition)
        Web->>API: POST /api/sessions/:id/turns { speaker, text, timestampSec }
        API->>DB: INSERT INTO turns
        DB-->>API: Turn row
    end

    Candidate->>Web: End interview
    Web->>API: POST /api/sessions/:id/end
    API->>DB: $transaction: UPDATE session ENDED + INSERT job(session.ended)
    DB-->>API: Committed
    API-->>Web: 200 OK

    Worker->>DB: SELECT ... FROM jobs FOR UPDATE SKIP LOCKED
    DB-->>Worker: Claimed session.ended job
    Worker->>DB: SELECT turns for session
    Worker->>Gemini: Evaluate transcript with generic rubric
    Gemini-->>Worker: JSON { summary, scores }
    Worker->>DB: UPDATE feedback(ready) + UPDATE job(completed)

    loop Poll every 3s
        Web->>API: GET /api/sessions/:id/feedback
        API->>DB: SELECT feedback WHERE sessionId AND userId
        DB-->>API: Feedback (ready)
        API-->>Web: 200 OK { status: ready, summary, scores }
    end
    Web-->>Candidate: Render feedback scores
```

## Class Diagram — Sprint 1 Core Modules

```mermaid
classDiagram
    class User {
        +String id
        +String supabaseUserId
        +String name
        +String email
        +DateTime createdAt
    }

    class Session {
        +String id
        +String userId
        +String role
        +SessionStatus status
        +DateTime startedAt
        +DateTime endedAt
    }

    class Turn {
        +String id
        +String sessionId
        +Int turnIndex
        +TurnSpeaker speaker
        +String text
        +Float timestampSec
    }

    class Job {
        +String id
        +String type
        +String sessionId
        +Json payload
        +String status
        +Int attempts
        +String lockedBy
        +DateTime lockedAt
        +String lastError
    }

    class Feedback {
        +String id
        +String sessionId
        +String status
        +String summary
        +Json scores
    }

    class VoiceSessionAdapter {
        <<interface>>
        +String providerLabel
        +Boolean isExternalProvider
        +connect(sessionId, callbacks, token) Promise~void~
        +setMuted(muted) void
        +disconnect() void
    }

    class BrowserWebSpeechVoiceAdapter {
        -SpeechRecognition recognition
        -MediaStream mediaStream
        +connect(sessionId, callbacks, token) Promise~void~
        +setMuted(muted) void
        +disconnect() void
    }

    class JobQueueService {
        +enqueueJob(params) Promise~Job~
        +claimNextJob(workerId, jobType) Promise~Job~
        +completeJob(jobId) Promise~void~
        +failJob(jobId, error) Promise~void~
    }

    class EvaluatorService {
        +evaluateTranscript(input: EvaluationInput, options) Promise~Evaluation~
    }

    User "1" --> "*" Session : owns
    Session "1" --> "*" Turn : records
    Session "1" --> "0..1" Feedback : evaluated by
    Session "1" --> "*" Job : triggers
    VoiceSessionAdapter <|.. BrowserWebSpeechVoiceAdapter : implements
    JobQueueService ..> Job : claims with SKIP LOCKED
    EvaluatorService ..> Feedback : produces
```
