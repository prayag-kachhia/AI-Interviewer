# Sprint 3 — Architecture Reset, Codebase Flatten, Voice Transport & Server Briefing

> **Dates:** Sun 25 Oct – Fri 6 Nov 2026 *(re-planned by [`docs/final-sprints.md`](../final-sprints.md) on 7 Nov; the last Milestone 3 PRs merged through 9 Nov, with the docs follow-up `#277` on 17 Nov, and the flatten, voice, and briefing slice from Milestone 4 merged 9–17 Nov 2026, overlapping Sprints 4 and 5; GitHub Milestone 3 closed `2026-12-02`: 26/26 issues closed)*  
> **GitHub Milestones:** [Sprint 3](https://github.com/prayag-kachhia/AI-Interviewer/milestone/3) *(26 closed)* · Flatten / Voice / Briefing slice of [Sprint 4](https://github.com/prayag-kachhia/AI-Interviewer/milestone/4)  
> **Source Plans:** [`docs/archive/sprint-3.md`](../archive/sprint-3.md), [`docs/final-sprints.md`](../final-sprints.md)

## Goal

Reset the post-mid-evaluation architecture onto a clean, flattened layout (`routes/` on the API, `screens/` on the web) with centralized `AppError` handling (`K-11`), upgrade Prisma 5 → 7, fix Sprint 2 live bugs (`B1`–`B4`), replace the fixed question script with real-time **Gemini Live voice + automatic browser-speech fallback** (`VI-1`, `VI-8`, `VI-2`, `VI-3`) and a **unified server-side interviewer brain** (`briefingFor`, 3-phase progression, guardrails, `next-question`, typed mode, no repeated questions across the last 3 sessions).

## Stories and Issues Done

### Milestone 3 (26 issues closed: 25 Completed, 1 Not Planned)

- **Architecture, Cleanup & Upgrade:** `#66`–`#69` (`#69`: split `InterviewRoom` into `useInterview` + cards, PR [#126](https://github.com/prayag-kachhia/AI-Interviewer/pull/126)), `#73` (dead files, PR [#114](https://github.com/prayag-kachhia/AI-Interviewer/pull/114)), `#76` (strip ticket IDs, PR [#111](https://github.com/prayag-kachhia/AI-Interviewer/pull/111)), `#101` (docs follow code, PR [#277](https://github.com/prayag-kachhia/AI-Interviewer/pull/277)).
- **Voice & Room Stabilization:** `#54` / `#91` (`GoAway` & session resumption, PR [#120](https://github.com/prayag-kachhia/AI-Interviewer/pull/120)), `#59`–`#62` (voice bugs B1–B4, superseded by `#83` / `#91`), `#72` (`useGeminiLive` hook, PR [#110](https://github.com/prayag-kachhia/AI-Interviewer/pull/110)), `#81` (pure audio helpers, PR [#107](https://github.com/prayag-kachhia/AI-Interviewer/pull/107)), `#82` (5 s timeout & `v1beta` token endpoint, PR [#108](https://github.com/prayag-kachhia/AI-Interviewer/pull/108)), `#83` (server-set turn timestamps, PR [#106](https://github.com/prayag-kachhia/AI-Interviewer/pull/106)), `#87` (locked briefing in voice token, PR [#113](https://github.com/prayag-kachhia/AI-Interviewer/pull/113)).
- **Early Feature Foundations Landed in Milestone 3:** `#63` / `#86` (`evaluate.ts` CLI, PR [#122](https://github.com/prayag-kachhia/AI-Interviewer/pull/122)), `#77` (`FR-28` cascade deletes migration, PR [#116](https://github.com/prayag-kachhia/AI-Interviewer/pull/116)), `#84` (5 evaluator fixtures, PR [#104](https://github.com/prayag-kachhia/AI-Interviewer/pull/104)), `#90` (resume-aware sessions, PR [#123](https://github.com/prayag-kachhia/AI-Interviewer/pull/123) & [#213](https://github.com/prayag-kachhia/AI-Interviewer/pull/213)), `#92` (`Feedback.error` + retry endpoint, PR [#129](https://github.com/prayag-kachhia/AI-Interviewer/pull/129)), `#96` (Google sign-in, PR [#119](https://github.com/prayag-kachhia/AI-Interviewer/pull/119)).
- **Outside Milestone 3:** `#51` (Prisma 5 → 7 upgrade, PR [#115](https://github.com/prayag-kachhia/AI-Interviewer/pull/115); the issue has no milestone) and PR [#105](https://github.com/prayag-kachhia/AI-Interviewer/pull/105) (`TranscriptAccumulator`; it references `#88` without closing it).
- **Closed as Not Planned:** `#79` (*Evaluate feedback directly when a session ends; delete the job queue and worker*) — reversed by Decision #2 in [`docs/final-sprints.md`](../final-sprints.md), keeping the Postgres `SKIP LOCKED` job queue and adding retry cleanly in `#129` (`V-1`).

### Flatten, `AppError`, Voice & Briefing Slice (Milestone 4)

- **Flatten & Error Handling:** `P-1` (#74, API flatten PR [#118](https://github.com/prayag-kachhia/AI-Interviewer/pull/118)), `P-2` (#75, Web flatten PR [#128](https://github.com/prayag-kachhia/AI-Interviewer/pull/128)), `K-11` (#188, global `AppError` mapping PR [#221](https://github.com/prayag-kachhia/AI-Interviewer/pull/221)).
- **Live Voice + Fallback:** `VI-1` (#130, `GeminiLiveVoiceAdapter` PR [#208](https://github.com/prayag-kachhia/AI-Interviewer/pull/208)), `VI-8` (#141, wire Live adapter with automatic fallback PR [#226](https://github.com/prayag-kachhia/AI-Interviewer/pull/226)), `VI-2` (#88, sequential Live turn saving PR [#241](https://github.com/prayag-kachhia/AI-Interviewer/pull/241)), `VI-3` (#142, `GoAway`/network reconnect banner PR [#216](https://github.com/prayag-kachhia/AI-Interviewer/pull/216)).
- **Interviewer Brain & Room Controls:** `K-1` (#147, `briefingFor` PR [#205](https://github.com/prayag-kachhia/AI-Interviewer/pull/205)), `K-4` (#149, 3-phase progression PR [#206](https://github.com/prayag-kachhia/AI-Interviewer/pull/206)), `K-5` (#150, prompt-injection & off-topic guardrails PR [#207](https://github.com/prayag-kachhia/AI-Interviewer/pull/207)), `K-2` (#89, countdown & End dialog PR [#209](https://github.com/prayag-kachhia/AI-Interviewer/pull/209)), `K-3` (#148, failure screen with Retry & Type instead PR [#251](https://github.com/prayag-kachhia/AI-Interviewer/pull/251)), `PK-3` (#155, `POST /next-question` PR [#214](https://github.com/prayag-kachhia/AI-Interviewer/pull/214)), `PK-4` (#156, typed mode PR [#248](https://github.com/prayag-kachhia/AI-Interviewer/pull/248)), `PK-7` (#159, no repeat questions from last 3 sessions PR [#215](https://github.com/prayag-kachhia/AI-Interviewer/pull/215)).

*(Feature streams from Milestone 4 — per-role rubrics, UI tokens/setup fields, auth/OAuth/OTP, history, insights, and `GithubProfile` — are documented in [sprint-4.md](sprint-4.md).)*

## Who Did What (from Merged PRs)

| Author | Merged PRs | Key Deliverables |
|---|---|---|
| **Prayag Kachhia** | `#65`, `#70`, `#71`, `#102`, `#117`, `#118`, `#128`, `#277` | Sprint 3–4 plans, API flatten (`#118`), Web flatten & dead-code sweep (`#128`), updated guides (`#277`) |
| **Vishwa Prajapati** | `#107`, `#110`, `#120`, `#208`, `#216`, `#226`, `#241` | `audio.ts` pure helpers, `useGeminiLive` + resumption, `GeminiLiveVoiceAdapter` (`VI-1`), `GoAway` reconnect (`VI-3`), room Live wiring + fallback (`VI-8`), sequential `TranscriptAccumulator` turn saving (`VI-2`) |
| **Kishan Savani** | `#108`, `#113`, `#205`, `#206`, `#207`, `#209`, `#221`, `#251` | 5 s token timeout (`v1beta`), locked briefing, `briefingFor(session)` (`K-1`), 3-phase progression (`K-4`), guardrails (`K-5`), countdown & End dialog (`K-2`), global `AppError` handler (`K-11`), failure screen (`K-3`) |
| **Prakriti Pandey** | `#105`, `#106`, `#126`, `#214`, `#215`, `#248` | Server-set turn timestamps, `TranscriptAccumulator`, `InterviewRoom` split into `useInterview` + cards, `POST /next-question` (`PK-3`), `recentQuestions` (`PK-7`), typed mode (`PK-4`) |
| **Raj Patel** | `#114`, `#115`, `#119` | Unused file cleanup (`#73`), Prisma 5 → 7 upgrade (`#51`), Google sign-in (`#96`) |
| **Vismay Solanki** | `#111`, `#116`, `#123`, `#213` | Removed ticket IDs (`#76`), cascade delete migration (`#77`), resume-aware sessions (`#90`) |
| **Shaurya Pratap** | `#122` | `evaluate.ts` CLI and timing script (`#86`) |
| **Praneel Sharma** | `#104` | 5 hand-written evaluator transcript fixtures (`#84`) |
| **Ved Patel** | `#129` | `Feedback.error` migration + `POST /api/sessions/:id/feedback/retry` (`#92`, `V-1`) |

## What Slipped

- **Re-scoped into Sprint 4 & Sprint 5 (`docs/final-sprints.md`, 7 Nov):** The original Sprint 3 plan (`docs/archive/sprint-3.md`) ran behind the feature dates, so remaining items were reorganized into Wave 1 (Sprint 4) and Wave 2 (Sprint 5) on 7 Nov.
- **Milestone 4 slice landed after the sprint:** the flatten, voice, and briefing PRs merged 9–13 Nov, during Sprint 4's window, and `K-3` (15 Nov), `PK-4` (15 Nov), and `VI-2` (17 Nov) merged during the Sprint 5 calendar window.
- **Dropped task (`#79`):** Removing the Postgres job queue was rejected; the queue remained in place.

## Sequence Diagram — Live Voice, Browser Fallback & Typed `next-question` Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Room as InterviewRoom (useInterview)
    participant API as Express Routes & Services
    participant DB as PostgreSQL (Prisma 7)
    participant Live as Gemini Live WS
    participant Flash as Gemini Flash (API)
    participant Worker as Job Worker

    Candidate->>Room: Start interview
    Room->>API: POST /api/sessions
    API->>DB: Link latest Resume + INSERT Session (status: LIVE)
    API-->>Room: 201 Created { session }

    alt mode == "voice"
        Room->>API: POST /api/sessions/:id/voice-token
        API->>DB: Load Session, Resume summary, recentQuestions(userId, roleId, 3)
        API->>API: briefingFor(session) [3 phases + guardrails]
        API->>Live: mintVoiceToken({ briefing })
        API-->>Room: { token }
        Room->>Live: WebSocket connect (BidiGenerateContentConstrained)
        alt Connected
            Live-->>Room: setupComplete + audio + transcriptions
            Room->>Room: TranscriptAccumulator buffers chunks -> flushes on turnComplete/interrupted
            Room->>API: POST /api/sessions/:id/turns (sequential)
            Note over Room,Live: On GoAway or drop -> reconnect with resumptionHandle (max 3x)
        else Token or WS fails
            Room->>Room: Fallback to BrowserWebSpeechVoiceAdapter
            Room->>API: POST /api/sessions/:id/next-question
            API->>Flash: generateNextQuestion(sessionId, userId, options) + briefingFor()
            Flash-->>API: Next question -> save AI Turn
        end
    else mode == "typed"
        Room->>API: POST /api/sessions/:id/next-question
        API->>Flash: generateNextQuestion(sessionId, userId, options) + briefingFor()
        Flash-->>API: Next question -> save AI Turn
    end

    Candidate->>Room: Confirm End (EndConfirmationDialog)
    Room->>API: POST /api/sessions/:id/end
    API->>DB: $transaction: UPDATE session ENDED + INSERT job(session.ended)
    Worker->>DB: Claim job -> evaluateTranscript -> UPDATE feedback(ready)
```

## Class Diagram — Flatten, `AppError`, Voice & Briefing Modules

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

    class InterviewerService {
        +buildNextQuestionPrompt(briefing, turns, options) String
        +generateNextQuestion(sessionId, userId, options) Promise~Turn~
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

    VoiceSessionAdapter <|.. GeminiLiveVoiceAdapter
    VoiceSessionAdapter <|.. BrowserWebSpeechVoiceAdapter
    GeminiLiveVoiceAdapter *-- TranscriptAccumulator
    InterviewerService ..> BriefingService : calls briefingFor()
    AppError <|-- NotFoundError
    AppError <|-- SessionEndedError
    AppError <|-- InvalidRoleError
    AppError <|-- VoiceProviderTimeoutError
    AppError <|-- FeedbackRetryConflictError
    AppError <|-- InterviewerTimeoutError
```
