# Object Design & Class Diagrams (DC-3)

> **Document ID:** DC-3 (Issue [#359](https://github.com/prayag-kachhia/AI-Interviewer/issues/359))  
> **Author:** Kishan Savani (`@kishan-savani-ops`)  
> **Review Partner:** Vishwa Prajapati (`@Vishwa7399`)  
> **Scope:** Full codebase object design on `main` (`apps/api`, `apps/web`, `packages/contracts`)  
> **Related Docs:** [`docs/design.md`](design.md) (System & Sequence Design), [`docs/codebase-guide.md`](codebase-guide.md) (Onboarding Guide)

---

## 1. Overview

The **AI Interviewer** monorepo separates object responsibilities cleanly across three workspace packages:

1. **`packages/contracts` (`@interview/contracts`):** Single source of truth for Zod schemas, runtime validators, shared domain constants (`ROLES`, `END_REASONS`, `INSIGHT_TOPICS`, `RESUME_MATCH_CATEGORIES`), and inferred TypeScript types.
2. **`apps/api` (`@interview/api`):** Layered Express 5 + Prisma 7 backend following `routes → services → Prisma models`, backed by a centralized `AppError` hierarchy and a PostgreSQL-backed job queue (`worker.ts`).
3. **`apps/web` (`@interview/web`):** React 19 SPA structured into screen folders (`screens/<name>/`), custom hooks (`useInterview`, `useFeedback`, `useResumeMatch`, `useAuthForm`), global React contexts (`AuthContext`, `ThemeContext`), an HTTP client (`lib/api.ts`), and an adapter-isolated voice transport subsystem (`VoiceSessionAdapter`).

---

## 2. Backend Object Design (`apps/api`)

### 2.1 Routes → Services → Prisma Models

Requests enter through `server.ts`, pass authentication middleware (`authenticate` or `adminOnly`), enter resource-specific Express routers (`src/routes/`), delegate business rules to services (`src/services/`), and persist state through Prisma 7 models (`prisma/schema.prisma`).

```mermaid
classDiagram
    direction LR

    namespace Middlewares {
        class AuthMiddleware {
            +createAuthMiddleware(options)
            +authenticate(req, res, next)
        }
        class AdminAuthMiddleware {
            +adminAuthenticate
            +requireAdmin(req, res, next)
            +adminOnly(req, res, next)
        }
        class RateLimitMiddleware {
            <<module rate-limit.ts>>
            +createUserRateLimiter(options)
            +voiceTokenLimiter
            +nextQuestionLimiter
            +resumeAnalyzeLimiter
            +feedbackRetryLimiter
        }
        class SecurityHeadersMiddleware {
            <<module security-headers.ts>>
            +securityHeaders(req, res, next)
        }
    }

    namespace Routes {
        class AuthRouter {
            +GET /api/auth/me
            +DELETE /api/auth/account
        }
        class ResumeRouter {
            +POST /api/resume/analyze
            +GET /api/resume/latest
            +GET /api/resume/:id
        }
        class ResumeMatchRouter {
            +POST /api/resume/:id/matches
            +GET /api/resume/:id/matches
            +DELETE /api/resume/:id/matches/:matchId
        }
        class SessionsRouter {
            +GET /api/sessions/roles
            +POST /api/sessions
            +GET /api/sessions
            +GET /api/sessions/:id
            +POST /api/sessions/:id/turns
            +POST /api/sessions/:id/end
            +PATCH /api/sessions/:id/keep
            +POST /api/sessions/:id/voice-token
            +POST /api/sessions/:id/next-question
            +DELETE /api/sessions/:id
        }
        class FeedbackRouter {
            +GET /api/sessions/:id/feedback
            +POST /api/sessions/:id/feedback/retry
        }
        class InsightsRouter {
            +GET /api/insights
            +PATCH /api/insights/progress
        }
        class MeRouter {
            +GET /api/me/github
            +GET /api/me/export
        }
        class AdminRouter {
            +GET /api/admin/stats
        }
    }

    namespace Services {
        class SessionService {
            +createSession(userId, input)
            +getOwnedSession(sessionId, userId)
            +assertSessionActive(session, now, env)
            +listSessions(userId)
            +listTurns(sessionId, userId)
            +addTurn(sessionId, userId, speaker, text, latencyMs)
            +endSession(sessionId, userId, endReason)
            +sweepExpiredLiveSessions(now, env)
            +updateSessionKeep(sessionId, userId, keep)
            +deleteSession(sessionId, userId)
            +recentQuestions(userId, roleId, limit)
        }
        class BriefingService {
            +briefingFor(session)
            +buildBriefing(input)
            +calculatePhaseTiming(totalMin)
        }
        class VoiceProviderService {
            +mintVoiceToken(options)
        }
        class InterviewerService {
            +buildNextQuestionPrompt(briefing, turns, options)
            +generateNextQuestion(sessionId, userId, options)
        }
        class FeedbackService {
            +getFeedbackForSession(sessionId, userId)
            +saveFeedback(params)
            +handleSessionEnded(job, options)
            +retryFeedbackEvaluation(sessionId, userId)
            +recordNextQuestionUsage(sessionId, usage)
        }
        class EvaluatorService {
            +buildEvaluationPrompt(input)
            +evaluateTranscript(input, options)
        }
        class ResumeServices {
            +isPdfBuffer(buffer)
            +extractTextFromPdfBuffer(buffer)
            +analyzeResumeWithAI(extractedText)
            +extractResumeHeuristically(text)
            +summarizeProfile(profile)
        }
        class ResumeMatchService {
            +matchResumeWithJobDescription(resumeText, jd)
            +scoreKeywordResumeMatch(input)
        }
        class InsightsService {
            +getEnrichedImprovementPlan(userId)
            +refreshInsightsForUser(userId, options)
            +updateRoadmapProgress(userId, actionId, completed)
        }
        class GitHubService {
            +maybeEnqueueGithubAnalysis(userId, login)
            +analyzeUserContributions(username)
            +enrichAndSummarizeContributions(items)
            +selectTopGitHubHighlights(contributions, max)
            +getCandidateGithubSummary(userId, opts)
            +getVerifiedGitHubLoginForUser(supabaseUserId)
            +handleGithubAnalyze(job)
        }
        class AdminService {
            +getPlatformStats(referenceDate)
            +isAdminEmail(email)
            +isVerifiedAdmin(email, isConfirmed)
        }
    }

    namespace PrismaModels {
        class User {
            +String id
            +String supabaseUserId
            +String name
            +String email
        }
        class Resume {
            +String id
            +String userId
            +String fileName
            +String extractedText
            +String parsedProfile
        }
        class Session {
            +String id
            +String userId
            +String resumeId
            +String role
            +SessionStatus status
            +Boolean keep
            +String endReason
        }
        class Turn {
            +String id
            +String sessionId
            +Int turnIndex
            +TurnSpeaker speaker
            +String text
            +Float timestampSec
            +Int latencyMs
        }
        class Feedback {
            +String id
            +String sessionId
            +String status
            +String summary
            +Json scores
            +String error
            +Json usage
        }
        class Job {
            +String id
            +String type
            +String sessionId
            +Json payload
            +String status
            +Int attempts
        }
        class ImprovementPlan {
            +String id
            +String userId
            +Json topics
            +Json plan
        }
        class ResumeMatch {
            +String id
            +String resumeId
            +String userId
            +Int score
            +String source
            +Json result
        }
        class GithubProfile {
            +String id
            +String userId
            +String login
            +DateTime fetchedAt
            +Json contributions
        }
    }

    AdminAuthMiddleware --> AuthMiddleware : configures 404 mode
    AdminAuthMiddleware --> AdminService : isVerifiedAdmin()
    AuthRouter --> AuthMiddleware : protected by
    AuthRouter --> AdminService : isVerifiedAdmin()
    SessionsRouter --> SessionService : delegates
    SessionsRouter --> BriefingService : builds briefing
    SessionsRouter --> VoiceProviderService : mints token
    SessionsRouter --> InterviewerService : next question
    SessionsRouter --> RateLimitMiddleware : voiceTokenLimiter / nextQuestionLimiter
    FeedbackRouter --> FeedbackService : delegates
    FeedbackRouter --> RateLimitMiddleware : feedbackRetryLimiter
    ResumeRouter --> ResumeServices : extracts & parses
    ResumeRouter --> RateLimitMiddleware : resumeAnalyzeLimiter
    ResumeMatchRouter --> ResumeMatchService : scores match
    InsightsRouter --> InsightsService : reads & updates
    MeRouter --> GitHubService : getCandidateGithubSummary()
    AdminRouter --> AdminAuthMiddleware : protected by
    AdminRouter --> AdminService : queries stats
    AuthRouter --> GitHubService : triggers analysis

    InterviewerService --> SessionService : loads & saves turns
    InterviewerService --> BriefingService : fetches briefing
    InterviewerService --> FeedbackService : recordNextQuestionUsage()
    FeedbackService --> EvaluatorService : evaluates transcript
    FeedbackService --> JobQueueService : enqueues insights.refresh / retry
    BriefingService --> SessionService : recentQuestions()
    BriefingService --> ResumeServices : summarizeProfile()
    BriefingService --> GitHubService : getVerifiedGitHubLoginForUser() / highlights

    SessionService --> Session : reads/writes
    SessionService --> Turn : creates/lists
    SessionService --> Job : enqueues session.ended
    FeedbackService --> Feedback : reads/upserts
    ResumeRouter --> Resume : creates/reads
    ResumeMatchRouter --> ResumeMatch : creates/reads
    MeRouter --> User : exports profile & data
    InsightsService --> ImprovementPlan : upserts
    GitHubService --> GithubProfile : upserts
    AdminService --> User : counts
    AdminService --> Session : aggregates
    AdminService --> Feedback : counts
```

#### API Component Responsibilities

| Layer / Module | File(s) | Responsibility |
|---|---|---|
| **Server Entry** | `src/server.ts` | Mounts `securityHeaders` (`middleware/security-headers.ts`), CORS, JSON body parser, all `/api/*` routers, 404 fallback, global `errorHandler`, and starts the background worker loop. |
| **Auth & Security Middleware** | `src/middleware/auth.ts`, `adminAuth.ts`, `rate-limit.ts`, `security-headers.ts` | Validates Supabase JWTs, links/provisions local `User` rows, gates `/api/admin/*` with HTTP `404` for non-admins, enforces per-user sliding-window rate limits (`429`), and sets defensive security headers. |
| **Route Handlers** | `src/routes/*.ts` | Parses path/query/body inputs, enforces shape checks (`400`), invokes services, and maps results to JSON HTTP responses. |
| **Core Services** | `src/services/*.service.ts` | Owns domain logic, ownership checks (`getOwnedSession`, `getUserResourceOr404`), Prisma transactions, and external calls to Gemini and GitHub. |
| **Shared Guards** | `src/errors.ts` | Defines `AppError`, `NotFoundError`, and `getUserResourceOr404` so cross-user resource lookups consistently return `404`. |

---

### 2.2 `AppError` & Domain Exception Hierarchy

Express 5 automatically forwards rejected promises from `async` route handlers to `errorHandler` in `src/server.ts`. Domain errors extend `AppError` with an HTTP `status` code, removing per-route `try/catch` boilerplate (K-11). Non-HTTP service exceptions extend `Error` directly for internal retry/fallback handling.

```mermaid
classDiagram
    direction TB

    class Error {
        +string name
        +string message
        +string stack
    }

    class AppError {
        +readonly number status
        +constructor(status: number, message: string)
    }

    class NotFoundError {
        +status = 404
        +constructor(message = "Resource not found")
    }
    class InvalidRoleError {
        +status = 400
        +constructor(message: string)
    }
    class TurnTextTooLongError {
        +status = 400
        +constructor(message = "Turn text exceeds maximum...")
    }
    class TypedAiTurnError {
        +status = 400
        +constructor(message = "AI turns cannot be submitted directly in typed mode")
    }
    class InvalidEndReasonError {
        +status = 400
        +constructor(message = "Invalid end reason")
    }
    class InvalidPdfError {
        +status = 400
        +constructor(message = "Could not read this PDF file...")
    }
    class SessionEndedError {
        +status = 409
        +constructor(message = "This session has already ended")
    }
    class SessionExpiredError {
        +status = 409
        +constructor(message = "This session has exceeded the maximum allowed duration")
    }
    class FeedbackRetryConflictError {
        +status = 409
        +constructor(message = "Only failed feedback evaluations can be retried")
    }
    class VoiceProviderTimeoutError {
        +status = 503
        +constructor(message = "Voice service unavailable, try again")
    }
    class InterviewerTimeoutError {
        +status = 503
        +constructor(message = "Question generation timed out, please try again")
    }

    class NoCandidateAnswersError {
        +evaluator.service.ts
    }
    class UnknownRoleError {
        +rubrics.ts
    }
    class InvalidResourceIdError {
        +insights.service.ts
    }
    class GitHubTokenMissingError {
        +github.service.ts
    }
    class GitHubAuthError {
        +github.service.ts
    }
    class GitHubUserNotFoundError {
        +github.service.ts
    }
    class GitHubRateLimitError {
        +readonly Date resetAt
        +github.service.ts
    }
    class GitHubApiError {
        +readonly number status
        +github.service.ts
    }
    class SupabaseAdminApiError {
        +readonly number status
        +github.service.ts
    }

    Error <|-- AppError
    AppError <|-- NotFoundError
    AppError <|-- InvalidRoleError
    AppError <|-- TurnTextTooLongError
    AppError <|-- TypedAiTurnError
    AppError <|-- InvalidEndReasonError
    AppError <|-- InvalidPdfError
    AppError <|-- SessionEndedError
    AppError <|-- SessionExpiredError
    AppError <|-- FeedbackRetryConflictError
    AppError <|-- VoiceProviderTimeoutError
    AppError <|-- InterviewerTimeoutError

    Error <|-- NoCandidateAnswersError
    Error <|-- UnknownRoleError
    Error <|-- InvalidResourceIdError
    Error <|-- GitHubTokenMissingError
    Error <|-- GitHubAuthError
    Error <|-- GitHubUserNotFoundError
    Error <|-- GitHubRateLimitError
    Error <|-- GitHubApiError
    Error <|-- SupabaseAdminApiError
```

#### HTTP Mapping in `errorHandler` (`apps/api/src/server.ts`)

| Exception / Input | HTTP Status | JSON Response Shape | Source Module |
|---|---|---|---|
| `NotFoundError` | `404` | `{ success: false, message }` | `src/errors.ts` |
| `InvalidRoleError`, `TurnTextTooLongError`, `TypedAiTurnError`, `InvalidEndReasonError` | `400` | `{ success: false, message }` | `src/services/session.service.ts` |
| `InvalidPdfError` | `400` | `{ success: false, message }` | `src/services/pdf.service.ts` |
| `multer.MulterError` (`LIMIT_FILE_SIZE` / other) | `413` / `400` | `{ success: false, message }` | `src/server.ts` |
| `UserRateLimiter` exceeded (`rate-limit.ts`) | `429` | `{ success: false, message }` (+ `Retry-After`) | `src/middleware/rate-limit.ts` |
| `SessionEndedError`, `SessionExpiredError` | `409` | `{ success: false, message }` | `src/services/session.service.ts` |
| `FeedbackRetryConflictError` | `409` | `{ success: false, message }` | `src/services/feedback.service.ts` |
| `VoiceProviderTimeoutError` | `503` | `{ success: false, message }` | `src/services/voice-provider.service.ts` |
| `InterviewerTimeoutError` | `503` | `{ success: false, message }` | `src/services/interviewer.service.ts` |
| Malformed JSON body (`SyntaxError` with `status: 400`) | `400` | `{ success: false, message: "Invalid request" }` | `src/server.ts` |
| Unhandled `Error` | `500` | `{ success: false, message: "Internal server error" }` | `src/server.ts` |

---

### 2.3 Job Types & Background Worker Queue

Long-running tasks run asynchronously via PostgreSQL (`jobs` table) and `worker.ts`. `JOB_TYPES` (`src/services/job-types.ts`) defines the five supported job types dispatched by `handleJob(job)`.

```mermaid
classDiagram
    direction LR

    class JOB_TYPES {
        <<enumeration>>
        +SESSION_ENDED = "session.ended"
        +SESSION_SWEEP = "session.sweep"
        +INSIGHTS_REFRESH = "insights.refresh"
        +RETENTION_PURGE = "retention.purge"
        +GITHUB_ANALYZE = "github.analyze"
    }

    class WorkerLoop {
        <<module worker.ts>>
        +handleJob(job: Job) Promise~void~
        +runWorker(workerId: string, signal?: AbortSignal, jobType?: string) Promise~void~
    }

    class JobQueueService {
        <<module job-queue.service.ts>>
        +MAX_ATTEMPTS = 3
        +enqueueJob(params: EnqueueJobParams) Promise~Job~
        +claimNextJob(workerId: string, jobType?: string) Promise~Job~
        +processNextJob(workerId: string, handler, jobType?) Promise~Job~
        +completeJob(jobId: string) Promise~void~
        +requeueJob(jobId: string, error: string, availableAt?: Date) Promise~void~
        +failJob(jobId: string, error: string) Promise~void~
        +isMonthlySpendingCapError(err: unknown) boolean
        +isRateLimitError(err: unknown) boolean
        +isTransientError(err: unknown) boolean
        +calculateTransientRetryAt(attempts: number, now?: Date) Date
        +calculateRateLimitRetryAt(resetAt, attempts, now) Date
        +enqueueDailyRetentionPurge(now?: Date) Promise~void~
        +enqueuePeriodicSessionSweep(now?: Date) Promise~void~
    }

    class SessionEndedHandler {
        +handleSessionEnded(job: Job, options?) Promise~void~
    }
    class SessionSweepHandler {
        +sweepExpiredLiveSessions(now?: Date, env?) Promise~SweepExpiredSessionsResult~
    }
    class InsightsRefreshHandler {
        +handleInsightsRefresh(job: Job, options?) Promise~void~
    }
    class RetentionPurgeHandler {
        +purgeExpiredSessions(now?: Date) Promise~BatchPayload~
        +purgeCompletedJobs(now?: Date) Promise~BatchPayload~
    }
    class GithubAnalyzeHandler {
        +handleGithubAnalyze(job: Job) Promise~void~
    }

    WorkerLoop --> JobQueueService : polls via processNextJob()
    WorkerLoop ..> JOB_TYPES : switches on job.type
    WorkerLoop --> SessionEndedHandler : "session.ended"
    WorkerLoop --> SessionSweepHandler : "session.sweep"
    WorkerLoop --> InsightsRefreshHandler : "insights.refresh"
    WorkerLoop --> RetentionPurgeHandler : "retention.purge"
    WorkerLoop --> GithubAnalyzeHandler : "github.analyze"
    SessionEndedHandler --> JobQueueService : enqueues "insights.refresh"
```

| Job Type | Enqueued By | Handler | Retry & Failure Semantics |
|---|---|---|---|
| `session.ended` | `session.service.ts` (`endSession`, `sweepExpiredLiveSessions`), `feedback.service.ts` (`retryFeedbackEvaluation`) | `handleSessionEnded` | Evaluates transcript via Gemini (`60 s` timeout). If no candidate answers exist (`NoCandidateAnswersError`), saves `Feedback.status = 'failed'` (`no_answers`) and completes without retrying. All transient errors (`429`, `5xx`, timeout) with `attempts < 3` requeue with delayed `availableAt` (`calculateTransientRetryAt`: `30s * 2^(attempt-1)` capped at `300s`, or `resetAt` on rate limit); monthly spending-cap errors (`isMonthlySpendingCapError`) or permanent errors fail immediately. |
| `session.sweep` | `worker.ts` (`enqueuePeriodicSessionSweep`, every 5 minutes) | `sweepExpiredLiveSessions` (`session.service.ts`) | Ends `LIVE` sessions whose `startedAt` is older than `SESSION_MAX_DURATION_MINUTES` + `SESSION_GRACE_PERIOD_MINUTES` (default 15 + 5 minutes): each gets a conditional `LIVE → ENDED` update (sets `endedAt`, no `endReason`) and a `session.ended` job in the same transaction. |
| `insights.refresh` | `feedback.service.ts` (`handleSessionEnded` on success) | `handleInsightsRefresh` | Synthesizes topic scores (DBMS, OOP, OS, CN, DSA, SQL, System Design) and updates `ImprovementPlan`. |
| `retention.purge` | `worker.ts` (`enqueueDailyRetentionPurge`, once per UTC day) | `purgeExpiredSessions`, `purgeCompletedJobs` | Deletes ended sessions older than 30 days where `keep = false` (NFR-11, FR-29), then deletes `completed` job rows older than 30 days. |
| `github.analyze` | `github.service.ts` (`maybeEnqueueGithubAnalysis`) | `handleGithubAnalyze` | Fetches up to `30` verified public GitHub PRs, filters meaningful diffs and summarizes them (`enrichAndSummarizeContributions`), and caches them in `GithubProfile` (with delayed backoff on rate limits). |

---

## 3. Frontend Object Design (`apps/web`)

### 3.1 Screens, Custom Hooks, Contexts & API Client

`App.tsx` wraps all routes in `ThemeProvider` and `AuthProvider`, gating candidate pages behind `ProtectedRoute`. Complex stateful workflows live inside screen-scoped custom hooks (`useInterview`, `useFeedback`, `useResumeMatch`, `useAuthForm`), and all HTTP traffic goes through the Axios client in `lib/api.ts`.

```mermaid
classDiagram
    direction TB

    namespace Contexts {
        class ThemeProvider {
            +Theme theme
            +setTheme(theme: Theme) void
            +toggleTheme() void
        }
        class AuthProvider {
            +AuthUser user
            +boolean loading
            +boolean staySignedIn
            +signIn(email, password, staySignedIn?)
            +signUp(name, email, password)
            +signInWithGoogle(staySignedIn?)
            +signInWithGitHub(staySignedIn?)
            +linkGitHubIdentity(redirectTo?)
            +signOut()
            +deleteAccount()
            +resetPasswordForEmail(email)
            +updatePassword(newPassword)
            +verifyOtp(email, token)
        }
    }

    namespace RoutingAndLayout {
        class App {
            +Routes
        }
        class ProtectedRoute {
            +redirects unauthenticated users to /login
        }
        class Navbar {
            +ThemeSwitcher
            +navigation links & sign out
        }
    }

    namespace Screens {
        class Landing
        class Login
        class ResetPassword
        class VerifyEmail
        class Dashboard
        class Profile
        class NewInterview
        class InterviewRoom
        class ResultsScreen
        class HistoryPage
        class GuidePage
        class ResumeMatch
        class AdminDashboard
    }

    namespace HooksAndClient {
        class useAuthForm {
            +mode, email, password, name
            +submit(e)
            +continueWithGoogle()
            +continueWithGitHub()
            +handleStaySignedInChange(next)
        }
        class useInterview {
            +status, mode, turns, remainingSeconds
            +isAiSpeaking, isCandidateSpeaking, isListening, isReconnecting, isTabPaused
            +isMuted, audioLevel, connectionFailed, loading, notFound, error
            +handleTypedSubmit()
            +switchToTypedMode()
            +retryVoiceConnection()
            +retryEnding()
            +handleEndInterview(reason?)
        }
        class useFeedback {
            +Feedback feedback
            +string error
            +boolean isLongWait
        }
        class useResumeMatch {
            +resume, matches, activeMatch
            +jobDescription, submitting, deletingId
            +handleCheckFit(e?)
            +handleDeleteMatch(matchId)
        }
        class ApiClient {
            <<module lib/api.ts>>
            +uploadResume(file)
            +getLatestResume()
            +createResumeMatch(resumeId, input)
            +getResumeMatches(resumeId)
            +deleteResumeMatch(resumeId, matchId)
            +getMe()
            +deleteUserAccount()
            +exportMyData()
            +getMyGithubContributions()
            +getRoles()
            +createSession(input)
            +getSessions()
            +getSession(sessionId)
            +postTurn(sessionId, speaker, text, latencyMs?)
            +postNextQuestion(sessionId, remainingSeconds?)
            +getVoiceToken(sessionId)
            +endSession(sessionId, endReason?)
            +updateSessionKeep(sessionId, keep)
            +deleteSession(sessionId)
            +getFeedback(sessionId)
            +retryFeedback(sessionId)
            +getInsights()
            +updateRoadmapProgress(actionId, completed)
            +getAdminStats()
        }
    }

    App --> ThemeProvider
    App --> AuthProvider
    App --> Navbar
    App --> ProtectedRoute
    App --> Landing
    App --> Login
    App --> ResetPassword
    App --> VerifyEmail
    ProtectedRoute --> Dashboard
    ProtectedRoute --> Profile
    ProtectedRoute --> NewInterview
    ProtectedRoute --> ResumeMatch
    ProtectedRoute --> InterviewRoom
    ProtectedRoute --> ResultsScreen
    ProtectedRoute --> HistoryPage
    ProtectedRoute --> GuidePage
    ProtectedRoute --> AdminDashboard

    Login --> useAuthForm
    InterviewRoom --> useInterview
    ResultsScreen --> useFeedback
    ResumeMatch --> useResumeMatch

    useAuthForm --> AuthProvider : calls auth actions
    useInterview --> ApiClient : sessions, turns, next-question, end
    useFeedback --> ApiClient : polls getFeedback()
    ResultsScreen --> ApiClient : getSession(), updateSessionKeep(), deleteSession(), retryFeedback()
    useResumeMatch --> ApiClient : getLatestResume(), createResumeMatch(), getResumeMatches(), deleteResumeMatch()
    Dashboard --> ApiClient : uploadResume(), getSessions()
    Profile --> ApiClient : getLatestResume(), exportMyData(), getMyGithubContributions()
    NewInterview --> ApiClient : getRoles(), createSession()
    HistoryPage --> ApiClient : getSessions(), deleteSession()
    GuidePage --> ApiClient : getInsights(), updateRoadmapProgress()
    AdminDashboard --> ApiClient : getAdminStats()
```

#### Screen & Hook Responsibilities

| Component / Hook | Path | Responsibility |
|---|---|---|
| `AuthProvider` / `useAuth` | `src/context/AuthContext.tsx` | Manages Supabase Auth session state, storage persistence (`localStorage` vs `sessionStorage`), OAuth identity linking, OTP verification, and account deletion. |
| `ThemeProvider` / `useTheme` | `src/context/ThemeContext.tsx` | Cycles and persists the 3 CSS themes (`light` = Swiss, `dark` = Haute, `graphite` = Graphite) synchronized with `index.html`. |
| `useInterview` | `src/screens/interview-room/useInterview.ts` | Coordinates session lifecycle, countdown & 2-minute wrap-up cue, serialized turn saving (`saveQueueRef`), Gemini Live → Web Speech fallback, typed mode switching, 9 s silence thinking prompts, and `retryEnding()`. |
| `useFeedback` | `src/screens/results/useFeedback.ts` | Polls `GET /api/sessions/:id/feedback` every 3 s until `ready` or `failed` (with 60 s long-wait notice); `ResultsScreen` loads session metadata & turns via `getSession(sessionId)`. |
| `useResumeMatch` / `ResumeMatch` | `src/screens/resume-match/` | Loads latest resume (`getLatestResume`), evaluates JD fit (`createResumeMatch`), manages saved match history (`getResumeMatches`, `deleteResumeMatch`), and renders category breakdowns. |
| `InterviewRoom` | `src/screens/interview-room/InterviewRoom.tsx` | Renders `InterviewerCard`, `MicrophoneCard` (or `TypedResponseCard`), `VoiceFailureCard`, `InterviewCountdown`, `EndConfirmationDialog`, and `TranscriptPanel`. |
| `ResultsScreen` | `src/screens/results/ResultsScreen.tsx` | Renders rubric radar chart (`Recharts`), category cards, `PerAnswerFeedbackSection`, summary stats, Markdown export, retention `Keep` toggle, `retryFeedback()`, and transcript drawer. |

---

### 3.2 `VoiceSessionAdapter` & Real-Time Audio Collaborators

`useInterview` communicates with voice providers exclusively through the `VoiceSessionAdapter` interface (`src/lib/voiceAdapter.ts`), allowing seamless runtime failover from `GeminiLiveVoiceAdapter` to `BrowserWebSpeechVoiceAdapter`.

```mermaid
classDiagram
    direction TB

    class VoiceSessionAdapter {
        <<interface>>
        +readonly string providerLabel
        +readonly boolean isExternalProvider
        +readonly boolean isSpeechRecognitionSupported
        +connect(sessionId: string, callbacks: VoiceAdapterCallbacks, token?: VoiceSessionToken) Promise~void~
        +setMuted(muted: boolean) void
        +setPaused?(paused: boolean) void
        +sendText(text: string) void
        +disconnect() void
    }

    class VoiceAdapterCallbacks {
        <<interface>>
        +onStateChange(state: InterviewVoiceState) void
        +onTranscript(event: VoiceTranscriptEvent) void
        +onAudioLevel(level: number) void
        +onError(message: string) void
    }

    class VoiceTranscriptEvent {
        <<interface>>
        +TurnSpeaker speaker
        +string text
        +boolean isFinal
        +number latencyMs
    }

    class GeminiLiveVoiceAdapter {
        -WebSocket ws
        -AudioContext audioInCtx
        -AudioContext audioOutCtx
        -AudioWorkletNode workletNode
        -PlaybackQueue playbackQueue
        -TranscriptAccumulator accumulator
        -string resumptionHandle
        -number reconnectAttempts
        +providerLabel = "Google Gemini Live"
        +isExternalProvider = true
        +connect(sessionId, callbacks) Promise~void~
        +sendText(text) void
        +setMuted(muted) void
        +disconnect() void
        -handleMessage(response, micStream, ws) void
        -startMicStreaming(micStream, ws) Promise~void~
        -onDropped(message, delayMs?) void
    }

    class BrowserWebSpeechVoiceAdapter {
        -SpeechRecognition recognition
        -MediaStream mediaStream
        -AudioContext audioContext
        -AnalyserNode analyser
        -string accumulatedTranscript
        -string interimTranscript
        +providerLabel = "Browser Web Speech Audio"
        +isExternalProvider = false
        +connect(sessionId, callbacks, token?) Promise~void~
        +speakAiQuestion(text: string) Promise~void~
        +startListening() Promise~void~
        +finishCandidateTurn() void
        +setMuted(muted: boolean) void
        +sendText(text: string) void
        +disconnect() void
    }

    class TranscriptAccumulator {
        -TurnSpeaker currentSpeaker
        -string currentBuffer
        -number currentLatencyMs
        +setTurnLatency(latencyMs: number) void
        +flushIfSpeaker(speaker: TurnSpeaker) void
        +handleChunk(speaker: TurnSpeaker, chunk?: string) void
        +flushTurn() void
        +reset() void
    }

    class PlaybackQueue {
        -AudioContext ctx
        -number sampleRate
        -number nextPlayTime
        -AudioBufferSourceNode[] activeSources
        +readonly number pendingCount
        +enqueue(audioData: ArrayBuffer | Float32Array | AudioBuffer) void
        +stop() void
    }

    class PcmCaptureProcessor {
        <<AudioWorkletProcessor>>
        +process(inputs, outputs, parameters) boolean
    }

    VoiceSessionAdapter <|.. GeminiLiveVoiceAdapter : implements
    VoiceSessionAdapter <|.. BrowserWebSpeechVoiceAdapter : implements
    VoiceSessionAdapter ..> VoiceAdapterCallbacks : notifies
    VoiceAdapterCallbacks ..> VoiceTranscriptEvent : emits
    GeminiLiveVoiceAdapter *-- TranscriptAccumulator : buffers chunks
    GeminiLiveVoiceAdapter *-- PlaybackQueue : streams 24kHz PCM out
    GeminiLiveVoiceAdapter --> PcmCaptureProcessor : downsamples 16kHz PCM in
```

#### Key Voice Interface & Helper Contracts

| Interface / Class | Key Methods | Role & Behaviour |
|---|---|---|
| `VoiceSessionAdapter` | `connect`, `setMuted`, `sendText`, `disconnect` | Isolates `useInterview` from SDK/WebSocket vs browser speech details. |
| `GeminiLiveVoiceAdapter` | `connect`, `sendText`, `setMuted`, `disconnect` | Mints ephemeral token (`POST /voice-token`), opens `BidiGenerateContentConstrained` WebSocket, captures 16 kHz PCM via `AudioWorkletNode`, plays 24 kHz PCM via `PlaybackQueue`, supports `sessionResumption` (up to 3 reconnects) and barge-in (`interrupted` stops `PlaybackQueue` and flushes partial AI turn). |
| `BrowserWebSpeechVoiceAdapter` | `connect`, `speakAiQuestion`, `startListening`, `finishCandidateTurn`, `disconnect` | Automatic fallback using `window.speechSynthesis` + `SpeechRecognition`, paired with `POST /api/sessions/:id/next-question`. |
| `TranscriptAccumulator` | `handleChunk`, `setTurnLatency`, `flushIfSpeaker`, `flushTurn`, `reset` | Buffers Gemini Live partial `inputTranscription`/`outputTranscription` chunks, tracks candidate-to-AI audio latency, and flushes clean turns on speaker switch, interruption, or turn completion. |
| `PlaybackQueue` | `enqueue`, `stop`, `pendingCount` | Schedules sequential `AudioBufferSourceNode` playback with 50 ms jitter buffer and stops all active sources instantaneously on candidate barge-in. |

---

## 4. Shared Contract Types (`packages/contracts`)

All request/response payloads shared between `@interview/api` and `@interview/web` are defined as Zod schemas in `packages/contracts/src/index.ts`. Exporting both the Zod schema value and `z.infer<typeof Schema>` guarantees compile-time type safety and runtime validation from one definition.

```mermaid
classDiagram
    direction LR

    namespace RolesAndSetup {
        class Role {
            +string id
            +string label
            +string description
            +string[] focuses
        }
        class CreateSessionInput {
            +string roleId
            +string focus
            +string company
            +Level level
            +InterviewMode mode
            +string jobContext
        }
        class CandidateProfile {
            +string name
            +string email
            +string phone
            +string summary
            +string[] education
            +string[] skills
            +string[] projects
            +string[] experience
            +string[] certifications
            +string[] achievements
            +string[] languages
        }
    }

    namespace SessionAndTranscript {
        class Session {
            +string id
            +string userId
            +string resumeId
            +string role
            +string company
            +Level level
            +string focus
            +InterviewMode mode
            +string jobContext
            +SessionStatus status
            +boolean keep
            +string startedAt
            +string endedAt
            +EndReason endReason
            +boolean endedEarly
            +number overallScore
            +FeedbackStatus feedbackStatus
        }
        class Turn {
            +string id
            +string sessionId
            +TurnSpeaker speaker
            +string text
            +number timestampSec
            +number turnIndex
            +number latencyMs
            +string createdAt
        }
        class EndReason {
            <<enumeration>>
            finished_early
            technical_problem
            need_to_stop
            other
        }
        class VoiceToken {
            +string token
        }
    }

    namespace EvaluationAndInsights {
        class Feedback {
            +string sessionId
            +FeedbackStatus status
            +string summary
        }
        class FeedbackScore {
            +string category
            +number score
            +string comment
            +string[] strengths
            +string[] improvements
            +string quote
        }
        class PerAnswerFeedback {
            +string question
            +string summary
            +string[] strengths
            +string[] improvements
        }
        class ImprovementPlan {
            +string id
            +string userId
        }
        class TopicScore {
            +InsightTopic topic
            +number score
            +string summary
        }
        class TopicPlan {
            +InsightTopic topic
            +number score
            +string action
        }
        class PlanAction {
            +string id
            +string action
            +string resourceId
            +boolean completed
        }
        class LearningResource {
            +string id
            +InsightTopic topic
            +string title
            +string url
            +LearningResourceType type
        }
    }

    namespace ResumeMatchAndAdmin {
        class CreateResumeMatchInput {
            +string jobDescription
        }
        class ResumeMatchResult {
            +number score
            +ResumeMatchSource source
            +string[] matchedKeywords
            +string[] missingKeywords
            +string[] strengths
            +string[] gaps
            +string[] suggestions
        }
        class ResumeMatch {
            +string id
            +string resumeId
            +string jobDescription
            +string createdAt
        }
        class ResumeMatchCategoryScore {
            +string category
            +number score
            +string comment
        }
        class AdminStats {
            +number totalUsers
        }
        class AdminDailyInterview {
            +string date
            +number count
        }
        class AdminFeedbackCounts {
            +number ready
            +number failed
        }
        class AdminRoleAverageScore {
            +string role
            +string roleLabel
            +number averageScore
            +number sessionCount
        }
    }

    CreateSessionInput ..> Role : validates focus against ROLES
    Session "1" *-- "0..*" Turn : turns
    Session ..> EndReason : endReason
    Feedback "1" *-- "0..*" FeedbackScore : scores
    Feedback "1" *-- "0..*" PerAnswerFeedback : perAnswer
    ImprovementPlan "1" *-- "0..*" TopicScore : topics
    ImprovementPlan "1" *-- "0..*" TopicPlan : plan
    TopicPlan "1" *-- "0..*" PlanAction : actions
    PlanAction --> "0..1" LearningResource : resource
    ResumeMatch --|> ResumeMatchResult : extends with metadata
    ResumeMatchResult "1" *-- "0..*" ResumeMatchCategoryScore : categories
    AdminStats "1" *-- "1" AdminFeedbackCounts : feedbackCounts
    AdminStats "1" *-- "0..*" AdminDailyInterview : interviewsPast14Days
    AdminStats "1" *-- "0..*" AdminRoleAverageScore : averageScoresByRole
```

Shared helper functions in `packages/contracts`:
- `formatEndReason(reason?: string | null): string` — maps `EndReason` enum IDs through `END_REASONS` for consistent display across History and Results.
- `calculateResumeMatchOverallScore(categories)` — validates the 4 configured categories (`Skills match` 40%, `Experience relevance` 30%, `Keyword coverage` 20%, `Education and credentials` 10%) and computes a bounded `[0, 100]` integer score.

---

## 5. Design Patterns Used & Rationale

| Pattern | Where Used | Why It Was Chosen |
|---|---|---|
| **Adapter Pattern** | `VoiceSessionAdapter` (`voiceAdapter.ts`) implemented by `GeminiLiveVoiceAdapter` & `BrowserWebSpeechVoiceAdapter` | Isolates `InterviewRoom` and `useInterview` from WebSocket binary PCM framing vs browser `SpeechRecognition`/`speechSynthesis` differences, enabling automatic runtime fallback and straightforward mock-socket unit testing ([ADR-0014](adr/0014-voice-transport.md)). |
| **Transactional Outbox / DB Job Queue** | `endSession` (`session.service.ts`) + `claimNextJob`/`processNextJob` (`job-queue.service.ts`) + `worker.ts` | Ending a session updates `Session.status` and inserts the `session.ended` job in **one atomic Prisma `$transaction`**. Workers claim jobs with `SELECT ... FOR UPDATE SKIP LOCKED` and reclaim stale locks after 5 minutes, avoiding Redis infrastructure and surviving Cloud Run scale-to-zero ([ADR-0013](adr/0013-job-queue.md), [ADR-0015](adr/0015-scale-to-zero.md)). |
| **Owner-Scoped Repository Guard** | `getOwnedSession(id, userId)` (`session.service.ts`), `getUserResourceOr404(query)` (`errors.ts`) | Centralizes `(id AND userId)` database queries so every protected service method rejects unauthorized access with `NotFoundError` (`404` instead of `403`, preventing ID enumeration per FR-27). |
| **Centralized Exception Hierarchy** | `AppError` subclasses (`errors.ts`, services) + `errorHandler` (`server.ts`) | Leverages Express 5 async promise forwarding so route handlers contain only happy-path code while business errors carry explicit HTTP status codes (`400`, `404`, `409`, `503`) and unexpected errors never leak stack traces. |
| **Middleware Factory** | `createAuthMiddleware(options)` (`middleware/auth.ts`) reused by `authenticate` and `adminAuthenticate` (`middleware/adminAuth.ts`) | Eliminates duplicate Supabase token validation and user-linking code while allowing admin routes to answer `404` on auth failure (FR-27) and regular routes to answer `401`. |
| **Strategy / Graceful Fallback** | Resume parsing (`gemini.service.ts` → `heuristic.service.ts`), Resume match (`resume-match.service.ts` → `resume-match.keywords.ts`), Voice (`GeminiLiveVoiceAdapter` → `BrowserWebSpeechVoiceAdapter` → `TypedResponseCard`) | Ensures missing keys, Gemini timeouts/outages, strict campus firewalls, or unsupported browsers never leave a candidate blocked. |
| **Unified Briefing Builder (Facade)** | `briefingFor(session)` (`briefing.service.ts`) | Single entry point assembling role persona, 3-phase progression, prompt-injection guardrails, candidate resume summary, job context, and `recentQuestions` (FR-16) for both Gemini Live voice tokens and `/next-question` flash calls. |
| **Single-Source Shared Contracts** | `packages/contracts/src/index.ts` (Zod schemas + `z.infer`) | Prevents client/server schema drift by validating inputs at runtime while sharing static TypeScript types across `@interview/api` and `@interview/web`. |
