# Architecture & System Design Document (D-1 / DC-4)

> **Document IDs:** D-1 (Issue [#202](https://github.com/prayag-kachhia/AI-Interviewer/issues/202)) · DC-4 (Issue [#360](https://github.com/prayag-kachhia/AI-Interviewer/issues/360))  
> **Author:** Kishan Savani (@kishan-savani-ops)  
> **Reviewers:** Vishwa Prajapati (@Vishwa7399), Prayag Kachhia (@prayag-kachhia)  
> **Status:** Complete System Design (Sprint 6)  
> **Related Docs:** [`docs/object-design.md`](object-design.md) (Class & Object Design), [`docs/codebase-guide.md`](codebase-guide.md) (Developer Guide)

---

## 1. Executive Summary & Design Principles

The **AI Interviewer** platform provides realistic, spoken and typed technical mock interviews with personalized LLM evaluation for software engineering and data candidates. Candidates sign in (email/password, Google OAuth, or GitHub OAuth), upload a PDF resume, optionally score their resume against a target job description (FR-34) or link verified public GitHub PR contributions (FR-10), configure interview parameters (role, seniority level, focus, company, job description, voice/typed mode), hold an interactive mock interview, and receive rubric-based feedback and a personalized improvement roadmap.

```
                          ┌────────────────────────┐
                          │   Candidate Browser    │
                          │ (React 19 + Vite SPA)  │
                          └───────────┬────────────┘
                                      │
              ┌───────────────────────┼───────────────────────┐
              │ Sign-in (JWT)         │ REST API (Bearer)     │ Bidirectional Voice
              ▼                       ▼                       ▼
    ┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
    │  Supabase Auth   │    │  Cloud Run API   │    │   Gemini Live    │
    │ (Email/OAuth/OTP)│    │  (Bun + Express) │    │ (WebSocket Bidi) │
    └──────────────────┘    └─────────┬────────┘    └──────────────────┘
                                      │
              ┌───────────────────────┼───────────────────────┐
              ▼                       ▼                       ▼
    ┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
    │ Supabase Postgres│    │  Gemini 3.8 LLM  │    │ GitHub REST API  │
    │ (Prisma 7 DB)    │    │ (Flash Services) │    │ (Public PRs/FR10)│
    └──────────────────┘    └──────────────────┘    └──────────────────┘
```

The system is engineered around four core architectural principles:

1. **Strict Credential Isolation (NFR-09):** The browser client never touches backend API keys (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_TOKEN`). Real-time speech uses ephemeral, single-use tokens minted server-side with locked system instructions.
2. **Unified Interviewer Brain (`briefingFor`):** Every interaction mode (Gemini Live bidirectional voice, Web Speech fallback, and typed mode) shares identical server-side instructions, 3-phase question progression, guardrails, resume context, and non-repetition guarantees.
3. **Transactional Background Processing (NFR-03, NFR-04):** Slow or external-API tasks (`session.ended`, `session.sweep`, `insights.refresh`, `retention.purge`, `github.analyze`) execute via a PostgreSQL-backed job queue with `SELECT ... FOR UPDATE SKIP LOCKED`, isolating LLM and GitHub calls from HTTP request cycles and surviving Cloud Run scale-to-zero restarts.
4. **Contract-Driven Type Safety:** Shared Zod schemas in `packages/contracts` establish a single source of truth across `@interview/api` and `@interview/web`, preventing client/server serialization drift.

---

## 2. Deployment Architecture

The application runs on Google Cloud (Firebase Hosting + Cloud Run) and Supabase, communicating with Google Gemini and the GitHub REST API:

```mermaid
flowchart TB
    subgraph ClientLayer ["Client Layer (Edge CDN)"]
        Browser["Candidate Browser (Desktop / Mobile)\nReact 19 SPA · Tailwind CSS v4 · AudioWorklet"]
        FirebaseHosting["Firebase Hosting (Google Cloud Edge)\nStatic Bundle (apps/web/dist) · HTTPS · SPA Rewrites"]
        Browser -->|"HTTPS GET Static Assets"| FirebaseHosting
    end

    subgraph AuthLayer ["Authentication & Identity"]
        SupabaseAuth["Supabase Auth (GoTrue)\nEmail/Password · Google & GitHub OAuth · Email OTP"]
        Browser -->|"1. Sign In / OAuth / Refresh JWT"| SupabaseAuth
    end

    subgraph BackendLayer ["Compute & Backend Services (Google Cloud Run)"]
        APIServer["API Server (Bun + Express 5)\napps/api · min 0 / max 2 · no-cpu-throttling\nRoutes · Middlewares · Services"]
        BackgroundWorker["In-Process Job Worker\napps/api/src/worker.ts\n1s Poll · FOR UPDATE SKIP LOCKED"]
        APIServer -.->|"Runs in same container"| BackgroundWorker
    end

    subgraph PersistenceLayer ["Persistence Layer (Managed PostgreSQL)"]
        SupabaseDB[("Supabase PostgreSQL\nPrisma 7 ORM with pg Adapter\nusers, Resume, sessions, turns, feedback,\njobs, improvement_plans, resume_matches, github_profiles")]
    end

    subgraph ExternalLayer ["External APIs (Google Gemini & GitHub)"]
        GeminiLive["Gemini Live (gemini-3.8-live)\nBidiGenerateContentConstrained\nWebSocket Audio (16kHz PCM In / 24kHz PCM Out)"]
        GeminiFlash["Gemini Flash (gemini-3.8-flash)\nStructured JSON & Text\nResume Parse · Match · Next Question · Eval · Insights"]
        GitHubAPI["GitHub REST API (api.github.com)\nSearch Public PRs · Repo Stars · PR Stats (FR-10)"]
    end

    Browser -->|"2. REST API (Bearer JWT)"| APIServer
    Browser <-->|"3. Direct Voice WebSocket (Ephemeral Token)"| GeminiLive
    APIServer -->|"Verify Tokens / Admin Identity"| SupabaseAuth
    APIServer -->|"Prisma Queries & Transactions"| SupabaseDB
    BackgroundWorker -->|"Claim, Requeue, Complete Jobs"| SupabaseDB
    APIServer -->|"Mint Voice Token / Next Question / Resume Parse & Match"| GeminiFlash
    BackgroundWorker -->|"Evaluate Transcript / Refresh Insights"| GeminiFlash
    BackgroundWorker -->|"Fetch Public PR Contributions (GITHUB_TOKEN)"| GitHubAPI
```

### Component Roles & Boundaries

| Component | Technology | Responsibility |
|---|---|---|
| **Web Frontend** | React 19, Vite, Tailwind CSS v4 | Candidate UI across 13 screens; AudioWorklet microphone capture; Gemini Live audio streaming; Web Speech & typed fallbacks; Recharts visualizations. |
| **Edge Hosting** | Firebase Hosting (`firebase.json`) | Global CDN hosting for `apps/web/dist` with SPA rewrites to `/index.html`. |
| **Auth Provider** | Supabase Auth | Email/password, email OTP/reset links, Google OAuth, and GitHub OAuth linking; issues signed JWTs. |
| **API Backend** | Express 5 on Bun (`apps/api`) | Authenticated REST routes, defensive HTTP security headers (`securityHeaders`), per-user sliding-window rate limiting (`rate-limit.ts` on voice-token, next-question, resume-analyze, feedback-retry), Zod validation, `briefingFor`, resume parsing & resume-to-JD matching (`resume-match.service.ts`), ephemeral voice token minting, and admin dashboard. |
| **Database** | PostgreSQL on Supabase | ACID persistence with Prisma 7 (`pg` adapter), cascade deletions, turn uniqueness, and `FOR UPDATE SKIP LOCKED` job locking. |
| **Worker Process** | `worker.ts` (in-process on Cloud Run) | Asynchronous consumer for `session.ended`, `session.sweep`, `insights.refresh`, `retention.purge`, and `github.analyze` jobs ([ADR-0013](adr/0013-job-queue.md), [ADR-0015](adr/0015-scale-to-zero.md)). |
| **Live Speech** | Gemini 3.8 Live | Full-duplex real-time voice streaming with server-locked `systemInstruction` and instant barge-in cancellation. |
| **Batch LLM** | Gemini 3.8 Flash | Resume extraction, resume-match grading (`FR-34`), fallback/typed next question, rubric evaluation (`60 s` timeout), and topic insights. Text features can run on Gemini 4 Hydrogen with a Gemini 3.8 Flash fallback (FX-20, #400), but production pins `gemini-3.8-flash` until the five-run consistency check passes. |
| **GitHub Integration** | `github.service.ts` + GitHub REST API | Verifies GitHub OAuth identity via Supabase Admin API and fetches external merged/public PR contributions for `FR-10`. |

---

## 3. Database Entity-Relationship (ER) Architecture

The complete relational model lives in `apps/api/prisma/schema.prisma`:

```mermaid
erDiagram
    User ||--o{ Resume : "owns (1:N, cascade delete)"
    User ||--o{ Session : "conducts (1:N, cascade delete)"
    User ||--o| ImprovementPlan : "maintains (1:1, cascade delete)"
    User ||--o{ ResumeMatch : "runs (1:N, cascade delete)"
    User ||--o| GithubProfile : "links (1:1, cascade delete)"
    Resume |o--o{ Session : "informs (0..1:N, set null on delete)"
    Resume ||--o{ ResumeMatch : "evaluated against (1:N, cascade delete)"
    Session ||--o{ Turn : "contains (1:N, cascade delete)"
    Session ||--o| Feedback : "evaluates (1:1, cascade delete)"
    Session |o--o{ Job : "triggers (0..1:N, cascade delete)"

    User {
        string id PK "uuid"
        string supabaseUserId UK "mapped from Supabase Auth JWT (nullable)"
        string name "candidate display name"
        string email UK "unique normalized email"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }

    Resume {
        string id PK "uuid"
        string userId FK "references users.id"
        string fileName "original uploaded PDF filename"
        string extractedText "raw text extracted from PDF"
        string parsedProfile "JSON serialized CandidateProfile + source"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }

    ResumeMatch {
        uuid id PK "uuid (db.Uuid)"
        string resumeId FK "references Resume.id"
        string userId FK "references users.id"
        string jobDescription "target JD text (max 4000 chars)"
        int score "weighted overall fit score (0..100)"
        string source "ai | keywords"
        json result "categories, matched/missing keywords, strengths, gaps, suggestions"
        datetime createdAt "default now"
    }

    GithubProfile {
        string id PK "uuid"
        string userId FK,UK "unique 1:1 with users.id"
        string login "verified GitHub OAuth username"
        datetime fetchedAt "timestamp of last successful PR fetch"
        json contributions "GitHubContribution[] array"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }

    Session {
        string id PK "uuid"
        string userId FK "references users.id"
        string resumeId FK "references Resume.id (nullable)"
        string role "software-engineer | data-analyst | backend-developer"
        string company "target company context (nullable)"
        string level "entry | mid | senior (nullable)"
        string focus "role specialization focus (nullable)"
        string mode "voice | typed (default: voice)"
        string jobContext "target job description text (nullable)"
        SessionStatus status "LIVE | ENDED (default: LIVE)"
        boolean keep "retention protection flag (default: false)"
        datetime startedAt "session initiation clock"
        datetime endedAt "session termination clock (nullable)"
        string endReason "finished_early | technical_problem | need_to_stop | other"
        datetime createdAt "default now"
    }

    Turn {
        string id PK "uuid"
        string sessionId FK "references sessions.id"
        int turnIndex "sequential 1-based turn index"
        TurnSpeaker speaker "AI | CANDIDATE"
        string text "spoken or typed transcript content (max 4000)"
        float timestampSec "server-computed elapsed seconds"
        int latencyMs "candidate-to-AI voice latency in ms (nullable)"
        datetime createdAt "default now"
    }

    Job {
        string id PK "uuid"
        string type "session.ended | session.sweep | insights.refresh | retention.purge | github.analyze"
        string sessionId FK "references sessions.id (nullable)"
        json payload "context payload (e.g. userId, login, scheduledDate)"
        string status "pending | processing | completed | failed"
        int attempts "execution attempt counter (max: 3)"
        datetime availableAt "earliest claim timestamp (delayed retries)"
        string lockedBy "worker instance identity"
        datetime lockedAt "timestamp when claim lock acquired"
        string lastError "error message from previous attempt"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }

    Feedback {
        string id PK "uuid"
        string sessionId FK,UK "unique 1:1 with sessions.id"
        string status "pending | ready | failed"
        string summary "high-level executive summary"
        json scores "FeedbackScore[] or { scores, perAnswer }"
        string error "failure diagnostics if status=failed"
        json usage "Gemini token counts (nextQuestion + evaluator)"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }

    ImprovementPlan {
        string id PK "uuid"
        string userId FK,UK "unique 1:1 with users.id"
        json topics "TopicScore[] for 7 core technical areas"
        json plan "TopicPlan[] study roadmap with completion flags"
        datetime createdAt "default now"
        datetime updatedAt "auto-updating timestamp"
    }
```

### Key Data Integrity Constraints

1. **Compound Turn Uniqueness:** `@@unique([sessionId, turnIndex])` enforces strict turn ordering; `addTurn` retries a `P2002` collision, up to 3 attempts in total (`MAX_RETRIES = 3`, so at most 2 retries) ([ADR-0012](adr/0012-transcript-integrity.md)).
2. **Cascading Cleanups:** Deleting a `User` or `Session` cascades across `Resume`, `resume_matches`, `github_profiles`, `turns`, `feedback`, `jobs`, and `improvement_plans`.
3. **Retention Protection (`keep`) & Match Cap:** `Session.keep` exempts saved interviews from `retention.purge` (sessions > 30 days); the same job also deletes `completed` job rows older than 30 days (`purgeCompletedJobs`). `resume_matches` enforces a transactional 20-record retention cap per user (`MAX_MATCH_RETENTION_PER_USER = 20`).
4. **Concurrency Locks:** `github.analyze` locks the `users` row (`SELECT ... FOR UPDATE`) before upserting `GithubProfile` so concurrent `DELETE /api/auth/account` requests cannot leave orphan profiles. `recordNextQuestionUsage` locks the `sessions` row (`FOR UPDATE`) to coordinate token accounting with `endSession`.
5. **Computed Session Fields:** `endedEarly` (true when ended before `EARLY_END_THRESHOLD_MINUTES = 15`), `overallScore`, and `categoryScores` are computed dynamically from stored `Session`, `Turn`, and `Feedback` records rather than duplicated as columns.

---

## 4. End-to-End Interview Sequence Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate as Candidate (Browser)
    participant Room as Web Interview Room
    participant Results as ResultsScreen / useFeedback
    participant API as API Server (Express)
    participant DB as PostgreSQL DB
    participant AuthTokens as Google AuthTokens API
    participant Live as Gemini Live API
    participant Worker as Background Worker
    participant Flash as Gemini Flash (LLM)

    Note over Candidate,Flash: Phase 1: Setup & Initialization
    Candidate->>Room: Select role, level, focus, mode, optional JD + resume
    Room->>API: POST /api/sessions { roleId, level, focus, company, mode, jobContext }
    API->>DB: INSERT INTO sessions (status: LIVE, resumeId, startedAt: NOW)
    DB-->>API: Session record (id: sess_123)
    API-->>Room: 201 Created { id: "sess_123", ... }

    Note over Candidate,Flash: Phase 2: Ephemeral Token Minting & Live Voice Connection
    Room->>API: POST /api/sessions/sess_123/voice-token
    API->>API: briefingFor(session): role, resume, GitHub highlights, JD, pastQuestions, 3 phases, guardrails
    API->>AuthTokens: POST /v1beta/auth_tokens (mint single-use token locking systemInstruction)
    AuthTokens-->>API: Ephemeral Token (2 min start window, locked to gemini-3.8-live)
    API-->>Room: 200 OK { token: "token_abc" }
    Room->>Live: WebSocket connect with token_abc (BidiGenerateContentConstrained)
    Live-->>Room: setupComplete

    Note over Candidate,Flash: Phase 3: Conversational Voice Turn Loop
    Live->>Room: Audio streaming (24kHz PCM) + outputTranscription
    Room->>API: POST /api/sessions/sess_123/turns { speaker: "AI", text: "Welcome..." }
    API->>DB: INSERT INTO turns (turnIndex: 1, speaker: AI, timestampSec: 1.2)
    Candidate->>Room: Speaks answer into mic (AudioWorklet 16kHz PCM)
    Room->>Live: Real-time PCM audio chunks via WebSocket
    Live-->>Room: inputTranscription + AI response audio & outputTranscription
    Room->>API: POST /api/sessions/sess_123/turns { speaker: "CANDIDATE", text: "I would use..." }
    API->>DB: INSERT INTO turns (turnIndex: 2, speaker: CANDIDATE, timestampSec: 15.2)

    Note over Candidate,Flash: Phase 4: Interview Wrap-Up & End
    Room->>Room: Countdown hits 120s left -> sendText("2 minutes remain, start wrapping up")
    Candidate->>Room: Clicks "End Interview" -> EndConfirmationDialog opens
    Candidate->>Room: Selects optional endReason & confirms
    Room->>API: POST /api/sessions/sess_123/end { endReason: "finished_early" }

    rect rgb(240, 248, 255)
        Note over API,DB: Atomic Transaction: End Session + Enqueue Evaluation
        API->>DB: $transaction: UPDATE sessions SET status=ENDED, endedAt=NOW, endReason="finished_early"
        API->>DB: $transaction: INSERT INTO jobs (type: "session.ended", sessionId: sess_123, status: "pending")
    end
    API-->>Room: 200 OK { status: "ENDED", endReason: "finished_early", ... }
    Room->>Results: Navigate to /interview/sess_123/feedback

    Note over Candidate,Flash: Phase 5: Asynchronous Evaluation & Feedback Generation
    Worker->>DB: SELECT ... FROM jobs WHERE status='pending' AND availableAt <= NOW() FOR UPDATE SKIP LOCKED
    DB-->>Worker: Claim job (id: job_456, type: "session.ended", sessionId: sess_123)
    Worker->>DB: SELECT session + turns ORDER BY turnIndex ASC
    DB-->>Worker: Full transcript turns
    Worker->>Flash: evaluateTranscript({roleId, turns, difficulty, jobContext}) [timeout: 60s, gemini-3.8-flash]
    Flash-->>Worker: Structured JSON { summary, scores, perAnswer } + usageMetadata
    Worker->>DB: UPSERT feedback (status='ready', summary, scores, usage)
    Worker->>DB: INSERT INTO jobs (type: "insights.refresh", payload: { userId })
    Worker->>DB: UPDATE jobs SET status='completed'

    Note over Candidate,Flash: Phase 6: Results Polling & Display
    Results->>API: GET /api/sessions/sess_123/feedback (polls every 3s via useFeedback)
    API->>DB: SELECT * FROM feedback WHERE sessionId=sess_123
    DB-->>API: Feedback row (status: "ready")
    API-->>Results: 200 OK { status: "ready", summary, scores, perAnswer }
    Results->>Candidate: Render radar chart, scores, quotes, per-answer feedback, early-end badge
```

---

## 5. State Machine Lifecycles

### 5.1 Session Lifecycle (`SessionStatus`)

```mermaid
stateDiagram-v2
    [*] --> LIVE : POST /api/sessions (status = LIVE, startedAt = NOW)

    state LIVE {
        [*] --> VoiceMode : Default mode="voice"
        [*] --> TypedMode : Session created with mode="typed"
        VoiceMode --> FallbackMode : Token or WebSocket error (BrowserWebSpeechVoiceAdapter)
        VoiceMode --> TypedMode : Switch via "Type instead"
        FallbackMode --> TypedMode : Speech recognition unavailable or fails
    }

    LIVE --> ENDED : POST /api/sessions/{id}/end (Deliberate End or countdown = 0)
    LIVE --> ENDED : session.sweep job (startedAt older than SESSION_MAX_DURATION_MINUTES + SESSION_GRACE_PERIOD_MINUTES, default 15 + 5 min) sets endedAt, no endReason

    state ENDED {
        [*] --> Closed : Atomic Prisma Transaction
        note right of Closed
            - Sets endedAt = NOW
            - Stores validated endReason (nullable)
            - Enqueues session.ended job
            - Turns become immutable (HTTP 409 on POST /turns)
        end note
    }

    ENDED --> [*]
```

A session still `LIVE` past `SESSION_MAX_DURATION_MINUTES` + `SESSION_GRACE_PERIOD_MINUTES` (default 15 + 5 minutes) gets `409 SessionExpiredError` from `POST /api/sessions/{id}/turns`, `/voice-token` and `/next-question` (`assertSessionActive` in `session.service.ts`) until the `session.sweep` job, enqueued every 5 minutes, ends it.

### 5.2 Feedback Lifecycle & Failure Recovery

```mermaid
stateDiagram-v2
    [*] --> Pending : Session ends (GET /feedback returns pending while awaiting worker)

    Pending --> Ready : Worker evaluation succeeds (summary, scores, perAnswer, usage saved)
    Pending --> Failed : No candidate answers (no_answers, not retryable)
    Pending --> Failed : Spending cap exceeded, permanent error, or transient error after 3 attempts
    Pending --> Failed : Worker stopped responding (claimNextJob gives up on a stale session.ended job after 3 attempts)

    Failed --> Pending : POST /api/sessions/{id}/feedback/retry (Resets non-no_answers error and enqueues job)

    state Ready {
        [*] --> Displayed : Candidate views ResultsScreen
        Displayed --> TopicRefreshed : Worker processes insights.refresh job
    }

    Ready --> [*]
```

### 5.3 Asynchronous Job Queue Lifecycle (`Job.status`)

```mermaid
stateDiagram-v2
    [*] --> Pending : Enqueued (session.ended, session.sweep, insights.refresh, retention.purge, github.analyze)

    Pending --> Processing : Claimed via SELECT ... FOR UPDATE SKIP LOCKED (availableAt <= NOW)

    Processing --> Completed : Service handler succeeds (lockedBy & lockedAt cleared), or no_answers saved as failed feedback
    Processing --> Pending : Transient error and attempts < 3 (delayed via calculateTransientRetryAt / resetAt)
    Processing --> Failed : Monthly spending cap exceeded, permanent error, or attempts >= 3 (lastError saved)
    Processing --> Processing : Stale lock claimed directly by a worker (lockedAt < NOW - 5 minutes and attempts < 3), new lockedBy and lockedAt, attempts + 1
    Processing --> Failed : Stale lock reclaimed with attempts >= 3 ("Worker stopped responding")

    Completed --> [*]
    Failed --> [*]
```

---

## 6. Activity Diagrams

### 6.1 Interview Activity Flow (Setup → Voice / Typed → End → Feedback)

```mermaid
flowchart TD
    A(["Start: Open /new-interview"]) --> B["Select role, level, focus, company, optional JD, and mode"]
    B --> C{"Selected mode?"}
    C -->|"voice"| D["Run optional pre-flight MicCheck & save preferred deviceId"]
    C -->|"typed"| E["POST /api/sessions (mode='typed')"]
    D --> F["POST /api/sessions (mode='voice')"]

    F --> G["Open InterviewRoom & connect GeminiLiveVoiceAdapter"]
    G --> H{"Live connection succeeded?"}
    H -->|"Yes"| I["Stream 16kHz AudioWorklet PCM & 24kHz PlaybackQueue"]
    H -->|"No (Token/WS error)"| J["Switch to BrowserWebSpeechVoiceAdapter"]
    J --> K{"Web Speech supported?"}
    K -->|"Yes"| L["Speak/listen via Web Speech + POST /next-question"]
    K -->|"No / Also fails"| M["Show VoiceFailureCard (Retry / Type instead / End)"]
    M -->|"Retry"| G
    M -->|"Type instead"| N["Switch room state to Typed Mode"]
    M -->|"End"| T

    E --> N
    N --> O["POST /next-question for opening AI turn & submit typed answers"]

    I --> I1{"Tab visibility == hidden?"}
    I1 -->|"Yes"| I2["setPaused(true): pause mic, VAD flush & playback; zero audioLevel"]
    I2 -->|"Tab visible again"| I3["setPaused(false): resume playback, mic & thinking timer"]
    I3 --> P
    I1 -->|"No"| P["Save AI & CANDIDATE turns sequentially (POST /turns)"]
    L --> P
    O --> P

    P --> Q{"Remaining time <= 120s?"}
    Q -->|"Yes"| R["Voice: sendText(WRAP_UP_CUE), Typed: postNextQuestion(remainingSeconds)"]
    Q -->|"No"| S{"End requested or timer = 0?"}
    R --> S

    S -->|"Continue"| P
    S -->|"End clicked"| T["Open EndConfirmationDialog (select optional EndReason)"]
    S -->|"Timer reaches 0"| U["Auto-end with backoff retry on transient failure (FX-10)"]

    T --> V["Flush final turns & POST /api/sessions/:id/end"]
    U --> V
    V --> V1{"End request succeeded?"}
    V1 -->|"No"| V2["Show Retry ending button (retryEnding)"]
    V2 -->|"Retry clicked"| V
    V1 -->|"Yes"| W["Navigate to /interview/:id/feedback & poll GET /feedback every 3s"]
    W --> X(["End: Render rubric radar chart, scores, transcript & per-answer feedback"])
```

---

### 6.2 Resume Upload with AI Fallback & Resume Match (FR-08, FR-34)

```mermaid
flowchart TD
    A(["Start: Candidate uploads file on Dashboard"]) --> B["POST /api/resume/analyze (resumeAnalyzeLimiter + Multer memoryStorage, max 5 MB)"]
    B --> B1{"Multer LIMIT_FILE_SIZE (> 5 MB)?"}
    B1 -->|"Yes"| B2["Return 413 Payload Too Large (JSON)"]
    B1 -->|"No"| C{"File provided & isPdfBuffer (%PDF- magic header)?"}
    C -->|"No"| D["Return 400 InvalidPdfError / Bad Request"]
    C -->|"Yes"| E["Extract text via pdf-parse (extractTextFromPdfBuffer)"]
    E --> F{"Valid PDF parse & non-empty text?"}
    F -->|"No (corrupt or scanned image PDF)"| D

    F -->|"Yes"| G{"Valid GEMINI_API_KEY configured?"}
    G -->|"Yes"| H["Call Gemini 3.8 Flash JSON schema parser"]
    H --> I{"Valid JSON & CandidateProfile schema?"}
    I -->|"Yes"| J["Mark source = 'ai'"]
    I -->|"No (timeout/API/schema error)"| K["Fallback: heuristic.service.ts rules & regexes"]
    G -->|"No"| K
    K --> L["Mark source = 'heuristic'"]

    J --> M{"looksLikeResume == true?"}
    L --> M
    M -->|"No (menu, invoice, non-CV)"| N["Return 400: 'Doesn't look like a resume'"]
    M -->|"Yes"| O["Save Resume row (extractedText + parsedProfile) in Postgres"]
    O --> P["Return 200 OK with resumeId, profile & source"]

    P -.->|"Optional: Compare against JD (FR-34)"| Q["POST /api/resume/:id/matches { jobDescription }"]
    Q --> R["Validate JD (1..4000 chars) & verify resume ownership (404 if unowned)"]
    R --> S["Call Gemini 3.8 Flash Resume Match (30s timeout)"]
    S --> T{"Valid JSON & 4 categories?"}
    T -->|"Yes"| U["Compute weighted score via calculateResumeMatchOverallScore() (source='ai')"]
    T -->|"No (error/timeout/missing key)"| V["Fallback: scoreKeywordResumeMatch() (source='keywords')"]
    U --> W["$transaction: INSERT ResumeMatch & enforce 20-match user retention cap"]
    V --> W
    W --> X(["End: Return 201 Created ResumeMatch"])
```

---

### 6.3 Feedback Job with Retries (`session.ended`)

```mermaid
flowchart TD
    A(["Worker Loop: processNextJob()"]) --> B["claimNextJob() transaction:\nFail stale (>5m & attempts>=3) jobs and their feedback ('Worker stopped responding')\nClaim oldest pending (availableAt <= NOW) or stale (>5m & attempts < 3) job with FOR UPDATE SKIP LOCKED"]
    B --> C{"Job claimed?"}
    C -->|"No"| D["Sleep IDLE_POLL_MS (1s) & repeat"]
    C -->|"Yes ('session.ended')"| E["Load Session + ordered Turns (turnIndex ASC)"]

    E --> E1{"Any non-empty CANDIDATE answers?"}
    E1 -->|"No (no_answers)"| E2["Upsert Feedback (status='failed', error='no_answers')\nComplete job cleanly (not retryable -> 409 on /retry)"]

    E1 -->|"Yes"| F["Call evaluateTranscript() [Gemini 3.8 Flash, 60s timeout]"]
    F --> G{"Valid rubric JSON & per-answer alignment?"}
    G -->|"Yes"| H["Merge token usage (nextQuestion + evaluator)"]
    H --> I["Upsert Feedback (status='ready', summary, scores, perAnswer, usage)"]
    I --> J["Enqueue 'insights.refresh' job for userId"]
    J --> K(["completeJob() -> status='completed'"])

    G -->|"Error thrown"| L0{"isMonthlySpendingCapError(err)?"}
    L0 -->|"Yes (billing cap)"| M["Upsert Feedback (status='failed', error=message)\n(Transcript turns remain untouched)"]
    L0 -->|"No"| L{"isTransientError(err) (429/5xx/timeout)\nAND job.attempts < MAX_ATTEMPTS (3)?"}
    L -->|"No (permanent error or 3rd attempt failed)"| M
    M --> N["failJob() -> status='failed', lastError=message"]
    N -.->|"Candidate clicks 'Try again' on Results"| O["POST /feedback/retry (feedbackRetryLimiter):\nReset Feedback='pending' & enqueue new job"]

    L -->|"Yes (retryable)"| P{"isRateLimitError(err)?"}
    P -->|"Yes"| Q["Compute delayed availableAt:\nresetAt header or 30s * 2^(attempt-1) capped at 300s"]
    P -->|"No (5xx / timeout)"| R["Compute delayed availableAt:\ncalculateTransientRetryAt(attempts) = 30s * 2^(attempt-1) max 300s"]
    Q --> S["requeueJob(id, message, availableAt) -> status='pending'"]
    R --> S
    S --> D
```

---

### 6.4 GitHub Analysis Job (`github.analyze`, FR-10)

```mermaid
flowchart TD
    A(["Start: Candidate loads /api/auth/me"]) --> B{"Verified GitHub OAuth identity linked?"}
    B -->|"No"| C(["Skip: Return profile without GitHub job"])
    B -->|"Yes (verifiedLogin)"| D["maybeEnqueueGithubAnalysis(userId, login)"]
    D --> E{"GithubProfile fetched within 24h\nOR pending/processing job exists?"}
    E -->|"Yes"| C
    E -->|"No"| F["Enqueue 'github.analyze' job { userId, login }"]

    F --> G["Worker claims 'github.analyze' via processNextJob()"]
    G --> H["Re-verify linked login via Supabase Admin API (getVerifiedGitHubLoginForUser)"]
    H --> I{"Still linked & login matches job?"}
    I -->|"No (unlinked or changed)"| J(["Complete job cleanly without stale write"])

    I -->|"Yes"| K["analyzeUserContributions(login):\nGitHub Search API (type:pr author:login -user:login is:public)"]
    K --> L{"GitHub / Supabase Admin error?"}
    L -->|"429 Rate Limit / 5xx / network"| M["Throw retryable error -> processNextJob requeues\nwith resetAt / exponential backoff (max 3 attempts)"]
    L -->|"Token missing / auth / 404"| N["failJob() -> status='failed'"]

    L -->|"Success"| O["For each PR (max 30): fetch repo stars (cached) & PR stats/files"]
    O --> O1["enrichAndSummarizeContributions():\nFilter meaningful diffs (non-formatting, >= 20 lines, active repo)\n& summarize via Gemini Flash / deterministic fallback"]
    O1 --> P["Post-analysis re-check of Supabase linked login"]
    P --> Q{"Identity still matches?"}
    Q -->|"No"| J
    Q -->|"Yes"| R["$transaction: SELECT id FROM users WHERE id=userId FOR UPDATE"]
    R --> S{"Local User still exists\n(not deleted concurrently)?"}
    S -->|"No"| J
    S -->|"Yes"| T["Upsert GithubProfile (login, fetchedAt=NOW, enriched contributions)"]
    T --> U(["completeJob() -> status='completed' (top 3 highlights available to briefingFor)"])
```

---

## 7. End-to-End Request Chain Walkthrough with Concrete Payloads

Below is the complete request chain tracing a mock interview plus resume-to-JD match (FR-34) and GitHub contribution linking (FR-10).

### Step 1: Candidate Sign-In & App Profile Sync (with FR-10 GitHub Trigger)
`POST https://<project>.supabase.co/auth/v1/token?grant_type=password` followed by `GET /api/auth/me`

**Request (`GET /api/auth/me`):**
```http
GET /api/auth/me HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "usr_551239aa",
    "supabaseUserId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "name": "John Doe",
    "email": "candidate@example.com",
    "isAdmin": false,
    "githubUsername": "johndoe-dev"
  }
}
```
*(When `githubUsername` is verified, `/api/auth/me` asynchronously calls `maybeEnqueueGithubAnalysis` to queue a `github.analyze` job if stale > 24 h.)*

---

### Step 2: Upload and Parse Resume
`POST /api/resume/analyze`

**Request:**
```http
POST /api/resume/analyze HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: multipart/form-data; boundary=----WebKitFormBoundaryX

------WebKitFormBoundaryX
Content-Disposition: form-data; name="resume"; filename="john_doe_resume.pdf"
Content-Type: application/pdf

<PDF binary bytes>
------WebKitFormBoundaryX--
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Resume analyzed successfully",
  "data": {
    "resumeId": "res_8819ab23-11ef",
    "fileName": "john_doe_resume.pdf",
    "createdAt": "2026-11-17T04:00:00.000Z",
    "source": "ai",
    "profile": {
      "name": "John Doe",
      "email": "candidate@example.com",
      "summary": "Full-stack engineer with 4 years experience building distributed backend systems in Node and Go.",
      "skills": ["TypeScript", "Go", "PostgreSQL", "Docker", "Redis", "Kafka"],
      "experience": [
        "Software Engineer at Acme Cloud (2024–Present): Built scalable ingestion pipelines.",
        "Junior Developer at BetaCorp (2022–2024): Maintained GraphQL gateway services."
      ],
      "education": ["B.Tech Computer Science, DA-IICT, 2022"]
    }
  }
}
```

---

### Step 3: Score Resume Against a Job Description (FR-34)
`POST /api/resume/:id/matches`

**Request:**
```http
POST /api/resume/res_8819ab23-11ef/matches HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "jobDescription": "Looking for a backend engineer skilled in TypeScript, PostgreSQL, Redis, and webhook delivery systems."
}
```

**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "match_4410cd90",
    "resumeId": "res_8819ab23-11ef",
    "jobDescription": "Looking for a backend engineer skilled in TypeScript, PostgreSQL, Redis, and webhook delivery systems.",
    "score": 86,
    "source": "ai",
    "categories": [
      { "category": "Skills match", "score": 90, "comment": "Strong match on TypeScript, PostgreSQL, and Redis." },
      { "category": "Experience relevance", "score": 85, "comment": "Direct backend pipeline experience." },
      { "category": "Keyword coverage", "score": 80, "comment": "Covers core stack; webhook keyword missing." },
      { "category": "Education and credentials", "score": 85, "comment": "B.Tech CS matches requirement." }
    ],
    "matchedKeywords": ["TypeScript", "PostgreSQL", "Redis"],
    "missingKeywords": ["webhooks"],
    "strengths": ["Production experience with PostgreSQL and Redis"],
    "gaps": ["No explicit mention of webhook retry architectures"],
    "suggestions": ["Highlight idempotent API or event-driven retry projects on your CV."],
    "createdAt": "2026-11-17T04:02:00.000Z"
  }
}
```

---

### Step 4: Create a Mock Interview Session
`POST /api/sessions`

**Request:**
```http
POST /api/sessions HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "roleId": "software-engineer",
  "level": "mid",
  "focus": "System design",
  "company": "Stripe",
  "mode": "voice",
  "jobContext": "Looking for a backend engineer to design idempotent billing APIs and webhook processing infrastructure."
}
```

**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "sess_99214ab0-0012",
    "userId": "usr_551239aa",
    "resumeId": "res_8819ab23-11ef",
    "role": "software-engineer",
    "level": "mid",
    "focus": "System design",
    "company": "Stripe",
    "mode": "voice",
    "jobContext": "Looking for a backend engineer to design idempotent billing APIs and webhook processing infrastructure.",
    "status": "LIVE",
    "keep": false,
    "startedAt": "2026-11-17T04:05:00.000Z",
    "endedAt": null,
    "endReason": null,
    "createdAt": "2026-11-17T04:05:00.000Z"
  }
}
```

---

### Step 5: Mint Ephemeral Gemini Live Voice Token
`POST /api/sessions/:id/voice-token`

**Request:**
```http
POST /api/sessions/sess_99214ab0-0012/voice-token HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "token": "auth_tokens/live_v1alpha_09182374ab1984c"
  }
}
```
*(The browser uses this token directly at `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained` without exposing `GEMINI_API_KEY`.)*

---

### Step 6: Record Transcript Turns
`POST /api/sessions/:id/turns`

**Request (Candidate Turn):**
```http
POST /api/sessions/sess_99214ab0-0012/turns HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "speaker": "CANDIDATE",
  "text": "For webhook delivery, I would ensure idempotency by sending an Idempotency-Key header and tracking processed IDs in Redis with a TTL."
}
```

**Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "turn_11928374",
    "sessionId": "sess_99214ab0-0012",
    "speaker": "CANDIDATE",
    "text": "For webhook delivery, I would ensure idempotency by sending an Idempotency-Key header and tracking processed IDs in Redis with a TTL.",
    "turnIndex": 2,
    "timestampSec": 32.4,
    "latencyMs": null,
    "createdAt": "2026-11-17T04:05:32.400Z"
  }
}
```

---

### Step 7: Server-Side Next Question (Typed / Fallback Mode)
`POST /api/sessions/:id/next-question`

**Request:**
```http
POST /api/sessions/sess_99214ab0-0012/next-question HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "remainingSeconds": 650
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "turn_11928375",
    "sessionId": "sess_99214ab0-0012",
    "speaker": "AI",
    "text": "That makes sense. How would your design handle downstream subscriber timeouts when delivering those webhooks under heavy load?",
    "turnIndex": 3,
    "timestampSec": 35.1,
    "latencyMs": null,
    "createdAt": "2026-11-17T04:05:35.100Z"
  }
}
```

---

### Step 8: End Interview Early with Structured Reason
`POST /api/sessions/:id/end`

**Request:**
```http
POST /api/sessions/sess_99214ab0-0012/end HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "endReason": "technical_problem"
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "sess_99214ab0-0012",
    "userId": "usr_551239aa",
    "status": "ENDED",
    "startedAt": "2026-11-17T04:05:00.000Z",
    "endedAt": "2026-11-17T04:10:15.000Z",
    "endReason": "technical_problem",
    "keep": false
  }
}
```

---

### Step 9: Poll Feedback Evaluation
`GET /api/sessions/:id/feedback`

**Request:**
```http
GET /api/sessions/sess_99214ab0-0012/feedback HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
```

**Response (`200 OK` — Status: Ready):**
```json
{
  "success": true,
  "data": {
    "sessionId": "sess_99214ab0-0012",
    "status": "ready",
    "summary": "Strong interview demonstrating practical knowledge of distributed systems, API design trade-offs, and idempotency guarantees. The candidate gave concrete architectural answers tailored to high-scale payment processing.",
    "scores": [
      {
        "category": "Technical Communication",
        "score": 4,
        "comment": "Structured answers clearly using terminology appropriately.",
        "strengths": ["Clear explanations of trade-offs", "Concise summaries"],
        "improvements": ["Elaborate more on failure recovery procedures"],
        "quote": "I would ensure idempotency by sending an Idempotency-Key header"
      },
      {
        "category": "Software Design & Architecture",
        "score": 5,
        "comment": "Strong depth in caching, TTL invalidation, and asynchronous webhook dispatches.",
        "strengths": ["Correctly used Redis TTLs", "Addressed consumer backpressure"],
        "improvements": ["Consider dead-letter queue semantics"],
        "quote": "tracking processed IDs in Redis with a TTL"
      },
      {
        "category": "Problem Solving & Algorithms",
        "score": 4,
        "comment": "Navigated edge-case failure scenarios methodically.",
        "strengths": ["Identified retry storms quickly"],
        "improvements": ["Mention exponential backoff with jitter"],
        "quote": "handle downstream subscriber timeouts"
      }
    ],
    "perAnswer": [
      {
        "question": "How would you design a reliable webhook delivery system for payment events?",
        "summary": "Proposed an asynchronous queue architecture with idempotency keys and Redis caching.",
        "strengths": ["Accurately identified duplicate event risks"],
        "improvements": ["Specify database schema for webhook delivery attempts"]
      }
    ]
  }
}
```

---

### Step 10: Protect Interview Against Deletion (`Keep`)
`PATCH /api/sessions/:id/keep`

**Request:**
```http
PATCH /api/sessions/sess_99214ab0-0012/keep HTTP/1.1
Host: api.ai-interviewer.com
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "keep": true
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "sess_99214ab0-0012",
    "keep": true
  }
}
```

---

## 8. Archival & Revision Notes

This document supersedes the early exploratory architecture sections previously stored in `docs/codebase-guide.md`, and incorporates all Sprint 5 and Sprint 6 architectural additions:

| Area | Documented Here (`docs/design.md`) | Companion Docs |
|---|---|---|
| **System Architecture, ER, Sequences, States & Activity Flows** | Sections 1–6 (updated with `resume_matches`, `github_profiles`, `github.analyze`, rate-limit backoff, 60 s evaluator timeout, and all 4 activity flowcharts) | [`docs/object-design.md`](object-design.md) (Class & Object Design, DC-3) |
| **Engineering Rationale (ADRs)** | Linked inline per subsystem | [`docs/adr/`](adr/) (`0008` through `0016`) |
| **Developer Onboarding & File Map** | Referenced as developer guide | [`docs/codebase-guide.md`](codebase-guide.md) |
