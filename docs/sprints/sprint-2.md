# Sprint 2 — Mid-Evaluation Push

> **Dates:** Tue 13 Oct – Thu 15 Oct 2026 *(feature freeze: Wed 14 Oct 18:00; mid-evaluation demo: Thu 15 Oct)*  
> **GitHub Milestone:** [Sprint 2](https://github.com/prayag-kachhia/AI-Interviewer/milestone/2) — Due `2026-10-14`, Closed `2026-10-28` *(3/3 milestone issues completed, plus 5 supporting PRs)*  
> **Source Plan:** [`docs/archive/sprint-2.md`](../archive/sprint-2.md)

## Goal

Ship a **publicly deployed, demo-ready application** on Google Cloud Run (API + in-process worker) and Firebase Hosting (web SPA) with automated production Prisma migrations on merge to `main`, upgraded Gemini SDK integration, and hardened API/web error handling for the Thursday 15 Oct mid-evaluation.

## Stories and Issues Done

| ID | Issue | Owner | Status | Summary |
|---|---|---|---|---|
| **D1** | [#34](https://github.com/prayag-kachhia/AI-Interviewer/issues/34) | Raj (`@Raj-PaTel-007`) & Prayag (`@prayag-kachhia`) | Completed (PR [#46](https://github.com/prayag-kachhia/AI-Interviewer/pull/46)) | Root `Dockerfile` for Cloud Run (`asia-south1`, `--no-cpu-throttling --min 1`), `firebase.json` for Firebase Hosting, Workload Identity Federation auth |
| **D2** | [#35](https://github.com/prayag-kachhia/AI-Interviewer/issues/35) | Ved (`@Patel-Ved-702`) | Completed (PR [#46](https://github.com/prayag-kachhia/AI-Interviewer/pull/46)) | Automated `prisma migrate deploy` in `.github/workflows/deploy.yml` against Supabase session pooler on every merge to `main` |
| **L1** | [#43](https://github.com/prayag-kachhia/AI-Interviewer/issues/43) | Prayag (`@prayag-kachhia`) | Completed (PR [#33](https://github.com/prayag-kachhia/AI-Interviewer/pull/33), [#45](https://github.com/prayag-kachhia/AI-Interviewer/pull/45), [#56](https://github.com/prayag-kachhia/AI-Interviewer/pull/56)) | Sprint 2 planning, initial `docs/codebase-guide.md`, slice FAQs, and live mid-eval demo rehearsal |

## Who Did What (from Merged PRs)

| Merged PR | Date | Author | Contribution |
|---|---|---|---|
| **#33** | 2026-10-13 | Prayag Kachhia | Added Sprint 2 mid-evaluation plan (`docs/archive/sprint-2.md`) |
| **#45** | 2026-10-13 | Prayag Kachhia | Added `docs/codebase-guide.md` and GCP deployment guide |
| **#47** | 2026-10-13 | Prayag Kachhia | Migrated Gemini calls to `@google/genai` SDK with current models |
| **#48** | 2026-10-13 | Prayag Kachhia | Added JSON 404 handler for unknown API paths and global Express error handler |
| **#49** | 2026-10-13 | Prayag Kachhia | Cleaned up web imports from `react-router-dom` to `react-router` |
| **#56** | 2026-10-14 | Prayag Kachhia | Added slice-by-slice Q&A section to `docs/codebase-guide.md` |
| **#46** | 2026-10-15 | Prayag Kachhia *(with Raj & Ved)* | Landed `Dockerfile`, `firebase.json`, `.github/workflows/deploy.yml` (keyless WIF → migrate → Cloud Run → `/health` → Firebase), and CI Docker Prisma engine verification (`D1`, `D2`) |
| **#57** | 2026-10-15 | Prayag Kachhia | Surfaced browser speech-recognition errors in the interview room and opened the typed-answer fallback automatically |

## What Slipped

The 15 Oct mid-evaluation ran on the deployed URL using the browser-speech fallback. While all deployment tasks (`D1`, `D2`, `L1`) shipped, every feature task below was not started or not merged in Sprint 2 and moved into Sprint 3 (recorded in [`docs/archive/sprint-2.md`](../archive/sprint-2.md#where-sprint-2-ended-up-28-oct)):

- **V1 — Gemini Live browser adapter:** Moved to Sprint 3 (#72, Vishwa).
- **V2 — Server-side briefing locked into voice token:** Moved to Sprint 3 (#87, Kishan).
- **P1 — Resume context in briefing:** Moved to Sprint 3 (#90, Vismay, after resume fix #78).
- **F1 — Feedback quotes and tips:** Split into Sprint 3 contract/retry (#92, Ved) and role rubrics (#93, Praneel).
- **F2 — Retry failed feedback:** Moved to Sprint 3 (#92, Ved).
- **H1 — Session history page:** Moved to Sprint 3 (#94, Rahi).
- **A1 — Delete a session & account deletion cascade:** Moved to Sprint 3 (#77 and #97, Vismay).
- **L2 — README setup & deployment guide:** Remained open (#44), later assigned to Ved as `D-3`.
- **Explicitly deferred past mid-eval:** Dedicated typed mode (`FR-30`), 30-day retention purge (`NFR-11`), per-role rubrics (`OI-3`), ESLint/Prettier, new roles.

## Sequence Diagram — Automated Deployment & Production Request Flow

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant GHA as GitHub Actions (deploy.yml)
    participant GCP as GCP WIF & Secret Manager
    participant DB as Supabase Postgres (Pooler)
    participant CR as Cloud Run (API + Worker)
    participant FB as Firebase Hosting
    actor User as Candidate Browser

    Dev->>GHA: Merge PR to main
    GHA->>GCP: Authenticate via Workload Identity Federation
    GCP-->>GHA: Short-lived GCP credentials + database-url secret
    GHA->>DB: bunx prisma migrate deploy (IPv4 session pooler)
    DB-->>GHA: Schema up to date

    GHA->>CR: gcloud run deploy --source . (--no-cpu-throttling --min 1)
    CR-->>GHA: Service URL live
    GHA->>CR: GET /health
    CR-->>GHA: 200 OK { status: ok }

    GHA->>GHA: Vite build (VITE_API_URL = Cloud Run URL)
    GHA->>FB: firebase deploy --only hosting
    FB-->>GHA: https://ai-interviewer-it314.web.app live

    User->>FB: GET / (SPA static bundle)
    FB-->>User: React app
    User->>CR: REST API calls (Bearer Supabase JWT)
    CR->>DB: Prisma queries
    User->>User: BrowserWebSpeechVoiceAdapter (with typed fallback on error)
```

## Class Diagram — Deployment & Hardening Additions

```mermaid
classDiagram
    class DeployWorkflow {
        <<workflow deploy.yml>>
        +Install
        +Apply database migrations
        +Deploy the API to Cloud Run
        +Check the API is up
        +Build the web app
        +Publish the web app to Firebase Hosting
    }

    class ApiServer {
        <<module server.ts>>
        +cors(origin)
        +app.use('/api/*', routers)
        +404 handler
        +errorHandler(err, req, res, next)
        +runWorker(workerId)
    }

    class GoogleGenAI {
        <<SDK @google/genai>>
        +models.generateContent(params)
    }

    class VoiceAdapterCallbacks {
        <<interface>>
        +onStateChange(state)
        +onTranscript(event)
        +onError(message)
    }

    class InterviewRoom {
        <<hook useInterview>>
        -Boolean showAccessibilityFallback
        +handleFallbackSpokenSubmit(e) Promise~void~
    }

    DeployWorkflow ..> ApiServer : builds Dockerfile & deploys
    ApiServer --> GoogleGenAI : migrated from legacy SDK
    InterviewRoom ..> VoiceAdapterCallbacks : opens fallback on onError
```
