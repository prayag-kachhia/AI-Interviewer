# Contribution document

**AI Interviewer** · IT314 Software Engineering, Autumn 2026 · Group 17 · Group leader: Prayag Kachhia

Live site: https://ai-interviewer-it314.web.app · Repository: https://github.com/prayag-kachhia/AI-Interviewer

All ten members contributed to the project throughout the semester, and the team agrees that everyone put in an equal effort. **We request that the project marks be shared equally among all members.** The signed copy, with each member's student ID, was handed to the course instructor.

| # | Member | Area of work |
|---|---|---|
| 1 | Prayag | Group leader: planning, architecture, UI and interview setup, deployment |
| 2 | Raj | Sign-in, resume and admin |
| 3 | Ved | Improvement guide and user documentation |
| 4 | Vishwa | Voice transport (Gemini Live) |
| 5 | Prakriti | Typed mode, transcript integrity, interview context, requirements |
| 6 | Praneel | Role-wise evaluation and quality |
| 7 | Rahi | Interview history and analytics |
| 8 | Kishan | The interviewer: briefing, question flow and interview controls |
| 9 | Shaurya | Feedback scoring |
| 10 | Vismay | Data, privacy and GitHub |

## Prayag: Group leader: planning, architecture, UI and interview setup, deployment

**Summary of work**

- Planned the project and every sprint: split the work into issues with an owner and a review partner each (`docs/final-sprints.md`), reviewed and merged the team's pull requests.
- Set up the monorepo (API, web app, shared contracts), the one-file-per-resource API structure, the jobs queue and the evaluator-to-feedback flow.
- Deployment and CI: Cloud Run for the API, Firebase Hosting for the web app, production database migrations, and the end-to-end golden-path test that runs in CI.
- UI: the design system and its three themes (Swiss, Haute, Graphite), the shared UI components, the landing page, the interviewer's voice orb, and the restyle of Navbar, Dashboard, Profile, Login and interview setup.
- Interview setup: company, level, focus and mode fields.
- Documents: UI/UX design notes and screenshots (DC-8), developer docs (DC-9), the codebase guide, the architecture decision records and the presentation slides (DC-6).
- Submission day (3 Dec): after `main` moved under the open testing PRs, added fix commits on top of the authors' work in #384, #385, #387 and #325 so they could merge; a fact-check pass over every submission document (#413); stabilised the flaky resume-match tests (#414); and the final coverage push (API at 100% of statements, functions and lines).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #1 | docs: Sprint 1 plan, contributing guide and task/PR templates | config / tooling |
| #23 | chore: adopt the Express + Prisma slice as apps/api and apps/web | code + tests |
| #24 | feat(sessions): add voice token endpoint (LS3) | code + tests |
| #25 | feat(feedback): jobs queue and feedback table on Prisma (FB2) | code + tests |
| #26 | feat(feedback): results screen with polling and three states (FB1) | code + tests |
| #27 | ci: typecheck, migrate and test every PR (L3) | config / tooling |
| #28 | feat(contracts): session, turn, feedback, voice token and one role list (L1) | code |
| #29 | feat(feedback): evaluator, feedback job and endpoint (FB3, FB4) | code + tests |
| #30 | docs: record where Sprint 1 landed and the Express/Prisma/Bun decisions | documentation |
| #31 | docs: spell Praneel's name correctly | documentation |
| #33 | docs: add the Sprint 2 plan for the mid-evaluation (Thu 15 Oct) | documentation |
| #45 | docs: codebase guide, and Google Cloud deployment for Sprint 2 | documentation |
| #46 | feat(deploy): Cloud Run image, Firebase Hosting and production migrations (D1, D2) | code |
| #47 | fix(api): move Gemini calls to @google/genai with current models | code |
| #48 | fix(api): JSON 404 for unknown API paths and a global error handler | code + tests |
| #49 | refactor(web): import from react-router instead of react-router-dom | code |
| #56 | docs: add questions and answers by slice to the codebase guide | documentation |
| #57 | fix(web): show speech-recognition errors and open the typed-answer fallback | code |
| #58 | chore: record teammates' original Sprint 1 commits in main's history | config / tooling |
| #64 | test(sessions): add Vishwa's LS1 Gemini Live voice spike (GO decision) | config / tooling |
| #65 | docs: add a required "Start here" field to the task issue template | config / tooling |
| #70 | docs: Sprint 3–4 plan and AGENTS.md | documentation |
| #71 | docs: remove dates from the Sprint 3–4 plan | documentation |
| #102 | docs: record where Sprint 2 ended up | documentation |
| #117 | docs: drop screenshot and screen recording proof requirements | documentation |
| #118 | refactor(api): one file per resource, no controllers layer (#74) | code + tests |
| #128 | refactor(web): one folder per screen, no barrels (#75) | code + tests |
| #227 | feat(web): Chronometer tokens and UI primitives (P-5) | code + tests |
| #228 | feat(sessions): interview setup fields company, level, focus, mode (P-7) | code + tests |
| #242 | feat(web): UI primitives part 2: Input, Dialog, AlertDialog, Avatar, Progress, RadioGroup (P-6) | code + tests |
| #261 | feat(web): restyle NewInterview with the setup fields (P-8, #136) | code + tests |
| #262 | feat(web): add landing page for signed-out visitors (P-13, #199) | code + tests |
| #263 | feat(web): restyle Profile with design primitives (P-10, #138) | code + tests |
| #264 | feat(web): restyle Navbar and Dashboard with design primitives (P-9, #137) | code + tests |
| #267 | feat(web): two themes, Swiss light and gold dark | code + tests |
| #269 | feat(landing): landing page on the two themes | code + tests |
| #271 | fix(web): keep interview room and guide clear of the navbar | code |
| #272 | feat(interview-room): voice orb and motion (P-11) | code + tests |
| #275 | docs: plan and requirements follow the reassigned issues, define FR-33 | documentation |
| #276 | ci: current action majors, Node 24, Bun version from a file | config / tooling |
| #277 | docs: guide and AGENTS.md describe the Gemini Live room (#101) | documentation |
| #282 | feat(web): Haute dark theme, bronze palette and serif type | code + tests |
| #283 | feat(web): Graphite theme, 3-way theme switch and a new logo | code + tests |
| #284 | fix(web): no link underlines, new logo on landing, navbar menu on narrow windows | code + tests |
| #285 | feat(web): restyle Reset password and Verify email on the primitives (P-17) | code + tests |
| #286 | feat(web): split and restyle the Login screen on the primitives (P-18) | code + tests |
| #287 | fix(web): room no longer scrolls itself; results summary and radar layout | code + tests |
| #289 | Revert "feat(web): add delete buttons to interview history (RH-9)" (#281) | code + tests |
| #290 | Revert "feat(sessions): record early end reason with confirmation dialog (K-10)" (#238) | code + tests |
| #291 | Re-apply #238 and #281 (undo reverts #289 and #290) | code + tests |
| #295 | docs(plan): add the resume-match issues (RJ-14 to RJ-16) to Raj's catalogue | documentation |
| #298 | fix(web): per-answer questions readable in the dark themes (#297, part 1) | code + tests |
| #299 | feat(web): rebuild the landing page on the Stitch designs, with real content | code + tests |
| #300 | feat(web): landing page at / for everyone, like Notion | code + tests |
| #301 | feat(web): ElevenLabs liquid orb for the interviewer, in each theme's colours | code + tests |
| #305 | docs(plan): add RH-10, the History restyle, and let P-12 go ahead without it | documentation |
| #306 | refactor(web): turn on Tailwind's reset and cut legacy.css down to History (P-12) | code + tests |
| #313 | fix(api): give feedback 60 s and stop the API running all day | code + tests |
| #314 | docs: drop the Placement Cell view (FR-33, RJ-13) | documentation |
| #318 | test(e2e): golden-path test in a real browser, run in CI (P-14) | code + tests |
| #319 | docs: refresh the codebase guide, README and AGENTS.md; add guides, operations and ADR-0015 | config / tooling |
| #413 | docs: correct requirements, design and guides against the code | documentation |
| #414 | test(web): stabilise resume-match tests on loaded CI runners | code + tests |

**Issues completed:** #2 L1 — Contracts for session, turn and feedback (due Fri 25 Sep); #4 L3 — CI: typecheck and test on every PR (due Fri 25 Sep); #5 L4 — Assign every Sprint 1 issue and set up the board (due Fri 25 Sep); #8 L7 — Approve the generic rubric (due Sat 26 Sep); #43 L1 — Contracts, reviews, integration and the mid-evaluation demo; #52 TypeScript and package hygiene: extend tsconfig.base.json, set types, drop dotenv *(still open)*; #53 CI: current action majors, Node 24, Bun version from a file; #66 C1 — Move every screen from pages/ into its feature folder; #68 C3 — One address for the role picker; delete the unused RolePicker screen; #74 P-1 · Merge the API flatten (#118); #75 P-2 · Merge the web flatten (#128) and sweep dead code; #100 P-18 · Split and restyle the Login screen (was RJ-5); #101 P2 — Docs follow the code: AGENTS.md, README, codebase guide; archive old plans; #132 P-4 · Tailwind v4 foundation (no preflight yet); #133 P-5 · UI primitives part 1: Button, Card, Badge, Alert; #134 P-6 · UI primitives part 2: Input, Dialog, Avatar, Progress, RadioGroup; #135 P-7 · Interview setup API: company, level, focus, mode; #136 P-8 · NewInterview restyled with the setup fields; #137 P-9 · Navbar and Dashboard restyled; #138 P-10 · Profile restyled; #139 P-11 · Voice orb and motion; #140 P-12 · Delete the old CSS, turn on preflight, design-system ADR; #199 P-13 · Landing page; #200 P-14 · End-to-end golden-path test in CI; #266 P-15 · Two themes: Swiss light, gold dark; #268 P-16 · Landing page on the two themes; #270 Interview room and Guide page are hidden behind the navbar; #273 P-17 · Restyle Reset password and Verify email (was RJ-12); #362 DC-6 · Presentation slides (S1–S10); #364 DC-8 · UI/UX design artifacts in the repo; #365 DC-9 · Developer docs match the code; #366 P-19 · Final repo and production touch-ups.

**Code reviews:** #55, #105, #106, #110, #112, #116, #229, #233, #238, #241, #253, #254, #257, #258, #259, #317, #324, #326, #375, #376, #377, #378, #380, #382, #383, #386, #388, #389, #390, #391, #392, #393, #394, #395, #396, #397, #399, #401, #402, #403, #404, #405, #406, #407, #408, #409.

## Raj: Sign-in, resume and admin

**Summary of work**

- Google sign-in, password reset with an email code, password strength rules, staying signed in.
- Prisma 7 upgrade, one shared candidate-profile contract, removal of unused files.
- Resume: AI-fallback status, rejecting non-resume PDFs, and resume match (contracts, keyword scorer, API and screen).
- Owner admin dashboard and platform statistics.
- Sprint 6: safe account deletion (FX-9), security headers on the web app (FX-13).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #114 | Fix #73: Remove unused files and imports | config / tooling |
| #115 | 51 upgrade prisma 522 7 pin 7 not latest | code + tests |
| #119 | feat(auth): add Google sign-in | code + tests |
| #254 | feat(contracts): unify CandidateProfile definition (#103) | code + tests |
| #255 | feat(resume): show AI analysis fallback status (#78) | code + tests |
| #259 | feat(auth): add password reset, strength validation and email OTP (#197) | code + tests |
| #265 | feat(resume): reject non-resume PDF uploads (#243) | code + tests |
| #288 | feat(auth): add stay signed in session persistence (#198) | code + tests |
| #303 | feat(admin): add owner dashboard and platform statistics (#201) | code + tests |
| #317 | feat(resume): add resume match contracts, migration and keyword score… | code + tests |
| #320 | Raj/rj 15 resume match api | code + tests |
| #326 | feat(web): implement resume match screen (RJ-16) | code + tests |
| #388 | fix(api): safe account deletion and shared Supabase client (FX-9) | code + tests |
| #393 | fix(web): add security headers to Firebase Hosting (FX-13) | config / tooling |

**Issues completed:** #17 ID1 — Database setup (due Sat 26 Sep); #34 D1 — Deploy the API and web app on Google Cloud; #51 Upgrade Prisma 5.22 → 7 (pin ^7, not latest); #73 P0 — Delete the files nothing imports (replaces #67, #68); #78 RJ-1 · Show when resume AI analysis fell back; #96 P2 — Sign in with Google; #103 RJ-2 · One CandidateProfile definition in contracts; #197 RJ-3 · Working password reset, with a password-strength check; #198 RJ-4 · Stay signed in (FR-05); #201 RJ-10 · Owner dashboard (FR-32); #243 RJ-11 · Reject uploads that aren't a resume; #260 Email format validation and 6-digit email OTP at sign-up; #292 RJ-14 · Resume match: contract, table and keyword scorer (FR-34); #293 RJ-15 · Resume match: Gemini grading and API (FR-34); #294 RJ-16 · Resume match: the screen (FR-34); #337 FX-9 · Safe account deletion and one Supabase admin client; #341 FX-13 · Security headers on the web app.

**Code reviews:** #306.

## Ved: Improvement guide and user documentation

**Summary of work**

- Feedback retry endpoint.
- Learning-resource map, topic weaknesses and improvement-plan jobs, a prioritised roadmap that cites resources.
- Improvement guide page and API, roadmap progress, refresh after new interviews.
- Sprint 6: practising a weak topic (V-9), sprint details with diagrams (DC-2), README and user guide (D-3), web white-box tests (TS-3), mutation testing (TS-5).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #129 | Feedback/retry endpoint | code + tests |
| #210 | feat(feedback): add curated learning-resource map and topic aliases (… | code + tests |
| #224 | feat(insights): add topic weaknesses and improvement plan queue handl… | code + tests |
| #235 | feat(insights): generate prioritized improvement roadmap citing valid… | code + tests |
| #244 | feat(insights): improvement guide page and GET /api/insights (V-5, #184) | code + tests |
| #257 | feat(insights): track roadmap progress and add checkboxes in guide (V-6, #185) | code + tests |
| #258 | feat(insights): refresh improvement guide after new interviews (V-7, … | code + tests |
| #383 | feat(insights): practise a weak topic from the improvement guide (V-9… | code + tests |
| #391 | docs(sprints): add per-sprint records with sequence and class diagram… | documentation |
| #407 | docs(sprints): split sprints 3-4 and align diagrams with main (DC-2) | documentation |
| #409 | docs: update README, user guide, deploy docs and AI-use note (#44) | documentation |
| #410 | test(TS-3): raise web coverage on hooks, lib, and contexts (#349) | code + tests |
| #412 | test(api): add Stryker mutation testing and report (#351) | code + tests |

**Issues completed:** #14 FB2 — Jobs table and worker (due Sun 27 Sep, EOD); #35 D2 — Run migrations automatically on merge to main; #44 D-3 · README, user guide, contribution table and AI-use note; #59 B1 — Interviewer's own voice is saved as the candidate's answer; #92 P2 — Feedback contract: strengths, improvements and a quote per score; retry endpoint; #181 V-2 · Topic weaknesses from your interviews; #182 V-3 · Curated learning-resource map; #183 V-4 · Improvement roadmap; #184 V-5 · Improvement guide page; #185 V-6 · Track progress on the roadmap; #186 V-7 · Refresh the guide after new interviews; #187 V-9 · Practise a weak topic; #349 TS-3 · Raise web coverage on hooks and lib (white box); #351 TS-5 · Mutation testing; #358 DC-2 · Sprint details, with a sequence and class diagram per sprint.

**Code reviews:** #230, #246, #279, #373, #381, #399.

## Vishwa: Voice transport (Gemini Live)

**Summary of work**

- Real-time voice on Gemini Live: audio helpers, the live session hook, and the voice adapter wired into the interview room with a browser-speech fallback.
- Session resumption and reconnection, saving live turns in order, the microphone check and device selector.
- Thinking-silence prompts, response-time measurement and its fix (NFR-01), listening-state and voice-detection tuning.
- Sprint 6: pausing the interview when the tab is hidden (FX-2), performance and latency testing (TS-9).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #107 | feat(voice): audio helpers from the spike as tested pure functions (#81) | code + tests |
| #110 | feat(voice): useGeminiLive hook for real voice interview on Gemini Live (#72) | code + tests |
| #120 | feat(voice): session resumption on GoAway and reload (#91) | code + tests |
| #208 | feat(voice): GeminiLiveVoiceAdapter for live session (VI-1, #130) | code + tests |
| #216 | feat(voice): reconnection handling and room banner (VI-3, #142) | code + tests |
| #226 | feat(voice): wire GeminiLiveVoiceAdapter into interview room with fallback (VI-8, #141) | code + tests |
| #239 | fix(voice): ignore late speech results and polish browser fallback (VI-5, #144) | code + tests |
| #240 | feat(voice): add thinking-silence encouragement prompts (VI-6, #145) | code + tests |
| #241 | feat(voice): save Live turns sequentially via TranscriptAccumulator (VI-2, #88) | code + tests |
| #253 | feat(voice): pre-flight mic check and device selector (VI-4, #143) | code + tests |
| #315 | fix(voice): defer LISTENING state until PlaybackQueue drains and tune VAD silence (#296) | code + tests |
| #316 | feat(voice): measure response time (VI-7, #146) | code + tests |
| #370 | fix(voice): measure response latency from last speech mic frame (FX-6, #334) | code + tests |
| #371 | fix(voice): pause mic capture and playback when tab is hidden (FX-2, #330) | code + tests |
| #408 | feat(perf): add load/cold-start benchmark script and NFR performance testing report (TS-9, #355) | code + tests |

**Issues completed:** #9 LS1 — Voice spike (go / no-go) (due Sat 26 Sep); #11 LS3 — Voice token (due Sun 27 Sep, EOD); #54 Gemini Live: session resumption, AudioWorklet, token timeout; #72 V1 — useGeminiLive hook: the real voice interview on Gemini Live (FR-12, FR-14, NFR-01); #81 P0 — Audio helpers from the spike as tested pure functions; #88 VI-2 · Save voice turns through the transcript accumulator; #91 P1 — Reconnect with session resumption on GoAway and page reload (replaces #54, #62); #130 VI-1 · Gemini Live voice adapter; #141 VI-8 · Wire Gemini Live into the interview room, with automatic fallback; #142 VI-3 · Reconnect after a network blink or GoAway (NFR-05); #143 VI-4 · Mic check and device selector; #144 VI-5 · Fix the browser-speech fallback bugs; #145 VI-6 · Thinking-silence prompts; #146 VI-7 · Measure the interviewer's response time in the app (NFR-01); #296 Bug · Live room: the AI says "Take your time" right after every question; #330 FX-2 · Pause the interview when the tab is hidden; #334 FX-6 · Fix the voice latency timer (NFR-01); #355 TS-9 · Performance and latency testing.

**Code reviews:** #205, #367, #368, #369, #372, #384.

## Prakriti: Typed mode, transcript integrity, interview context, requirements

**Summary of work**

- Typed interview mode and the server-side next-question endpoint.
- Saving transcripts from live events, server-set timestamps, transcript integrity checks.
- Not repeating questions from the last three interviews; pasting a job description at setup.
- Split the interview room into a hook and restyled its cards.
- Documents: Sprint 1 documentation, SRS and traceability matrix (D-2).
- Sprint 6: typed-mode wrap-up, prompt hardening and turn integrity (FX-5, FX-14, FX-15), use cases and user stories (DC-1), final requirements pass (DC-5), black-box system tests (TS-6).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #55 | docs: add Sprint 1 documentation for AI-Interviewer | documentation |
| #105 | feat(sessions): save transcript turns from Gemini Live transcription events (#88)     | code + tests |
| #106 | fix(sessions): server sets turn timestamp from session startedAt (#83) | code + tests |
| #126 | refactor(sessions): split InterviewRoom into useInterview hook and sm… | code |
| #211 | docs: add SRS and requirements traceability matrix (#203) | documentation |
| #214 | feat(sessions): add POST /api/sessions/:id/next-question server-side interviewer (PK-3, #155) | code + tests |
| #215 | feat(sessions): inject past questions from last 3 interviews into briefing (PK-7, #159) | code + tests |
| #217 | feat(sessions): enforce transcript integrity checks and unique turn index (PK-6, #158) | code + tests |
| #232 | feat(web): restyle interview-room cards with design primitives (PK-5, #157) | code + tests |
| #248 | feat(web): add typed interview mode (PK-4, #156) | code + tests |
| #249 | feat(sessions): paste a job description at setup (PK-9, #160) | code + tests |
| #323 | fix(web): prevent end-interview dialog buttons overflowing edge (#307) | code |
| #376 | fix(interview-room): pass remainingSeconds in typed mode for wrap-up cue (#333) | code + tests |
| #378 | fix(api): reject client AI turns in typed mode and make next-question repeat-safe (#343) | code + tests |
| #380 | feat(prompts): wrap user data in markers, cap resume text, and safeParse profile (#342) | code + tests |
| #386 | docs(dc-1): add UML use-case diagram, use cases, and user stories (#357) | documentation |
| #387 | test(ts-6): add black-box equivalence/boundary suites and results doc (#352) | code + tests |
| #389 | docs(dc-5): finalize requirements matrix and document unimplemented parts (#361) | documentation |

**Issues completed:** #18 ID2 — Sign-in screen (due Sun 27 Sep, EOD); #62 B4 — Reloading the interview page leaves it silent; #67 C2 — Delete the API's unused question list (question.service.ts); #69 C4 — Split InterviewRoom.tsx into a hook and small components; #83 P0 — Server sets turn timestamps (replaces #61); #155 PK-3 · POST /api/sessions/:id/next-question (server-side interviewer); #156 PK-4 · Typed interview mode; #157 PK-5 · Interview-room cards restyled; #158 PK-6 · Transcript integrity checks (NFR-10); #159 PK-7 · No repeated questions from your last 3 interviews (FR-16); #160 PK-9 · Paste a job description at setup (FR-11); #203 D-2 · SRS and traceability matrix in the repo; #307 Bug · Live room: the End-interview dialog's buttons stick out past its edge; #333 FX-5 · Wrap-up cue in typed mode; #342 FX-14 · Prompt hardening: user text is data, not instructions; #343 FX-15 · Turn integrity: no client AI turns in typed mode, repeat-safe next-question; #352 TS-6 · Black-box system tests: equivalence classes and boundary values; #357 DC-1 · Use cases, use-case diagram and user stories; #361 DC-5 · Final requirements pass and the not-implemented list.

## Praneel: Role-wise evaluation and quality

**Summary of work**

- Per-role rubrics and their calibration; technology-independent and difficulty-aware evaluation.
- Per-answer feedback; evaluator fixtures and cross-role validation tests.
- Accessibility fixes and automated accessibility (axe) checks; the quality-review export kit.
- Sprint 6: grading at the chosen level (FX-4), acceptance tests on the live site (TS-7), GUI tests (TS-8), the quality-review results (PN-6: 97.5% relevant questions, 95% specific and actionable feedback), and moving the text features to Gemini 4 Hydrogen with the older model kept as a fallback (FX-20).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #104 | test(feedback): add transcript fixtures for evaluator | code + tests |
| #121 | feat(api): add per-role evaluation rubrics | code + tests |
| #223 | feat(feedback): calibrate per-role rubric criteria (PN-2) | code |
| #225 | feat(feedback): ensure technology-independent evaluation (PN-8) | code + tests |
| #229 | feat(feedback): add difficulty-aware evaluation (PN-3) | code + tests |
| #233 | test(feedback): add cross-role validation fixtures | code + tests |
| #237 | feat(feedback): add per-answer interview feedback | code + tests |
| #302 | fix(feedback): preserve valid per-answer feedback | code + tests |
| #310 | feat(web): improve accessibility and add axe audits | code + tests |
| #328 | feat(pn-6): add quality review export and summary kit | code + tests |
| #377 | feat(fx-4): pass session level to evaluator | code + tests |
| #392 | test(web): add GUI end-to-end coverage | code + tests |
| #394 | docs: add TS-7 live-site acceptance baseline | documentation |
| #397 | docs(pn-6): record quality review results | documentation |
| #400 | feat(ai): migrate text generation to Gemini 4 Hydrogen *(open, not merged)* | code + tests |

**Issues completed:** #13 FB1 — Results screen (due Sat 26 Sep); #84 P0 — Five hand-written transcript fixtures for evaluator tests; #93 PN-1 · Land per-role rubrics (#121); #168 PN-2 · Calibrate each role's rubric; #169 PN-3 · Difficulty-aware expectations; #170 PN-8 · Technology-independent scoring; #171 PN-4 · Cross-role validation test set; #172 PN-5 · Automated accessibility checks on every screen (NFR-14); #173 PN-6 · Quality review kit (NFR-18/19); #174 PN-9 · Feedback for each answer; #297 Bug · Feedback by Answer is often dropped silently (dark-theme part fixed in #298); #332 FX-4 · Grade at the level the candidate chose; #353 TS-7 · Acceptance tests on the live site; #354 TS-8 · GUI tests beyond the golden path, on more browsers; #398 FX-20 · Move the text features to Gemini 4 Hydrogen *(still open: PR #400 held back from the release)*.

**Code reviews:** #231, #247, #309, #321, #391.

## Rahi: Interview history and analytics

**Summary of work**

- Session history API; results history and retry; transcript on the results screen.
- Results dashboard with radar chart, performance graph, category trends, summary stats and Markdown download.
- Dashboard badges, deleting from history, History restyle, fixing flaky download tests.
- Sprint 6: 404 page and web polish (FX-11), dead-code removal (FX-12), compare with last time (FX-18), test plan and report (D-4), coverage tooling (TS-1), demo video (DC-7).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #125 | feat(feedback): display interview transcript on results screen (#85) | code + tests |
| #127 | feat(feedback): add results history and retry experience | code + tests |
| #219 | feat(api): implement session history API (RH-2) | code + tests |
| #230 | feat(web): add dashboard achievement badges (RH-7) | code + tests |
| #236 | feat(web): add results dashboard and radar chart (RH-4) | code + tests |
| #246 | feat(web): add interview performance graph (RH-5) | code + tests |
| #279 | feat(web): add category-wise interview trends (RH-6) | code + tests |
| #280 | feat(web): add results summary stats and markdown download (RH-8) | code + tests |
| #281 | feat(web): add delete buttons to interview history (RH-9) | code + tests |
| #311 | refactor(web): restyle History page with shared UI components (RH-10) | code + tests |
| #325 | docs: add D-4 test plan and execution report (#204) | documentation |
| #327 | test: fix flaky RH-8 markdown download tests (#308) | code + tests |
| #373 | feat(FX-18): compare results with previous same-role interview *(open, not merged)* | code + tests |
| #379 | fix(FX-11): add 404 page, safe theme storage, and typed getMe | code + tests |
| #381 | refactor(FX-12): remove dead code and simplify insights routes | code + tests |
| #395 | fix(FX-19): prevent radar label clipping and trend badge wrapping | code + tests |
| #399 | test(TS-1): add code coverage tooling and report | code |

**Issues completed:** #85 RH-1 · Land the transcript on the results screen (#125); #94 RH-3 · History page and Try again (#127 rebuilt); #175 RH-2 · GET /api/sessions: list your interviews; #176 RH-4 · Results dashboard with a radar chart; #177 RH-5 · Performance graph across interviews; #178 RH-6 · Category-wise trends; #179 RH-7 · Achievement badges; #180 RH-8 · Results summary stats and download; #189 RH-9 · Delete buttons on History rows; #204 D-4 · Test plan and test report; #304 RH-10 · Restyle the History page; #308 Bug · Flaky test: RH-8 "downloading markdown fails" clicks Download before it is enabled; #339 FX-11 · Web polish: 404 page, theme storage, getMe type; #340 FX-12 · Remove dead code; #346 FX-18 · Compare with last time on the Results screen (stretch) *(still open: PR #373 not merged)*; #347 TS-1 · Code coverage tooling and report; #363 DC-7 · Demo video on YouTube *(still open)*; #374 FX-19 · Results radar labels cut off, and History badges wrap.

**Code reviews:** #383.

## Kishan: The interviewer: briefing, question flow and interview controls

**Summary of work**

- Server-side interviewer briefing locked into the voice token, one shared session briefing, question progression and guardrails.
- Interview countdown, the 2-minute wrap-up, the early-end reason, and the failure screen with retry and typed fallback.
- Microphone capture on AudioWorklet; the API's global error handler.
- Sprint 6 fixes: clear upload errors (413/400), the no-answers result, retrying a failed interview ending, a separate interviewer model setting.
- Documents: design document with diagrams (D-1).
- Sprint 6: object design (DC-3), activity diagrams and system design (DC-4), API white-box tests and test design (TS-2, TS-4).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #108 | fix(voice): 5-second timeout and v1beta endpoint for voice token (#82) | code + tests |
| #113 | feat(voice): server-side interviewer briefing locked into voice token… | code + tests |
| #205 | feat(briefing): extract briefingFor to build unified session briefing… | code + tests |
| #206 | Voice/question progression | code + tests |
| #207 | Voice/briefing guardrails | code + tests |
| #209 | feat(sessions): interview countdown with Progress and end confirmation dialog | code + tests |
| #221 | refactor(api): global error handler and AppError status mapping (K-11, #188) | code + tests |
| #222 | feat(voice): replace ScriptProcessor with AudioWorklet PCM capture (K-7, #152)             | code + tests |
| #238 | feat(sessions): record early end reason with confirmation dialog (K-10, #154) | code + tests |
| #250 | feat(voice): graceful 2-minute interview wrap-up (K-6, #151) | code + tests |
| #251 | feat(voice): interview failure screen with retry and typed fallback (K-3, #148) | code + tests |
| #252 | refactor(web): delete fixed question script and bank (K-8, #153) | code |
| #278 | docs(design): add architecture design document with mermaid diagrams | documentation |
| #367 | fix(resume): return 413 and 400 JSON errors for oversized or invalid PDF uploads (FX-8, #336) | code + tests |
| #368 | fix(feedback): handle no-answers interviews cleanly and deduplicate Results turns fetch (FX-3, #331) | code + tests |
| #369 | fix(interview-room): add Retry ending, auto-end backoff, and retryable load errors (FX-10, #338) | code + tests |
| #372 | feat(api): add GEMINI_INTERVIEWER_MODEL setting with GEMINI_EVAL_MODEL fallback (FX-17, #345) | code + tests |
| #375 | docs(design): add object design and Mermaid class diagrams (DC-3, #359) | documentation |
| #382 | docs(design): add activity diagrams and complete Sprint 6 system design (DC-4, #360) | documentation |
| #384 | test(api): raise core API white-box coverage and record report (TS-2) | code + tests |
| #385 | docs(testing): add white-box CFG, cyclomatic complexity, and path mapping (TS-4) | code + tests |
| #403 | docs(design): update object-design diagrams and symbols per DC-3 review | documentation |
| #404 | docs(design): update system design and activity diagrams per DC-4 review | documentation |

**Issues completed:** #10 LS2 — Create a session (due Sun 27 Sep, EOD); #12 LS4 — Live screen, transcript turns, end session (due Sun 27 Sep, EOD); #54 Gemini Live: session resumption, AudioWorklet, token timeout; #82 P0 — Voice token: 5-second timeout and the correct API version; #87 P1 — Interviewer briefing built on the server and locked into the voice token; #89 K-2 · Interview countdown and End confirmation; #91 P1 — Reconnect with session resumption on GoAway and page reload (replaces #54, #62); #147 K-1 · Extract briefingFor(session): one place that builds the interviewer briefing; #148 K-3 · Interview failure screen with Retry and Type instead; #149 K-4 · 3-phase question progression in the briefing; #150 K-5 · Prompt-injection and off-topic guardrails; #151 K-6 · Graceful 2-minute wrap-up; #152 K-7 · AudioWorklet microphone capture; #153 K-8 · Delete the fixed question script; #154 K-10 · Ask why the candidate ended early (FR-19); #188 K-11 · Global API error handler; #202 D-1 · Design document with diagrams; #331 FX-3 · "You didn't answer any questions" result, and one turns fetch on Results; #336 FX-8 · Clear errors for bad uploads (413 and 400, not 500); #338 FX-10 · Retry when ending an interview fails; #345 FX-17 · Separate model setting for the interviewer (stretch); #348 TS-2 · Raise API coverage on the core code (white box); #350 TS-4 · White-box test design document; #359 DC-3 · Object design and class diagrams; #360 DC-4 · Activity diagrams and a complete system design.

**Code reviews:** #208, #370, #371.

## Shaurya: Feedback scoring

**Summary of work**

- Evaluation CLI and benchmark with real numbers; evaluator consistency benchmark.
- Separate technical and communication scores; fair scoring of short but correct answers.
- Retrying transient Gemini errors in the worker; fixed feedback failures on the live site.
- Gemini usage and per-interview cost tracking.
- Sprint 6: rate limits on the Gemini-backed endpoints (S-9).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #122 | feat(feedback): add CLI to evaluate transcript and time execution (#86) | code + tests |
| #212 | fix(feedback): resolve feedback failures on live site (Issue #161) | code + tests |
| #218 | feat(worker): retry transient Gemini errors up to MAX_ATTEMPTS | code + tests |
| #220 | [S-4] Land the benchmark script with real numbers (#95) | code + tests |
| #231 | feat(eval): separate technical and communication scores (S-5, #163) | code + tests |
| #247 | feat(eval): do not penalise short but correct answers (#164) | code + tests |
| #309 | feat(bench): add evaluator consistency benchmark | code + tests |
| #321 | feat(feedback): track Gemini usage and interview cost | code + tests |
| #390 | S-9: Rate-limit Gemini-backed endpoints | code + tests |

**Issues completed:** #15 FB3 — Feedback job and endpoint (due Sun 27 Sep, EOD); #63 L3 — Verify feedback on the deployed site and measure NFR-03; #86 P0 — CLI to evaluate one transcript and time it (replaces #63); #95 S-4 · Land the benchmark script (#95) with real numbers; #161 S-1 · Find and fix why feedback fails on the live site; #162 S-2 · Retry transient Gemini errors in the worker; #163 S-5 · Keep technical and communication scores separate; #164 S-6 · Don't penalise short but correct answers; #165 S-7 · Consistency and fairness test; #166 S-8 · Record Gemini token usage and cost per interview (NFR-16); #167 S-9 · Rate-limit the Gemini-backed endpoints (NFR-16).

**Code reviews:** #233, #237, #328, #400.

## Vismay: Data, privacy and GitHub

**Summary of work**

- Resume-aware interview sessions.
- Account deletion, deleting an interview, the daily retention purge, keeping a session, personal data export.
- GitHub sign-in and identity linking; analysis of public GitHub contributions.
- Sprint 6: ending abandoned interviews on the server (FX-1), delays on transient retries (FX-7), judging GitHub contributions (VM-13), security testing against the live site (TS-10).

**Pull requests**

| PR | Title | Type |
|---|---|---|
| #111 | chore: remove ticket IDs from comments | code |
| #116 | feat(api): implement FR-28 account deletion cascade | code + tests |
| #123 | feat: add resume-aware interview sessions | code + tests |
| #124 | Feat/fr 28 delete interview | code + tests |
| #213 | fix: address resume briefing review feedback | code + tests |
| #234 | feat(api): add daily retention purge for expired sessions | code + tests |
| #245 | feat: allow candidates to keep interview sessions | code + tests |
| #256 | feat: add personal data export | code + tests |
| #312 | feat: implement account deletion | code + tests |
| #322 | feat(auth): add GitHub sign-in and identity linking | code + tests |
| #324 | feat(github): analyze public contributions | code + tests |
| #396 | feat(github): add meaningful contributions to interview briefings | code + tests |
| #401 | test(security): add FR-27 security verification | code + tests |
| #402 | fix(queue): add transient retry backoff and fail spending cap errors | code + tests |
| #405 | feat(session): implement session lifecycle and retention | code + tests |

**Issues completed:** #19 ID3 — Auth middleware (due Sun 27 Sep, EOD); #60 B2 — Answers are cut off after a 2.4-second pause; #61 B3 — Turns rejected when the laptop clock is ahead, so questions repeat; #76 P0 — Remove ticket IDs and owner names from code comments; #77 P0 — Account deletion fails for users with sessions: cascade deletes; #90 P1 — Link the latest resume to the session and feed a summary to the briefing; #97 VM-2 · Land delete-one-interview (#124); #190 VM-6 · Retention purge after 30 days (NFR-11); #191 VM-7 · Keep this interview (FR-29); #192 VM-9 · Download my data; #193 VM-10 · Delete my account; #194 VM-11 · Sign in with GitHub; #195 VM-12 · Fetch a candidate's open-source contributions from GitHub (FR-10); #196 VM-13 · Judge whether the contributions are meaningful, and use them; #329 FX-1 · End abandoned interviews on the server (NFR-11); #335 FX-7 · Delay every transient retry, not only rate limits; #356 TS-10 · Security testing against the live site.

**Code reviews:** #378, #380.
