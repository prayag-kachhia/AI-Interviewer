# Sprint 5 — UI Revamp, Evaluation Quality, Insights & Hardening

> **Dates:** Sat 14 Nov – Tue 1 Dec 2026 *(planned as days 8–15 of [`docs/final-sprints.md`](../final-sprints.md), i.e. 14–21 Nov, and extended to 1 Dec; ten Milestone 5 PRs merged early, 9–13 Nov, during Sprint 4's window, and the remaining carry-overs merged on 3 Dec during Sprint 6)*  
> **GitHub Milestone:** [Sprint 5](https://github.com/prayag-kachhia/AI-Interviewer/milestone/5) — Closed on 3 Dec *(49 issues closed)*  
> **Source Plan:** [`docs/final-sprints.md`](../final-sprints.md)

## Goal

Finish migrating every screen to the **three-theme design system** (Swiss, Haute, Graphite) and delete `legacy.css`, upgrade audio capture to `AudioWorklet`, ship **per-answer, difficulty-aware, consistency-tested evaluation** with token cost tracking, launch the **Improvement Guide**, **History analytics** (performance graph, category trends, badges, exports), **30-day retention purge & account deletion**, **Admin dashboard**, **Resume Match**, automated **accessibility checks**, and **Playwright E2E tests in CI**.

## Stories and Issues Done

### Closed in Milestone 5 (46 issues completed by 1 Dec 2026; `V-9`, `D-3` and `D-4` closed on 3 Dec)

| Owner | Issues Completed |
|---|---|
| **Prayag** | `P-9` (#137, Navbar & Dashboard restyle), `P-10` (#138, Profile restyle), `P-11` (#139, VoiceOrb & motion), `P-12` (#140, preflight on + ADR-0011), `P-13` (#199, Landing page), `P-14` (#200, Playwright E2E CI + ADR-0016), `P-18` (#100, Login split & restyle) |
| **Vishwa** | `VI-4` (#143, `MicCheck` & device selector), `VI-5` (#144, browser-speech fallback fixes), `VI-6` (#145, thinking-silence prompts), `VI-7` (#146, `Turn.latencyMs` & `scripts/latency.ts`) |
| **Kishan** | `K-6` (#151, 2-min wrap-up), `K-7` (#152, `AudioWorklet` PCM capture), `K-8` (#153, delete fixed `questionProvider.ts`), `K-10` (#154, early-end reason dialog), `D-1` (#202, `docs/design.md`) |
| **Prakriti** | `PK-5` (#157, interview-room cards restyle), `PK-6` (#158, transcript integrity `@@unique([sessionId, turnIndex])` + ADR-0012), `PK-9` (#160, `Session.jobContext` + ADR-0010), `D-2` (#203, `docs/requirements.md`) |
| **Shaurya** | `S-5` (#163, separate technical & communication scores), `S-6` (#164, don't penalise concise correct answers), `S-7` (#165, 5-run consistency spread ≤ 1 pt), `S-8` (#166, `Feedback.usage` & `scripts/cost.ts`), `S-9` (#167, rate limiting — merged 3 Dec PR [#390](https://github.com/prayag-kachhia/AI-Interviewer/pull/390)) |
| **Praneel** | `PN-3` (#169, difficulty-aware rubric expectations), `PN-4` (#171, cross-role validation fixtures), `PN-5` (#172, `vitest-axe` accessibility audits), `PN-6` (#173, quality review kit & results — PR [#328](https://github.com/prayag-kachhia/AI-Interviewer/pull/328) & [#397](https://github.com/prayag-kachhia/AI-Interviewer/pull/397)), `PN-9` (#174, `perAnswer` feedback) |
| **Rahi** | `RH-4` (#176, Results radar chart), `RH-5` (#177, `PerformanceGraph`), `RH-6` (#178, `CategoryTrendsSection`), `RH-7` (#179, achievement badges), `RH-8` (#180, summary stats & `.md` download), `RH-9` (#189, History delete buttons) |
| **Ved** | `V-4` (#183, prioritized roadmap citing validated resources), `V-5` (#184, `GuidePage` + `GET /api/insights`), `V-6` (#185, `PATCH /api/insights/progress`), `V-7` (#186, adaptive guide refresh) |
| **Vismay** | `VM-6` (#190, `retention.purge` daily job), `VM-7` (#191, `Session.keep`), `VM-10` (#193, `DELETE /api/auth/account` + Supabase auth user delete), `VM-13` (#196, meaningful GitHub contributions — merged 3 Dec PR [#396](https://github.com/prayag-kachhia/AI-Interviewer/pull/396)) |
| **Raj** | `RJ-10` (#201, `GET /api/admin/stats` & `AdminDashboard`), `RJ-11` (#243, reject non-resume PDFs) |

*(Additional Sprint 5 PRs outside Milestone 5 closed list: `P-15`–`P-17` dual/three themes & auth screens, `RH-10` #304 restyling History & removing `legacy.css`, and `RJ-14` #292 / `RJ-15` #293 / `RJ-16` #294 Resume Match contracts, API & screen.)*

### Dropped

- **`RJ-13` (#274) — Placement Cell cohort view (`FR-33`):** Dropped by the team on 18 Nov 2026 (PR [#314](https://github.com/prayag-kachhia/AI-Interviewer/pull/314)).

## Who Did What (from Merged PRs)

| Author | Merged PRs | Key Deliverables |
|---|---|---|
| **Prayag Kachhia** | `#262`–`#264`, `#267`, `#269`, `#271`, `#272`, `#275`, `#276`, `#282`–`#287`, `#289`–`#291`, `#295`, `#298`–`#301`, `#305`, `#306`, `#313`, `#314`, `#318`, `#319` | Restyled Navbar, Dashboard, Profile, Login, ResetPassword, VerifyEmail, Landing page; Swiss/Haute/Graphite themes; ElevenLabs liquid `Orb`; `legacy.css` cut & preflight (`ADR-0011`); 60 s eval timeout & scale-to-zero (`ADR-0015`); Playwright E2E + `fake-gemini.ts` (`ADR-0016`); Node 24 CI |
| **Vishwa Prajapati** | `#239`, `#240`, `#253`, `#315`, `#316` | `MicCheck` + preferred device persistence (`VI-4`), browser fallback fixes (`VI-5`), 9 s thinking-silence cues (`VI-6`), `Turn.latencyMs` + `scripts/latency.ts` (`VI-7`), VAD & `PlaybackQueue` drain timing fix |
| **Kishan Savani** | `#222`, `#238`, `#250`, `#252`, `#278` | `AudioWorkletNode` PCM capture (`K-7`), 2-minute wrap-up (`K-6`), deleted `questionProvider.ts` (`K-8`), `endReason` confirmation dialog (`K-10`), Architecture & Design Document (`docs/design.md`, `D-1`) |
| **Prakriti Pandey** | `#211`, `#217` *(merged early, 9–10 Nov)*, `#232`, `#249`, `#323` | SRS & Traceability Matrix (`docs/requirements.md`, `D-2`), transcript integrity `@@unique([sessionId, turnIndex])` (`PK-6`, `ADR-0012`), job-description setup field (`PK-9`, `ADR-0010`), interview-room primitives (`PK-5`), end-dialog overflow fix |
| **Shaurya Pratap** | `#231`, `#247`, `#309`, `#321`, `#390` *(merged 3 Dec, Sprint 6 carry-over)* | Separate technical vs communication scoring (`S-5`), concise-answer fairness (`S-6`), 5-run consistency benchmark ≤ 1 pt spread (`S-7`), `Feedback.usage` & `scripts/cost.ts` (`S-8`), per-user rate limiters (`S-9`) |
| **Praneel Sharma** | `#229`, `#233`, `#237`, `#302`, `#310`, `#328`, `#397` *(merged 3 Dec, Sprint 6 carry-over)* | Difficulty-aware scoring (`PN-3`), cross-role fixtures (`PN-4`), per-answer feedback (`PN-9`), `vitest-axe` accessibility audits (`PN-5`), `scripts/export-review.ts` & quality review summary (`PN-6`) |
| **Rahi Narodia** | `#230`, `#236`, `#246`, `#279`, `#280`, `#281`, `#311`, `#327` | Results radar chart (`RH-4`), `PerformanceGraph` (`RH-5`), `CategoryTrendsSection` (`RH-6`), achievement badges (`RH-7`), summary stats & `.md` export (`RH-8`), History delete buttons (`RH-9`), History restyle & final `legacy.css` removal (`RH-10`) |
| **Ved Patel** | `#235`, `#244`, `#257`, `#258` | Prioritized roadmap with validated resource IDs (`V-4`), `GuidePage` + `GET /api/insights` (`V-5`), `PATCH /api/insights/progress` (`V-6`), adaptive roadmap refresh retaining progress (`V-7`) |
| **Vismay Solanki** | `#234`, `#245`, `#312`, `#396` *(merged 3 Dec, Sprint 6 carry-over)* | Daily `retention.purge` 30-day job (`VM-6`), `Session.keep` toggle (`VM-7`), transactional `DELETE /api/auth/account` + Supabase Auth deletion (`VM-10`), meaningful GitHub contribution summaries (`VM-13`) |
| **Raj Patel** | `#265`, `#303`, `#317`, `#320`, `#326` *(merged 3 Dec, Sprint 6 carry-over)* | Reject non-resume PDF uploads (`RJ-11`), `GET /api/admin/stats` & `AdminDashboard` (`RJ-10`), `ResumeMatch` contract, `resume_matches` table & keyword scorer (`RJ-14`), Gemini resume-match API (`RJ-15`), `/resume-match` screen (`RJ-16`) |

*PRs are credited to the sprint of their issue's milestone. Besides `#211` and `#217`, `#222`, `#231`, `#232`, `#234`–`#236`, `#239` and `#240` merged on 12–13 Nov, before this sprint's window; the four carry-over PRs above are also listed in [sprint-6.md](sprint-6.md). `#261` (`P-8`) is credited in [sprint-4.md](sprint-4.md).*

## What Slipped

At the end of Sprint 5 (1 Dec), `S-9`, `PN-6`, `VM-13`, `RJ-16`, `V-9` and `D-3` slipped past 1 Dec and merged on 3 Dec during Sprint 6 (`V-9` in PR [#383](https://github.com/prayag-kachhia/AI-Interviewer/pull/383), `D-3` in PR [#409](https://github.com/prayag-kachhia/AI-Interviewer/pull/409), with `docs/contribution.md` landed separately in `e9326b0`). The following items remained **open in Milestone 5** or **deferred** as of 3 Dec 2026:

1. **`D-4` (#204, Rahi):** Final submission document (test plan & test report).
2. **Deferred beyond MVP:** `FR-31` / `NFR-17` (dynamic role editing without code changes) and `NFR-06` (100-concurrent-session load test).

## Sequence Diagram — Evaluation, Insights Refresh, Retention & Account Deletion

```mermaid
sequenceDiagram
    autonumber
    actor Candidate
    participant Web as Web (Results / Guide / Profile)
    participant API as Express API
    participant DB as PostgreSQL
    participant Worker as Background Worker
    participant Gemini as Gemini 3.8 Flash
    participant Supa as Supabase Admin

    Candidate->>Web: End interview (optional endReason)
    Web->>API: POST /api/sessions/:id/end { endReason }
    API->>DB: $transaction: UPDATE session ENDED + INSERT job(session.ended)

    Worker->>DB: Claim session.ended (SKIP LOCKED)
    Worker->>Gemini: evaluateTranscript({roleId, turns, difficulty, jobContext}, options) [60s timeout]
    Gemini-->>Worker: { summary, scores, perAnswer, usageMetadata }
    Worker->>DB: Save Feedback(ready, usage) + enqueue insights.refresh

    Worker->>DB: Claim insights.refresh
    Worker->>Gemini: Score 7 CS topics -> build roadmap with vetted resourceIds
    Worker->>DB: Upsert ImprovementPlan (preserving completed actions)

    Candidate->>Web: Open /interview/:id/feedback
    Web->>API: GET /api/sessions/:id/feedback
    API-->>Web: Scores, radar data, perAnswer, stats, Keep toggle

    Candidate->>Web: Open /guide & tick study action
    Web->>API: PATCH /api/insights/progress { actionId, completed: true }
    API->>DB: Update ImprovementPlan.plan JSON

    Note over Worker,DB: Daily retention sweep
    Worker->>DB: retention.purge -> DELETE sessions WHERE status=ENDED AND keep=false AND endedAt < 30d

    opt Candidate deletes account
        Candidate->>Web: Type DELETE in Profile AlertDialog
        Web->>API: DELETE /api/auth/account
        API->>DB: Delete User (cascades Resumes, Sessions, Turns, Feedback, ImprovementPlan)
        API->>Supa: auth.admin.deleteUser(supabaseUserId)
    end
```

## Class Diagram — Sprint 5 Feature Modules

```mermaid
classDiagram
    class AudioWorkletCapture {
        +PCM_CAPTURE_PROCESSOR
        +downsampleBuffer(buffer, inputSampleRate, outputSampleRate) Float32Array
        +PlaybackQueue
    }

    class MicCheck {
        +enumerateDevices()
        +getPreferredMicId() String
        +setPreferredMicId(id) void
    }

    class ResultsDashboard {
        +ResultsScreen
        +PerAnswerFeedbackSection
        +calculateSummaryStats(turns, session) SummaryStats
        +generateMarkdownReport(params) String
        +downloadMarkdownFile(content, filename) void
    }

    class HistoryAnalytics {
        +HistoryPage
        +PerformanceGraph
        +CategoryTrendsSection
        +HistorySessionCard
    }

    class InsightsService {
        +validateResourceId(resourceId) String
        +refreshInsightsForUser(userId) Promise~ImprovementPlan~
        +updateRoadmapProgress(userId, actionId, completed) Promise~ImprovementPlan~
    }

    class RetentionService {
        +Int RETENTION_DAYS
        +purgeExpiredSessions(now) Promise~BatchPayload~
    }

    class AdminService {
        +getPlatformStats(referenceDate) Promise~AdminStats~
    }

    class ResumeMatchService {
        +matchResumeWithJobDescription(resume, jobDescription, options) Promise~ResumeMatchResult~
        +scoreKeywordResumeMatch(input) ResumeMatchResult
        +calculateResumeMatchOverallScore(categories) Int
    }

    class CostAndBenchScripts {
        +evaluateTranscript(input, options) Promise~Evaluation~
        +evaluateScoreSpread(fixtureResults, options) ScoreSpreadEvaluationResult
        +calculateInterviewCost(usage, pricing, audioConfig) InterviewCostSummary
        +buildReviewCsv(sessions) String
    }

    AudioWorkletCapture <-- GeminiLiveVoiceAdapter : streams 16kHz PCM
    MicCheck ..> AudioWorkletCapture : stores deviceId
    ResultsDashboard ..> Feedback : renders radar & perAnswer
    HistoryAnalytics ..> Session : charts trends
    InsightsService ..> ImprovementPlan : updates roadmap
    RetentionService ..> Session : purges expired keep=false
    ResumeMatchService ..> ResumeMatch : scores fit
    CostAndBenchScripts ..> Feedback : reads Feedback.usage
```
