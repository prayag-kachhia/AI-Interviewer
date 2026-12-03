# Sprint 4 — Role-Wise Rubrics, Auth & OAuth, History, Setup & GitHub Context

> **Dates:** Sat 7 Nov – Fri 13 Nov 2026 *(with late Auth and GitHub PRs merging through 27 Nov 2026; GitHub Milestone 4 closed `2026-12-02`: 39/39 issues closed)*  
> **GitHub Milestone:** [Sprint 4](https://github.com/prayag-kachhia/AI-Interviewer/milestone/4) *(39 issues closed, all Completed)*  
> **Source Plan:** [`docs/final-sprints.md`](../final-sprints.md)

## Goal

Fix live-site evaluation failures (`S-1`, `S-2`, `S-4`) and move from a generic rubric to calibrated **per-role rubrics** (`PN-1`, `PN-2`, `PN-8`), introduce the **Tailwind v4 token foundation, UI primitives, and session setup fields** (`P-4`–`P-8`), ship **session history & transcript viewing** (`RH-1`–`RH-3`), harden **authentication, password reset, stay-signed-in, and resume contracts** (`RJ-1`–`RJ-4`), create the **curated resources & topic-weakness foundation** (`V-2`, `V-3`), and deliver **session deletion, data export, GitHub sign-in, and `GithubProfile` contribution analysis** (`VM-2`, `VM-9`, `VM-11`, `VM-12`).

## Stories and Issues Done

### Feature Streams Completed in Milestone 4

| Area | Issues Completed |
|---|---|
| **Feedback & Per-Role Rubrics** | `S-1` (#161, constrain Gemini schema & pin models in `deploy.yml`), `S-2` (#162, retry transient errors), `S-4` (#95, `bench.ts` numbers), `PN-1` (#93, per-role rubrics), `PN-2` (#168, calibrate rubrics), `PN-8` (#170, tech-independent scoring) |
| **UI Foundation & Interview Setup** | `P-4` (#132, Tailwind v4 tokens), `P-5` (#133, Button/Card/Badge/Alert), `P-6` (#134, Input/Dialog/Avatar/Progress/RadioGroup), `P-7` (#135, `company`/`level`/`focus`/`mode` API), `P-8` (#136, restyled `NewInterview`) |
| **Auth & Resume Contracts** | `RJ-1` (#78, AI vs heuristic fallback indicator), `RJ-2` (#103, shared `CandidateProfile` schema), `RJ-3` (#197, password reset + `checkPasswordStrength`), `RJ-4` (#198, stay signed in storage) |
| **History & Results Transcript** | `RH-1` (#85, transcript on Results), `RH-2` (#175, `GET /api/sessions` with `overallScore`), `RH-3` (#94, `HistoryPage` & Try again wiring) |
| **Insights Foundation** | `V-2` (#181, `insights.refresh` job & `ImprovementPlan`), `V-3` (#182, vetted `resources.ts`) |
| **Data Control & GitHub** | `VM-2` (#97, `DELETE /api/sessions/:id`), `VM-9` (#192, `GET /api/me/export`), `VM-11` (#194, GitHub OAuth sign-in & linking), `VM-12` (#195, `github.analyze` job & `GithubProfile`) |

*(The architectural flatten, `AppError` handler, Gemini Live adapter/fallback, and server briefing issues from Milestone 4 — `P-1`, `P-2`, `K-1`–`K-5`, `K-11`, `VI-1`–`VI-3`, `VI-8`, `PK-3`, `PK-4`, `PK-7` — are documented in [sprint-3.md](sprint-3.md).)*

## Who Did What (from Merged PRs)

| Author | Merged PRs | Key Deliverables |
|---|---|---|
| **Prayag Kachhia** | `def8aa5`, `#227`, `#228`, `#242`, `#261` | Tailwind v4 foundation (`P-4`), shared `components/ui` primitives (`P-5`, `P-6`), setup fields `company`/`level`/`focus`/`mode` (`P-7`), restyled `NewInterview` (`P-8`) |
| **Shaurya Pratap** | `#212`, `#218`, `#220` | Fixed live feedback enum schema & pinned Gemini models in `deploy.yml` (`S-1`), transient worker retries up to `MAX_ATTEMPTS` (`S-2`), `bench.ts` initial numbers (`S-4`) |
| **Praneel Sharma** | `#121`, `#223`, `#225` | Per-role rubrics with backward-compatible optional fields (`PN-1`), calibrated role criteria (`PN-2`), technology-independent scoring principle (`PN-8`) |
| **Rahi Narodia** | `#125`, `#127`, `#219` | Ordered transcript on Results (`RH-1`), `GET /api/sessions` history endpoint (`RH-2`), `HistoryPage` & Try again polling/retry UI (`RH-3`) |
| **Ved Patel** | `#210`, `#224` | Curated learning-resource map (`V-3`), `insights.refresh` topic-weakness scoring & `ImprovementPlan` table (`V-2`, `ADR-0013`) |
| **Vismay Solanki** | `#124`, `#256`, `#322`, `#324` | `DELETE /api/sessions/:id` (`VM-2`), `GET /api/me/export` personal data export (`VM-9`), GitHub OAuth sign-in & identity linking (`VM-11`), `github.analyze` REST PR analysis & `GithubProfile` (`VM-12`) |
| **Raj Patel** | `#254`, `#255`, `#259`, `#288` | Unified `CandidateProfile` Zod schema (`RJ-2`), AI vs heuristic resume status (`RJ-1`), password reset & strength check (`RJ-3`), stay-signed-in session persistence (`RJ-4`) |

## What Slipped

- **Calendar spill into the Sprint 5 window:** While all 39 Milestone 4 issues closed, several PRs merged after 13 Nov: `RJ-1` / `RJ-2` / `RJ-3` (15–16 Nov), `VM-9` (15 Nov), `P-8` / `RJ-4` (17 Nov), `VM-11` (20 Nov), and `VM-12` (27 Nov).
- **Carried to Sprint 5/6:** `VM-13` (judging meaningful GitHub contributions and passing top 3 highlights into `briefingFor`) depended on `VM-12` and slipped into Sprint 6 before merging on 3 Dec (PR [#396](https://github.com/prayag-kachhia/AI-Interviewer/pull/396)).

## Sequence Diagram — Role-Wise Rubrics, Auth/History & `GithubProfile` Flow

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Web as Web (Auth / History / Results)
    participant Supa as Supabase Auth
    participant API as Express API
    participant DB as PostgreSQL (Prisma 7)
    participant Worker as Job Worker
    participant GH as GitHub REST API
    participant Gemini as Gemini 3.8 Flash

    Note over Candidate,Supa: Auth, OAuth & GitHub Linking (RJ-3, RJ-4, VM-11)
    Candidate->>Web: Sign in (Google/GitHub OAuth or password, staySignedIn flag)
    Web->>Supa: signInWithOAuth / signInWithPassword
    Supa-->>Web: JWT Access Token (stored in localStorage or sessionStorage)
    Web->>API: GET /api/auth/me
    API->>API: maybeEnqueueGithubAnalysis(userId, login)
    API->>DB: INSERT job(type: "github.analyze") [if > 24h]

    Worker->>DB: Claim github.analyze (SKIP LOCKED)
    Worker->>GH: Search public merged/open external PRs
    GH-->>Worker: PR stats (repoStars, additions, deletions, filesChanged)
    Worker->>DB: Upsert GithubProfile

    Note over Web,Gemini: Role-Wise Rubric Evaluation & Retry (PN-1, S-1, S-2, V-1)
    Worker->>DB: Claim session.ended
    Worker->>Gemini: evaluateTranscript({roleId, turns}) with getRubric(roleId)
    alt Transient error and attempts < MAX_ATTEMPTS
        Worker->>DB: Requeue job to pending
    else Ready
        Worker->>DB: Save Feedback(ready, scores, strengths, improvements, quote)
    end

    Candidate->>Web: Browse /history or view /interview/:id/feedback
    Web->>API: GET /api/sessions
    API->>DB: listSessions(userId) -> overallScore, categoryScores, endedEarly
    API-->>Web: Session history list
```

## Class Diagram — Sprint 4 Modules (`Rubrics`, `Auth/Contracts`, `History`, `GithubProfile`)

```mermaid
classDiagram
    class RubricsService {
        +SOFTWARE_ENGINEER_RUBRIC
        +DATA_ANALYST_RUBRIC
        +BACKEND_DEVELOPER_RUBRIC
        +getRubric(roleId) Rubric
    }

    class FeedbackService {
        +getFeedbackForSession(sessionId, userId) Promise~Feedback~
        +retryFeedbackEvaluation(sessionId, userId) Promise~Feedback~
        +saveFeedback(params) Promise~Feedback~
        +handleSessionEnded(job, options) Promise~void~
    }

    class ContractsSchemas {
        <<package @interview/contracts>>
        +CandidateProfile
        +CreateSessionInput
        +FeedbackScore
        +ROLES
    }

    class AuthStorageAndStrength {
        +checkPasswordStrength(password, email)
        +getStaySignedIn() boolean
        +setStaySignedIn(persist) void
    }

    class HistoryPage {
        +getSessions()
        +deleteSession(sessionId)
    }

    class GitHubService {
        +analyzeUserContributions(username, options) Promise~GitHubContribution[]~
        +handleGithubAnalyze(job) Promise~void~
        +maybeEnqueueGithubAnalysis(userId, login) Promise~void~
    }

    class GithubProfile {
        +String id
        +String userId
        +String login
        +DateTime fetchedAt
        +Json contributions
    }

    class ResourcesCatalog {
        +getResourcesByTopic(topic) LearningResource[]
        +isValidResourceId(id) boolean
    }

    class ImprovementPlan {
        +String id
        +String userId
        +Json topics
    }

    FeedbackService ..> RubricsService : calls getRubric(roleId)
    FeedbackService ..> ContractsSchemas : validates FeedbackScore
    GitHubService ..> GithubProfile : upserts contributions
    User "1" --> "0..1" GithubProfile : links
    User "1" --> "0..1" ImprovementPlan : owns
    ImprovementPlan ..> ResourcesCatalog : cites vetted IDs
```
