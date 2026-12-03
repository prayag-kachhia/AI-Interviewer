# Unimplemented, Partial, and Deferred Requirements

> **Snapshot:** Written for **DC-5** (`#361` / PR `#389`); re-audited against `main` (`fe2c460`) on 3 Dec 2026.  
> **Companion document:** [`docs/requirements.md`](requirements.md) (SRS & §6 Traceability Matrix).

## Summary

| Status | Count | IDs |
|---|---|---|
| **Done** | **48** | `FR-01`–`FR-03`, `FR-05`–`FR-30`, `FR-34`; `NFR-01`, `NFR-04`, `NFR-07`–`NFR-13`, `NFR-16`, `NFR-18`, `NFR-19`; `DR-01`–`DR-06` |
| **Partial** | **7** | `FR-04`, `FR-32`, `NFR-02`, `NFR-03`, `NFR-05`, `NFR-14`, `NFR-15` |
| **Deferred** | **3** | `FR-31`, `NFR-06`, `NFR-17` |
| **Dropped** | **1** | `FR-33` |
| **Total** | **59** | All SRS requirements (`34` FR + `19` NFR + `6` DR) |

*Recently moved from Partial to Done on `main`: `FR-10` (`#396` / `VM-13`), `FR-34` (`#326` / `RJ-16`), `NFR-16` (`#390` / `S-9`), `NFR-18` & `NFR-19` (`#397` / `PN-6`, recorded in [`docs/quality-review.md`](quality-review.md)), and `NFR-11` (`#405` / `FX-1`).*

---

## 1. Dropped Requirements (1)

### **FR-33** — Aggregate cohort statistics for the Placement Cell, no individual data (`Could`)
- **Tracking:** [`RJ-13` / `#274`](https://github.com/prayag-kachhia/AI-Interviewer/issues/274), open item `OI-6`.
- **Current state on `main`:** Not implemented; no Placement Cell endpoints or UI exist.
- **Reason:** Dropped by team decision on 18 Nov 2026 (`RJ-13` closed as not planned; `OI-6` closed alongside it). The application scopes analytics exclusively to the signed-in candidate (`/history`) and system health (`/admin`).

---

## 2. Deferred Requirements (3)

### **FR-31** & **NFR-17** — Add/edit roles without code changes (`Should`)
- **Tracking:** No dedicated issue; listed as deferred in [`docs/final-sprints.md`](final-sprints.md) §8. See [`docs/guides/add-a-role.md`](guides/add-a-role.md).
- **Current state on `main`:** Roles (`ROLES`), focuses, persona prompts, and per-role rubrics live in code across `packages/contracts/src/index.ts`, `apps/api/src/services/briefing.service.ts`, and `apps/api/src/services/rubrics.ts`.
- **Reason:** Keeping the role catalogue strongly typed in shared Zod contracts gives compile-time validation across API, web, and benchmark fixtures; a database-backed role CMS is out of scope for the MVP.
- **What remains if pursued post-MVP:** Store role definitions and rubrics in a Postgres table with an admin CRUD UI and Zod validation at read/write boundaries.

### **NFR-06** — Sustain 100 concurrent sessions (`Should`)
- **Tracking:** No dedicated issue; open item `OI-4` and [`docs/final-sprints.md`](final-sprints.md) §8.
- **Current state on `main`:** Production Cloud Run scales `--min 0 --max 2` instances (`.github/workflows/deploy.yml`, [`docs/adr/0015-scale-to-zero.md`](adr/0015-scale-to-zero.md)).
- **Reason:** Deferred due to the student Cloud Run and Gemini API quota budget ceiling.
- **What remains if pursued post-MVP:** Raise Cloud Run `--max` instances, request higher Gemini Live / Flash project quotas, and run a 100-VU load test.

---

## 3. Partial Requirements (7)

### **FR-04** — Password reset via email code (`Should`)
- **Tracking:** [`#197`](https://github.com/prayag-kachhia/AI-Interviewer/issues/197), [`#259`](https://github.com/prayag-kachhia/AI-Interviewer/issues/259).
- **What works on `main`:** Sign-up email confirmation uses a 6-digit OTP (`#260`), and password reset works end-to-end via Supabase's emailed recovery link (`apps/web/src/screens/reset-password/ResetPassword.tsx`, `apps/web/src/screens/login/useAuthForm.ts`).
- **Gap:** Password reset uses a clickable email recovery link rather than an in-app typed one-time code as literally phrased in the SRS.
- **To complete:** Either replace the Supabase recovery-link flow with a `verifyOtp({ type: 'recovery', ... })` 6-digit code screen or update the SRS acceptance wording.

### **FR-32** — Owner dashboard reporting session count, duration, cost (`Should`)
- **Tracking:** [`#201`](https://github.com/prayag-kachhia/AI-Interviewer/issues/201), [`#166`](https://github.com/prayag-kachhia/AI-Interviewer/issues/166).
- **What works on `main`:** `/admin` (`apps/web/src/screens/admin/AdminDashboard.tsx`, `apps/api/src/services/admin.service.ts`) shows total users, 14-day daily interview counts, feedback ready/failed counts, and average score by role. Token usage is stored on `Feedback.usage` and priced via `apps/api/scripts/cost.ts`.
- **Gap:** `/admin` does not display session **durations**, estimated **costs** per session/period, or date-range filters.
- **To complete:** Extend `AdminStats` in `admin.service.ts` to aggregate `startedAt`/`endedAt` durations and `Feedback.usage` costs, add optional `from`/`to` query filters, and render them in `AdminDashboard.tsx`.

### **NFR-02** — Barge-in interruption stops audio within 500 ms (`Should`)
- **Tracking:** [`#105`](https://github.com/prayag-kachhia/AI-Interviewer/issues/105), [`#110`](https://github.com/prayag-kachhia/AI-Interviewer/issues/110), [`#141`](https://github.com/prayag-kachhia/AI-Interviewer/issues/141), [`TS-9` / `#355`](https://github.com/prayag-kachhia/AI-Interviewer/issues/355).
- **What works on `main`:** `GeminiLiveVoiceAdapter` stops `PlaybackQueue` immediately on receiving a Gemini Live `interrupted` event (`ADR-0014`), verified by unit tests (`geminiLiveAdapter.test.ts`, `InterviewRoom.test.tsx`).
- **Gap:** No barge-in timing trial has been recorded. `TS-9` (`#355`) closed with a performance report ([`docs/testing/performance.md`](testing/performance.md)) that has no barge-in measurement, so the 500 ms stop latency is unverified on real hardware.
- **To complete:** Instrument interruption stop timestamps on real hardware across 50 barge-in events and record p95 latency in `D-4`.

### **NFR-03** — Structured feedback within 15 seconds for >=95% of sessions (`Must`)
- **Tracking:** [`#86`](https://github.com/prayag-kachhia/AI-Interviewer/issues/86), [`#122`](https://github.com/prayag-kachhia/AI-Interviewer/issues/122).
- **What works on `main`:** Feedback generation runs asynchronously in the Postgres-backed job worker (`apps/api/src/worker.ts`, `apps/api/src/services/evaluator.service.ts`) while the Results screen polls until ready.
- **Gap:** Full 10–20 answer interviews regularly take longer than 15 s in Gemini `generateContent`, so `EVALUATION_TIMEOUT_MS` was intentionally raised to 60 s (`evaluator.service.ts`). Measured on 24 production evaluations ([`docs/testing/performance.md`](testing/performance.md)): only 10/24 (41.7%) were ready within 15 s, with p95 = 69.1 s, so the ≥95% target is not met.
- **To complete:** Streamline per-answer grading prompts/batching or lower answer volume if a hard 15 s wall-clock SLA is required.

### **NFR-05** — Recover from network drop <=10s without losing transcript (`Should`)
- **Tracking:** [`#91`](https://github.com/prayag-kachhia/AI-Interviewer/issues/91), [`#120`](https://github.com/prayag-kachhia/AI-Interviewer/issues/120), [`#142`](https://github.com/prayag-kachhia/AI-Interviewer/issues/142), [`#216`](https://github.com/prayag-kachhia/AI-Interviewer/issues/216), [`D-4` / `#204`](https://github.com/prayag-kachhia/AI-Interviewer/issues/204).
- **What works on `main`:** `GeminiLiveVoiceAdapter` implements session-resumption reconnects (up to 3 attempts) without dropping saved turns, verified with mocked WebSockets (`geminiLiveAdapter.test.ts`).
- **Gap:** The planned 10-session live fault-injection trial (`D-4`, `#204`) measuring real reconnect recovery within 10 s has not been completed.
- **To complete:** Execute the 10-session fault-injection test against the deployed app and document results in `D-4` (`#204`).

### **NFR-14** — Non-audio interface meets WCAG 2.1 AA (`Should`)
- **Tracking:** [`#172`](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), [`#307`](https://github.com/prayag-kachhia/AI-Interviewer/issues/307), [`#374` (`#395`)](https://github.com/prayag-kachhia/AI-Interviewer/pull/395).
- **What works on `main`:** Automated `vitest-axe` assertions pass across 14 suites (`12` of the `14` screens in `apps/web/src/screens/` plus `Navbar` and `ThemeSwitcher`), 45 theme contrast checks pass (`apps/web/src/styles.contrast.test.ts`), and dialog overflow (`#307`) plus Results radar label clipping and History badge wrapping (`FX-19`, `#395`) are fixed.
- **Gap:** Two of the 14 screens (`AdminDashboard` and `ResumeMatch`) do not yet have `vitest-axe` assertions in their tests, and a formal manual WCAG 2.1 AA screen-reader/keyboard release audit is pending.
- **To complete:** Add `axe` checks to `AdminDashboard.test.tsx` and `ResumeMatch.test.tsx`, and record the manual keyboard/screen-reader walkthrough before final release.

### **NFR-15** — Cross-browser support (Chrome, Firefox, Edge, Safari) (`Should`)
- **Tracking:** [`#172`](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), [`TS-8` / `#354` (`#392`)](https://github.com/prayag-kachhia/AI-Interviewer/pull/392).
- **What works on `main`:** `apps/web/playwright.config.ts` now defines `chromium`, `firefox`, and `webkit` projects across 8 Playwright E2E specs (`TS-8`, `#392`), and manual checks across Chrome, Firefox, Edge, and Safari passed.
- **Gap:** Automated CI (`.github/workflows/ci.yml`) still runs `npx playwright test --project=chromium` only, leaving `firefox` and `webkit` unexecuted in CI.
- **To complete:** Run `firefox` and `webkit` projects in CI (or capture scheduled/release cross-browser runs in `D-4`).

---

## 4. Open Work and Known Gaps at Submission (3 Dec 2026)

### Not done at submission
- **`FX-16` (`#344`, stretch, closed as not planned):** Manage uploaded resumes (list and delete).
- **`FX-18` (`#346`, stretch, closed as not planned):** Compare current interview scores with the previous attempt on Results. PR `#373` was not merged; it conflicts with the Results screen changes merged since.
- **`FX-20` (`#398`):** Move the text features to Gemini 4 Hydrogen. Merged as code in PR `#400`, with Hydrogen support and a Gemini 3.8 Flash fallback, but production pins `gemini-3.8-flash` until the five-run consistency check passes: Hydrogen passed 21 of 22 expected-score checks against Flash's 22 of 22, and it costs about 2.4 times as much per evaluation.

*(Closed on 3 Dec: testing `TS-2` `#384`, `TS-3` `#410`, `TS-4` `#385`, `TS-5` `#412`, `TS-6` `#387`; `D-4` `#325`; `DC-7` demo video, https://youtu.be/Ei8NnLFEOzg; and earlier `V-9` `#383`, `D-3` `#409`, `FX-1`–`FX-15`, `FX-17`, `FX-19`, `TS-1`, `TS-7`–`TS-10`, `DC-1`–`DC-6`, `DC-8`, `DC-9`.)*

### Code coverage (the course asks for 100%)
- **API (`@interview/api`):** 100% of statements, functions and lines, and 99.43% of branches (measured after FX-20, #400, merged). Three statements that can never run are excluded with commented `v8 ignore` hints (listed in [`docs/testing/coverage.md`](testing/coverage.md)); the 7 branch arms still open are all unreachable, and the same file explains each one.
- **Web (`@interview/web`):** 98.19% of statements, 99.74% of functions, 99.65% of lines and 89.99% of branches, so 100% was not reached for the web app. The remaining lines are timing-race guards, a few unreachable arms and two lines blocked by the defects below; [`docs/testing/coverage.md`](testing/coverage.md) lists each one.
- **White-box units:** every function analysed in [`docs/testing/white-box.md`](testing/white-box.md) is at 100% of statements and branches.

### Defects found while raising coverage (not fixed before submission)
- **`apps/web/src/screens/reset-password/ResetPassword.tsx`:** the effect starts the async `checkSession()` and drops the cleanup it returns, so one auth listener and one 1.5 s timer leak each time the page opens. Minor.
- **`apps/web/src/context/AuthContext.tsx`:** after a `USER_UPDATED` or `TOKEN_REFRESHED` auth event, the handler replaces the signed-in user with the bare Supabase data, and the cached-profile path never puts the server profile back, so the display name reverts and `isAdmin` becomes undefined until the next full profile load. Seen in a test probe; an admin would likely lose the admin link after the hourly token refresh.
- **`apps/web/src/screens/history/PerformanceGraph.tsx`:** clicking the chart area (not a point) does nothing, because the handler reads `state.activePayload`, which Recharts 3 no longer sends; clicking a point still opens the session.
- **`apps/api/src/services/insights.service.ts` `updateRoadmapProgress`:** when the id matches a topic-level item with no matching action, it reports success but never sets the topic's `completed` flag, so the item stays unmarked.
