# Sprints 3–4 — Architecture Reset, Codebase Flatten & Core Features

> **Dates:**
> - **Sprint 3:** Sun 25 Oct – Sat 7 Nov 2026 *(GitHub Milestone 3 closed `2026-12-02`: 26/26 issues closed)*
> - **Sprint 4:** Sat 7 Nov – Fri 13 Nov 2026 *(with late Auth/GitHub PRs merging through 27 Nov; GitHub Milestone 4 closed `2026-12-02`: 39/39 issues closed)*
>
> **GitHub Milestones:** [Sprint 3](https://github.com/prayag-kachhia/AI-Interviewer/milestone/3) · [Sprint 4](https://github.com/prayag-kachhia/AI-Interviewer/milestone/4)  
> **Source Plans:** [`docs/archive/sprint-3.md`](../archive/sprint-3.md), [`docs/final-sprints.md`](../final-sprints.md)

*(Sprint 3 began on 25–28 Oct under `docs/archive/sprint-3.md` covering Sprints 3 and 4; on 7 Nov, `docs/final-sprints.md` reorganized the remaining backlog and in-flight PRs into Sprint 4 and Sprint 5.)*

## Goal

1. **Sprint 3:** Fix live-site bugs (`B1`–`B4`), upgrade Prisma 5 → 7, add Google sign-in, build the Gemini Live voice hook and audio helpers, lock server-side briefings into ephemeral tokens, add cascade deletes and resume-aware sessions, and prepare the flattened folder architecture.
2. **Sprint 4:** Land the API (`routes/`) and web (`screens/`) flatten (`P-1`, `P-2`), stabilize real-time Gemini Live voice with automatic browser-speech fallback (`VI-1`, `VI-8`, `VI-2`, `VI-3`), unify the interviewer brain (`briefingFor`, 3-phase progression, guardrails, `next-question`, typed mode), fix live-site feedback and introduce per-role rubrics (`S-1`, `S-2`, `S-4`, `PN-1`, `PN-2`, `PN-8`), launch the Tailwind v4 design-system foundation (`P-4`–`P-8`), deliver history (`RH-1`–`RH-3`), topic weaknesses (`V-1`–`V-3`), data export & GitHub sign-in/contributions (`VM-1`, `VM-2`, `VM-9`, `VM-11`, `VM-12`), and harden auth (`RJ-1`–`RJ-4`).

## Stories and Issues Done

### Milestone 3 (Sprint 3 — 26 issues closed: 25 Completed, 1 Not Planned)

- **Architecture, Cleanup & Upgrade:** `#66`–`#69`, `#73` (dead files, PR [#114](https://github.com/prayag-kachhia/AI-Interviewer/pull/114)), `#76` (strip ticket IDs, PR [#111](https://github.com/prayag-kachhia/AI-Interviewer/pull/111)), `#51` (Prisma 5 → 7 upgrade, PR [#115](https://github.com/prayag-kachhia/AI-Interviewer/pull/115)), `#101` (docs follow code, PR [#277](https://github.com/prayag-kachhia/AI-Interviewer/pull/277)).
- **Live Voice & Room Stabilization:** `#54` / `#91` (GoAway & session resumption, PR [#120](https://github.com/prayag-kachhia/AI-Interviewer/pull/120)), `#59`–`#62` (voice bugs B1–B4, superseded by `#83` / `#91`), `#72` (`useGeminiLive` hook, PR [#110](https://github.com/prayag-kachhia/AI-Interviewer/pull/110)), `#81` (tested pure audio helpers, PR [#107](https://github.com/prayag-kachhia/AI-Interviewer/pull/107)), `#82` (5s timeout & `v1beta` token endpoint, PR [#108](https://github.com/prayag-kachhia/AI-Interviewer/pull/108)), `#83` (server-authoritative turn timestamps, PR [#106](https://github.com/prayag-kachhia/AI-Interviewer/pull/106)), `#87` (locked server briefing in voice token, PR [#113](https://github.com/prayag-kachhia/AI-Interviewer/pull/113)), `#105` (`TranscriptAccumulator`, PR [#105](https://github.com/prayag-kachhia/AI-Interviewer/pull/105)), `#126` (split `InterviewRoom` into `useInterview` + cards, PR [#126](https://github.com/prayag-kachhia/AI-Interviewer/pull/126)).
- **Feedback, Identity & Privacy:** `#63` / `#86` (evaluate CLI & timing, PR [#122](https://github.com/prayag-kachhia/AI-Interviewer/pull/122)), `#77` (FR-28 cascade deletes migration, PR [#116](https://github.com/prayag-kachhia/AI-Interviewer/pull/116)), `#84` (5 transcript fixtures, PR [#104](https://github.com/prayag-kachhia/AI-Interviewer/pull/104)), `#90` (resume-aware sessions, PR [#123](https://github.com/prayag-kachhia/AI-Interviewer/pull/123) & [#213](https://github.com/prayag-kachhia/AI-Interviewer/pull/213)), `#92` (feedback contract & retry endpoint, PR [#129](https://github.com/prayag-kachhia/AI-Interviewer/pull/129)), `#96` (Google sign-in, PR [#119](https://github.com/prayag-kachhia/AI-Interviewer/pull/119)).
- **Closed as Not Planned:** `#79` (*Evaluate feedback directly when a session ends; delete the job queue and worker*) — reversed by Decision #2 in `docs/final-sprints.md`, keeping the Postgres `SKIP LOCKED` job queue and rebuilding retry safely in `#129` (`V-1`).

### Milestone 4 (Sprint 4 — 39 issues closed, all Completed)

| Owner | Issues Completed |
|---|---|
| **Prayag** | `P-1` (#74, API flatten), `P-2` (#75, Web flatten & dead-code sweep), `P-4` (#132, Tailwind v4 tokens), `P-5` (#133, UI primitives pt. 1), `P-6` (#134, UI primitives pt. 2), `P-7` (#135, setup fields API), `P-8` (#136, NewInterview restyled) |
| **Vishwa** | `VI-1` (#130, `GeminiLiveVoiceAdapter`), `VI-2` (#88, sequential Live turns via `TranscriptAccumulator`), `VI-3` (#142, GoAway reconnect & banner), `VI-8` (#141, wire Live adapter + browser fallback) |
| **Kishan** | `K-1` (#147, `briefingFor(session)`), `K-2` (#89, countdown & End dialog), `K-3` (#148, failure screen with Retry & Type instead), `K-4` (#149, 3-phase progression), `K-5` (#150, prompt-injection/off-topic guardrails), `K-11` (#188, global `AppError` handler) |
| **Prakriti** | `PK-3` (#155, `POST /api/sessions/:id/next-question`), `PK-4` (#156, typed interview mode), `PK-7` (#159, no repeat questions across last 3 interviews) |
| **Shaurya** | `S-1` (#161, fix live feedback & pin Gemini models), `S-2` (#162, retry transient Gemini errors), `S-4` (#95, benchmark script with real numbers) |
| **Praneel** | `PN-1` (#93, per-role rubrics), `PN-2` (#168, calibrate role rubrics), `PN-8` (#170, technology-independent scoring) |
| **Rahi** | `RH-1` (#85, transcript on Results), `RH-2` (#175, `GET /api/sessions`), `RH-3` (#94, History page & Try again) |
| **Ved** | `V-2` (#181, `insights.refresh` & `ImprovementPlan`), `V-3` (#182, curated `resources.ts`) |
| **Vismay** | `VM-2` (#97, delete-one-interview), `VM-9` (#192, `GET /api/me/export`), `VM-11` (#194, GitHub sign-in), `VM-12` (#195, GitHub contributions analysis) |
| **Raj** | `RJ-1` (#78, heuristic fallback indicator), `RJ-2` (#103, shared `CandidateProfile` schema), `RJ-3` (#197, password reset + strength meter), `RJ-4` (#198, stay signed in) |

## Who Did What (from Merged PRs)

| Author | Merged PRs (Sprints 3–4) | Key Deliverables |
|---|---|---|
| **Prayag Kachhia** | `#70`, `#71`, `#65`, `#102`, `#117`, `#118`, `#128`, `def8aa5`, `#227`, `#228`, `#242`, `#261`, `#277` | Sprint 3–4 plans & docs, API flatten (`#118`), Web flatten (`#128`), Tailwind v4 (`P-4`), `components/ui` primitives (`P-5`, `P-6`), setup fields `company`/`level`/`focus`/`mode` (`P-7`, `P-8`) |
| **Vishwa Prajapati** | `#107`, `#110`, `#120`, `#208`, `#216`, `#226`, `#241` | `audio.ts` pure helpers, `useGeminiLive` + resumption, `GeminiLiveVoiceAdapter` (`VI-1`), GoAway/network reconnect (`VI-3`), room Live wiring + fallback (`VI-8`), sequential `TranscriptAccumulator` turn saving (`VI-2`) |
| **Kishan Savani** | `#108`, `#113`, `#205`, `#206`, `#207`, `#209`, `#221`, `#251` | Voice token 5s timeout & locked briefing, `briefingFor(session)` (`K-1`), 3-phase progression (`K-4`), guardrails (`K-5`), countdown & End dialog (`K-2`), global `AppError` handler (`K-11`), failure screen (`K-3`) |
| **Prakriti Pandey** | `#105`, `#106`, `#126`, `#214`, `#215`, `#248` | Server-set turn timestamps, `TranscriptAccumulator`, `InterviewRoom` split into `useInterview` + cards, `POST /next-question` (`PK-3`), `recentQuestions` non-repetition (`PK-7`), typed interview mode (`PK-4`) |
| **Shaurya Pratap** | `#122`, `#212`, `#218`, `#220` | `evaluate.ts` CLI, fixed live feedback structured schema & pinned models in `deploy.yml` (`S-1`), worker transient error retries (`S-2`), `bench.ts` numbers (`S-4`) |
| **Praneel Sharma** | `#104`, `#121`, `#223`, `#225` | 5 evaluator transcript fixtures, per-role rubrics with backward-compatible optional fields (`PN-1`), rubric calibration (`PN-2`), tech-independent scoring (`PN-8`) |
| **Rahi Narodia** | `#125`, `#127`, `#219` | Transcript display on Results (`RH-1`), `GET /api/sessions` history list (`RH-2`), `HistoryPage` + `Try again` wiring (`RH-3`) |
| **Ved Patel** | `#129`, `#210`, `#224` | `Feedback.error` + `POST /feedback/retry` (`V-1`), curated learning resources (`V-3`), `insights.refresh` job & `ImprovementPlan` (`V-2`) |
| **Vismay Solanki** | `#111`, `#116`, `#123`, `#124`, `#213`, `#256`, `#322`, `#324` | Cascade deletion migration (`#77`), resume-aware sessions (`VM-1`), delete single interview (`VM-2`), personal data export (`VM-9`), GitHub OAuth sign-in (`VM-11`), GitHub contributions job (`VM-12`) |
| **Raj Patel** | `#114`, `#115`, `#119`, `#254`, `#255`, `#259`, `#288` | Dead-file cleanup, Prisma 5 → 7 upgrade, Google OAuth (`#119`), `CandidateProfile` contract (`RJ-2`), heuristic fallback notice (`RJ-1`), password reset & strength validation (`RJ-3`), stay signed in (`RJ-4`) |

## What Slipped

- **Timeline spill into Sprint 5:** While all 26 Milestone 3 issues and all 39 Milestone 4 issues were eventually closed, several Sprint 4 items merged during the Sprint 5 calendar window (14–27 Nov): `PK-4` (15 Nov), `K-3` (15 Nov), `VM-9` (15 Nov), `RJ-1` / `RJ-2` / `RJ-3` (15–16 Nov), `P-8` (17 Nov), `VI-2` (17 Nov), `RJ-4` (17 Nov), `VM-11` (20 Nov), and `VM-12` (27 Nov).
- **Job-queue removal (`#79`):** Dropped intentionally; the team retained the Postgres job queue and added `Feedback.error` + `POST /feedback/retry` (`V-1`) instead.
- **Unfinished Sprint 4/5 bridge items carried forward:** `VM-13` (judging meaningful GitHub PRs) depended on `VM-12` (merged 27 Nov) and stayed open into Sprint 6.

## Sequence Diagram — Unified Live Voice, Fallback & Typed Interview Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Setup as NewInterview / Room
    participant API as Express Routes & Services
    participant DB as PostgreSQL (Prisma 7)
    participant Live as Gemini Live WS
    participant Worker as Job Worker + Gemini Flash

    Candidate->>Setup: Pick role, focus, company, level, mode
    Setup->>API: POST /api/sessions
    API->>DB: Link latest Resume + INSERT Session (status: LIVE)
    API-->>Setup: 201 Created { session }

    alt mode == "voice"
        Setup->>API: POST /api/sessions/:id/voice-token
        API->>DB: Load Session, Resume summary, past 3 sessions' AI turns
        API->>API: briefingFor(session) [3 phases + guardrails]
        API->>Live: Mint ephemeral auth token (v1beta, locked setup)
        API-->>Setup: { token }
        Setup->>Live: WebSocket connect (BidiGenerateContentConstrained)
        alt Connected
            Live-->>Setup: setupComplete + audio + transcriptions
            Setup->>Setup: TranscriptAccumulator buffers chunks -> flushes on turnComplete/interrupted
            Setup->>API: POST /api/sessions/:id/turns (sequential)
            Note over Setup,Live: On GoAway or drop -> reconnect with resumptionHandle (max 3x)
        else Token or WS fails
            Setup->>Setup: Fallback to BrowserWebSpeechVoiceAdapter
            Setup->>API: POST /api/sessions/:id/next-question
            API->>Worker: Generate 1 question via briefingFor() + turns
        end
    else mode == "typed"
        Setup->>API: POST /api/sessions/:id/next-question
        API-->>Setup: AI turn
    end

    Candidate->>Setup: Confirm End (EndConfirmationDialog)
    Setup->>API: POST /api/sessions/:id/end
    API->>DB: $transaction: Session ENDED + job(session.ended) + feedback(pending)
    Worker->>DB: Claim job -> evaluateTranscript(rubric) -> UPDATE feedback(ready)
    Worker->>DB: Enqueue insights.refresh -> update ImprovementPlan
```

## Class Diagram — Sprints 3–4 Architecture Additions

```mermaid
classDiagram
    class VoiceSessionAdapter {
        <<interface>>
        +String providerLabel
        +Boolean isExternalProvider
        +connect(sessionId, callbacks, token) Promise~void~
        +setMuted(muted) void
        +sendText(text) void
        +disconnect() void
    }

    class GeminiLiveVoiceAdapter {
        -WebSocket ws
        -TranscriptAccumulator accumulator
        -String resumptionHandle
        -Int reconnectAttempts
        +connect(sessionId, callbacks) Promise~void~
        +sendText(text) void
        +disconnect() void
    }

    class BrowserWebSpeechVoiceAdapter {
        -SpeechRecognition recognition
        +connect(sessionId, callbacks, token) Promise~void~
        +sendText(text) void
        +disconnect() void
    }

    class TranscriptAccumulator {
        -TurnSpeaker currentSpeaker
        -String currentBuffer
        +handleChunk(speaker, chunk) void
        +flushTurn() void
        +flushIfSpeaker(speaker) void
        +reset() void
    }

    class BriefingService {
        +briefingFor(session) Promise~String~
        +buildBriefing(input) String
        +calculatePhaseTiming(totalMin) Object
    }

    class RubricsService {
        +getRubric(roleId) Rubric
    }

    class AppError {
        +Int status
    }
    class NotFoundError
    class SessionEndedError
    class InvalidRoleError
    class VoiceProviderTimeoutError
    class FeedbackRetryConflictError
    class InterviewerTimeoutError

    class ImprovementPlan {
        +String id
        +String userId
        +Json topics
    }

    class GithubProfile {
        +String id
        +String userId
        +String login
        +Json contributions
    }

    VoiceSessionAdapter <|.. GeminiLiveVoiceAdapter
    VoiceSessionAdapter <|.. BrowserWebSpeechVoiceAdapter
    GeminiLiveVoiceAdapter *-- TranscriptAccumulator
    AppError <|-- NotFoundError
    AppError <|-- SessionEndedError
    AppError <|-- InvalidRoleError
    AppError <|-- VoiceProviderTimeoutError
    AppError <|-- FeedbackRetryConflictError
    AppError <|-- InterviewerTimeoutError
    BriefingService ..> RubricsService : complements
    User "1" --> "0..1" ImprovementPlan : tracks
    User "1" --> "0..1" GithubProfile : links
```
