# Unimplemented, Partial, and Deferred Requirements

> **Snapshot:** Audited against `main` (`acd2381`) for **DC-5** (`#361` / PR `#389`).  
> **Companion document:** [`docs/requirements.md`](requirements.md) (SRS & §6 Traceability Matrix).

## Summary

| Status | Count | IDs |
|---|---|---|
| **Done** | **47** | `FR-01`–`FR-03`, `FR-05`–`FR-30`, `FR-34`; `NFR-01`, `NFR-04`, `NFR-07`–`NFR-10`, `NFR-12`, `NFR-13`, `NFR-16`, `NFR-18`, `NFR-19`; `DR-01`–`DR-06` |
| **Partial** | **8** | `FR-04`, `FR-32`, `NFR-02`, `NFR-03`, `NFR-05`, `NFR-11`, `NFR-14`, `NFR-15` |
| **Deferred** | **3** | `FR-31`, `NFR-06`, `NFR-17` |
| **Dropped** | **1** | `FR-33` |
| **Total** | **59** | All SRS requirements (`34` FR + `19` NFR + `6` DR) |

*Recently moved from Partial to Done on `main` (`acd2381`): `FR-10` (`#396` / `VM-13`), `FR-34` (`#326` / `RJ-16`), `NFR-16` (`#390` / `S-9`), and `NFR-18` & `NFR-19` (`#397` / `PN-6`, recorded in [`docs/quality-review.md`](quality-review.md)).*

---

## 1. Dropped Requirements (1)

### **FR-33** — Aggregate cohort statistics for the Placement Cell, no individual data (`Could`)
- **Tracking:** [`RJ-13` / `#274`](https://github.com/prayag-kachhia/AI-Interviewer/issues/274), open item `OI-6`.
- **Current state on `main`:** Not implemented; no Placement Cell endpoints or UI exist.
- **Reason:** Dropped by team decision on 18 Nov 2026 (`RJ-13` closed as not planned; `OI-6` closed alongside it). The application scopes analytics exclusively to the signed-in candidate (`/history`) and system health (`/admin`).

---

## 2. Deferred Requirements (3)

### **FR-31** & **NFR-17** — Add/edit roles without code changes (`Should`)
- **Tracking:** [`#172`](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), [`docs/guides/add-a-role.md`](guides/add-a-role.md).
- **Current state on `main`:** Roles (`ROLES`), focuses, persona prompts, and per-role rubrics live in code across `packages/contracts/src/index.ts`, `apps/api/src/services/briefing.service.ts`, and `apps/api/src/services/rubrics.ts`.
- **Reason:** Keeping the role catalogue strongly typed in shared Zod contracts gives compile-time validation across API, web, and benchmark fixtures; a database-backed role CMS is out of scope for the MVP.
- **What remains if pursued post-MVP:** Store role definitions and rubrics in a Postgres table with an admin CRUD UI and Zod validation at read/write boundaries.

### **NFR-06** — Sustain 100 concurrent sessions (`Should`)
- **Tracking:** [`#178`](https://github.com/prayag-kachhia/AI-Interviewer/issues/178), open item `OI-4`.
- **Current state on `main`:** Production Cloud Run scales `--min 0 --max 2` instances (`.github/workflows/deploy.yml`, [`docs/adr/0015-scale-to-zero.md`](adr/0015-scale-to-zero.md)).
- **Reason:** Deferred due to the student Cloud Run and Gemini API quota budget ceiling.
- **What remains if pursued post-MVP:** Raise Cloud Run `--max` instances, request higher Gemini Live / Flash project quotas, and run a 100-VU load test.

---

## 3. Partial Requirements (8)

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
- **Gap:** A formal 50-event hardware timing audit measuring end-to-end audio stop latency (`TS-9`, `#355`) has not been executed yet.
- **To complete:** Instrument interruption stop timestamps on real hardware across 50 barge-in events and record p95 latency in `TS-9` / `D-4`.

### **NFR-03** — Structured feedback within 15 seconds for >=95% of sessions (`Must`)
- **Tracking:** [`#86`](https://github.com/prayag-kachhia/AI-Interviewer/issues/86), [`#122`](https://github.com/prayag-kachhia/AI-Interviewer/issues/122).
- **What works on `main`:** Feedback generation runs asynchronously in the Postgres-backed job worker (`apps/api/src/worker.ts`, `apps/api/src/services/evaluator.service.ts`) while the Results screen polls until ready.
- **Gap:** Full 10–20 answer interviews regularly take longer than 15 s in Gemini `generateContent`, so `EVALUATION_TIMEOUT_MS` was intentionally raised to 60 s (`evaluator.service.ts`).
- **To complete:** Streamline per-answer grading prompts/batching or lower answer volume if a hard 15 s wall-clock SLA is required.

### **NFR-05** — Recover from network drop <=10s without losing transcript (`Should`)
- **Tracking:** [`#91`](https://github.com/prayag-kachhia/AI-Interviewer/issues/91), [`#120`](https://github.com/prayag-kachhia/AI-Interviewer/issues/120), [`#142`](https://github.com/prayag-kachhia/AI-Interviewer/issues/142), [`#216`](https://github.com/prayag-kachhia/AI-Interviewer/issues/216), [`D-4` / `#204`](https://github.com/prayag-kachhia/AI-Interviewer/issues/204).
- **What works on `main`:** `GeminiLiveVoiceAdapter` implements session-resumption reconnects (up to 3 attempts) without dropping saved turns, verified with mocked WebSockets (`geminiLiveAdapter.test.ts`).
- **Gap:** The planned 10-session live fault-injection trial (`D-4`, `#204`) measuring real reconnect recovery within 10 s has not been completed.
- **To complete:** Execute the 10-session fault-injection test against the deployed app and document results in `D-4` (`#204`).

### **NFR-11** — Auto-delete sessions & recordings within 30 days (`Must`)
- **Tracking:** [`#190`](https://github.com/prayag-kachhia/AI-Interviewer/issues/190), [`FX-1` / `#329`](https://github.com/prayag-kachhia/AI-Interviewer/issues/329).
- **What works on `main`:** Daily `retention.purge` (`apps/api/src/services/retention.service.ts`, `RETENTION_DAYS = 30`) deletes `ENDED`, un-kept (`keep: false`) sessions older than 30 days.
- **Gap:** Sessions abandoned when a candidate closes the browser tab remain in `LIVE` status indefinitely with `endedAt = null`, so they are never evaluated or purged (`FX-1`, `#329`).
- **To complete:** Land `FX-1` (`#329`) to sweep stale `LIVE` sessions on the server, mark them `ENDED`, and enqueue evaluation so retention cleanup applies to all sessions.

### **NFR-14** — Non-audio interface meets WCAG 2.1 AA (`Should`)
- **Tracking:** [`#172`](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), [`#307`](https://github.com/prayag-kachhia/AI-Interviewer/issues/307), [`#374` (`#395`)](https://github.com/prayag-kachhia/AI-Interviewer/pull/395).
- **What works on `main`:** Automated `vitest-axe` assertions pass across 13 suites (`11` of the `13` screens in `apps/web/src/screens/` plus `Navbar` and `ThemeSwitcher`), 45 theme contrast checks pass (`apps/web/src/styles.contrast.test.ts`), and dialog overflow (`#307`) plus Results radar label clipping and History badge wrapping (`FX-19`, `#395`) are fixed.
- **Gap:** Two of the 13 screens (`AdminDashboard` and `ResumeMatch`) do not yet have `vitest-axe` assertions in their tests, and a formal manual WCAG 2.1 AA screen-reader/keyboard release audit is pending.
- **To complete:** Add `axe` checks to `AdminDashboard.test.tsx` and `ResumeMatch.test.tsx`, and record the manual keyboard/screen-reader walkthrough before final release.

### **NFR-15** — Cross-browser support (Chrome, Firefox, Edge, Safari) (`Should`)
- **Tracking:** [`#172`](https://github.com/prayag-kachhia/AI-Interviewer/issues/172), [`#184`](https://github.com/prayag-kachhia/AI-Interviewer/issues/184), [`TS-8` / `#354` (`#392`)](https://github.com/prayag-kachhia/AI-Interviewer/pull/392).
- **What works on `main`:** `apps/web/playwright.config.ts` now defines `chromium`, `firefox`, and `webkit` projects across 8 Playwright E2E specs (`TS-8`, `#392`), and manual checks across Chrome, Firefox, Edge, and Safari passed.
- **Gap:** Automated CI (`.github/workflows/ci.yml`) still runs `npx playwright test --project=chromium` only, leaving `firefox` and `webkit` unexecuted in CI.
- **To complete:** Run `firefox` and `webkit` projects in CI (or capture scheduled/release cross-browser runs in `D-4`).

---

## 4. Remaining Open Milestone Work on `main` (`acd2381`)

### Carry-over items still open from Milestone 5
- **`V-9` (`#187`):** Practise a weak topic (targeted follow-up practice entry point).
- **`D-3` (`#44`):** README, user guide, contribution table, and AI-use note.
- **`D-4` (`#204`):** Test plan and test execution report (PR `#325` open).

### Sprint 6 bug fixes & hardening (`FX-*`) still open on `main`
- **`FX-1` (`#329`):** End abandoned `LIVE` interviews on the server so they are graded and eligible for 30-day purge (`NFR-11`).
- **`FX-2` (`#330`):** Pause microphone streaming and interview timer when the browser tab is hidden (`visibilitychange`).
- **`FX-7` (`#335`):** Apply `availableAt` backoff delay to all transient worker retries, not only rate limits.
- **`FX-9` (`#337`):** Make account deletion atomic/safe and consolidate onto a single Supabase admin client.
- **`FX-11` (`#339`):** Web polish: 404 route page, theme storage cleanup, and `getMe` response typing.
- **`FX-12` (`#340`):** Remove remaining dead code across API and web.
- **`FX-15` (`#343`):** Turn integrity: reject client-submitted `AI` turns in typed mode and make `/next-question` repeat-safe (`NFR-10`).
- **`FX-16` (`#344`, stretch):** Manage uploaded resumes (list and delete).
- **`FX-18` (`#346`, stretch):** Compare current interview scores with the previous attempt on Results.

*(Already merged to `main`: `FX-3` `#368`, `FX-4` `#377`, `FX-5` `#376`, `FX-6` `#370`, `FX-8` `#367`, `FX-10` `#369`, `FX-13` `#393`, `FX-14` `#380`, `FX-17` `#372`, and `FX-19` `#395`.)*

### Sprint 6 testing & submission docs still open on `main`
- **Testing deliverables:** `TS-1`–`TS-6` (`#347`–`#352`), `TS-9` (`#355`), and `TS-10` (`#356`). *(Already merged: `TS-7` `#394`, `TS-8` `#392`.)*
- **Docs & release tasks:** `DC-5` (`#361`, this PR `#389`), `DC-6` (`#362`), `DC-7` (`#363`), `DC-9` (`#365`), and `P-19` (`#366`). *(Already merged: `DC-1` `#386`, `DC-2` `#391`, `DC-3` `#375`, `DC-4` `#382`, `DC-8` `e8c7604`.)*
