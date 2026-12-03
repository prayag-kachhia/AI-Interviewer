# Contribution document

**AI Interviewer** · IT314 Software Engineering, Autumn 2026 · Group 17 · Group leader: Prayag Kachhia

Live site: https://ai-interviewer-it314.web.app · Repository: https://github.com/prayag-kachhia/AI-Interviewer

## How the project marks are split

Half of the project marks are shared equally (5% each). The other half follows each member's counted pull requests, using the team's own rule from `docs/final-sprints.md`: a PR counts when it changes the product's code (API, web app, contracts, database, worker or a team script) or adds automated tests; a PR that only changes documents or configuration does not. Reviews and documents are listed as evidence; they do not change the split.

Numbers from GitHub on 03 Dec 2026, 10:54 IST: 146 counted PRs merged into `main`.

| Member | Area | Counted PRs | Issues closed | PRs reviewed | Share |
|---|---|---|---|---|---|
| Prayag | Group leader: planning, architecture, UI and interview setup, deployment | 40 | 33 | 38 | 18.7% |
| Raj | Sign-in, resume and admin | 11 | 17 | 1 | 8.8% |
| Ved | Improvement guide and user documentation | 7 | 12 | 5 | 7.4% |
| Vishwa | Voice transport (Gemini Live) | 13 | 16 | 5 | 9.4% |
| Prakriti | Typed mode, transcript integrity, interview context, requirements | 12 | 17 | 0 | 9.1% |
| Praneel | Role-wise evaluation and quality | 12 | 14 | 5 | 9.1% |
| Rahi | Interview history and analytics | 12 | 12 | 0 | 9.1% |
| Kishan | The interviewer: briefing, question flow and interview controls | 16 | 23 | 3 | 10.5% |
| Shaurya | Feedback scoring | 9 | 11 | 4 | 8.1% |
| Vismay | Data, privacy and GitHub | 14 | 16 | 2 | 9.8% |

Total: 100.0%. The signed copy, with each member's student ID, was handed to the course instructor.

## Who did what

### Prayag: Group leader: planning, architecture, UI and interview setup, deployment

- Planned the project and every sprint: split the work into issues with an owner and a review partner each (`docs/final-sprints.md`), reviewed and merged the team's pull requests.
- Set up the monorepo (API, web app, shared contracts), the one-file-per-resource API structure, the jobs queue and the evaluator-to-feedback flow.
- Deployment and CI: Cloud Run for the API, Firebase Hosting for the web app, production database migrations, and the end-to-end golden-path test that runs in CI.
- UI: the design system and its three themes (Swiss, Haute, Graphite), the shared UI components, the landing page, the interviewer's voice orb, and the restyle of Navbar, Dashboard, Profile, Login and interview setup.
- Interview setup: company, level, focus and mode fields.
- Documents: UI/UX design notes and screenshots (DC-8), developer docs (DC-9), the codebase guide, the architecture decision records and the presentation slides (DC-6).

### Raj: Sign-in, resume and admin

- Google sign-in, password reset with an email code, password strength rules, staying signed in.
- Prisma 7 upgrade, one shared candidate-profile contract, removal of unused files.
- Resume: AI-fallback status, rejecting non-resume PDFs, and resume match (contracts, keyword scorer, API and screen).
- Owner admin dashboard and platform statistics.
- Sprint 6 assignments: safe account deletion (FX-9), security headers on the web app (FX-13).

### Ved: Improvement guide and user documentation

- Feedback retry endpoint.
- Learning-resource map, topic weaknesses and improvement-plan jobs, a prioritised roadmap that cites resources.
- Improvement guide page and API, roadmap progress, refresh after new interviews.
- Sprint 6 assignments: practising a weak topic (V-9), sprint details with diagrams (DC-2), README and user guide (D-3), web white-box tests (TS-3), mutation testing (TS-5).

### Vishwa: Voice transport (Gemini Live)

- Real-time voice on Gemini Live: audio helpers, the live session hook, and the voice adapter wired into the interview room with a browser-speech fallback.
- Session resumption and reconnection, saving live turns in order, the microphone check and device selector.
- Thinking-silence prompts, response-time measurement and its fix (NFR-01), listening-state and voice-detection tuning.
- Sprint 6 assignments: pausing the interview when the tab is hidden (FX-2), performance and latency testing (TS-9).

### Prakriti: Typed mode, transcript integrity, interview context, requirements

- Typed interview mode and the server-side next-question endpoint.
- Saving transcripts from live events, server-set timestamps, transcript integrity checks.
- Not repeating questions from the last three interviews; pasting a job description at setup.
- Split the interview room into a hook and restyled its cards.
- Documents: Sprint 1 documentation, SRS and traceability matrix (D-2).
- Sprint 6 assignments: typed-mode wrap-up, prompt hardening and turn integrity (FX-5, FX-14, FX-15), use cases and user stories (DC-1), final requirements pass (DC-5), black-box system tests (TS-6).

### Praneel: Role-wise evaluation and quality

- Per-role rubrics and their calibration; technology-independent and difficulty-aware evaluation.
- Per-answer feedback; evaluator fixtures and cross-role validation tests.
- Accessibility fixes and automated accessibility (axe) checks; the quality-review export kit.
- Sprint 6 assignments: grading at the chosen level (FX-4), acceptance tests on the live site (TS-7), GUI tests (TS-8), the quality-review results (PN-6: 97.5% relevant questions, 95% useful feedback).

### Rahi: Interview history and analytics

- Session history API; results history and retry; transcript on the results screen.
- Results dashboard with radar chart, performance graph, category trends, summary stats and Markdown download.
- Dashboard badges, deleting from history, History restyle, fixing flaky download tests.
- Sprint 6 assignments: 404 page and web polish (FX-11), dead-code removal (FX-12), compare with last time (FX-18), test plan and report (D-4), coverage tooling (TS-1), demo video (DC-7).

### Kishan: The interviewer: briefing, question flow and interview controls

- Server-side interviewer briefing locked into the voice token, one shared session briefing, question progression and guardrails.
- Interview countdown, the 2-minute wrap-up, the early-end reason, and the failure screen with retry and typed fallback.
- Microphone capture on AudioWorklet; the API's global error handler.
- Sprint 6 fixes: clear upload errors (413/400), the no-answers result, retrying a failed interview ending, a separate interviewer model setting.
- Documents: design document with diagrams (D-1).
- Sprint 6 assignments: object design (DC-3), activity diagrams and system design (DC-4), API white-box tests and test design (TS-2, TS-4).

### Shaurya: Feedback scoring

- Evaluation CLI and benchmark with real numbers; evaluator consistency benchmark.
- Separate technical and communication scores; fair scoring of short but correct answers.
- Retrying transient Gemini errors in the worker; fixed feedback failures on the live site.
- Gemini usage and per-interview cost tracking.
- Sprint 6 assignments: rate limits on the Gemini-backed endpoints (S-9).

### Vismay: Data, privacy and GitHub

- Resume-aware interview sessions.
- Account deletion, deleting an interview, the daily retention purge, keeping a session, personal data export.
- GitHub sign-in and identity linking; analysis of public GitHub contributions.
- Sprint 6 assignments: ending abandoned interviews on the server (FX-1), delays on transient retries (FX-7), judging GitHub contributions (VM-13), security testing against the live site (TS-10).
