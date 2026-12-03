# User Guide

> Refreshes [`docs/archive/Sprint1_Documentation.md` §2](archive/Sprint1_Documentation.md#2-user-guide) for the final product on `main`.

**AI Interviewer** is a mock-interview platform where candidates sign in, upload a resume, configure a role-specific interview, hold a 15-minute conversation with an AI interviewer (by voice or by typing), review rubric-scored feedback and per-answer notes, track progress across interviews, and follow a personalized improvement guide.

---

## 1. Open the application

- **Live deployment:** [https://ai-interviewer-it314.web.app](https://ai-interviewer-it314.web.app)
- **Local development:** [http://localhost:5173](http://localhost:5173) (web app) and [http://localhost:3000/health](http://localhost:3000/health) (API health check returning `{"status":"ok"}`; see [local setup](../README.md#local-setup) if you are running locally).

Public visitors see the landing page (`/`), which introduces the supported roles, interview room preview, and a sample feedback report.

![Landing page](design/screens/swiss-landing.png)

### Theme switcher

Signed-in pages include a theme toggle in the top navigation bar that cycles through three themes (`ThemeContext`):

- **Swiss** (light, default)
- **Haute** (dark, bronze accent)
- **Graphite** (dark, emerald accent)

---

## 2. Sign in or create an account

Navigate to **Sign in** (`/login`). Authentication is handled by Supabase Auth; the application API validates your Supabase access token (`Authorization: Bearer <token>`) and never stores plaintext passwords.

![Sign-in screen](design/screens/swiss-login.png)

### Sign-up (email & password)

1. Open the **Sign Up** tab and enter **Full Name**, **Email address**, **Password**, and **Confirm Password**.
2. Your password must satisfy all **7 strength rules** (`checkPasswordStrength`) before **Create Free Account** enables:
   - At least 8 characters
   - At least one uppercase letter (`A–Z`)
   - At least one lowercase letter (`a–z`)
   - At least one number (`0–9`)
   - At least one special character (`!@#$%^&*`, etc.)
   - Does not contain tokens from your email username
   - Not on the common weak-password list
3. After submitting, check your inbox for the **6-digit verification code** and enter it on `/verify-email` (you can resend after a 60-second cooldown).

### Sign-in, OAuth, and password recovery

- **Email & password:** Enter your credentials on the **Sign In** tab.
  - **Stay signed in:** Checked stores the Supabase session in `localStorage`; unchecked uses `sessionStorage` so closing the browser signs you out.
  - **Forgot password?:** Sends a recovery email that links to `/reset-password`, where you set a new password meeting the same 7 strength rules.
- **OAuth providers:** Click **Continue with Google** or **Continue with GitHub** to sign in or create an account via OAuth.

---

## 3. Dashboard, resume upload, and achievements

After signing in, you land on the **Dashboard** (`/dashboard`).

![Candidate dashboard](design/screens/swiss-dashboard.png)

### Upload your resume

1. Drag and drop a **PDF** file (maximum **5 MB**) into the **Upload resume** card, or click to browse.
2. Click **Analyze resume**. The API extracts selectable text in memory, validates that the file is a real PDF (`400` otherwise; `413` if over 5 MB) and actually looks like a resume (`400` if not), and parses it into a structured `CandidateProfile`.
3. Once complete, you are redirected to `/profile`.
   - If Gemini is available, the card displays an **AI** badge.
   - If Gemini is unavailable, a deterministic rule-based parser runs automatically and shows a **Basic parse** badge with an alert so you can review the extracted details.

### Achievement badges

The Dashboard derives **4 badges** directly from your completed (`ENDED`) session history:

| Badge | Unlock rule |
|---|---|
| **First Interview** | Complete at least 1 mock interview |
| **5 Interviews** | Complete at least 5 mock interviews |
| **Improved Score** | Earn a strictly higher overall score on a later chronological interview than an earlier one |
| **Consistency Streak** | Complete interviews on 3 consecutive UTC calendar days |

---

## 4. Profile, GitHub contributions, and data privacy

Open **Profile** (`/profile`) from the navigation bar or Dashboard.

![Candidate profile](design/screens/swiss-profile.png)

- **Parsed Resume Profile:** Displays your summary, skills, experience, languages, education, projects, certifications, and achievements extracted from your latest uploaded resume.
- **Connected Accounts & GitHub Contributions:**
  - View linked **Google** status and click **Connect GitHub** to link your GitHub identity via OAuth.
  - Once linked, the **GitHub Contributions** card summarizes your verified, merged pull requests in active public repositories outside your own account (`GET /api/me/github`). The top 3 highlights are included automatically in your interviewer briefing so questions can reference your real open-source work.
- **Account Management & Data Privacy:**
  - **Download my data:** Exports a JSON archive (`my-data-export.json`) containing your profile, resumes, interview sessions, transcript turns, feedback, resume matches, and improvement plan.
  - **Delete Account:** Opens a confirmation modal requiring you to type `DELETE`. Confirming permanently removes your database records first, then your Supabase authentication identity. If removing the identity fails, your data stays deleted and an error asks you to try again; retrying finishes the deletion.

---

## 5. Resume Match (job-description fit check)

Click **Check how your resume fits a job** on the Dashboard to open **Resume Match** (`/resume-match`).

1. Confirm your latest uploaded resume is shown in the header (or upload one from the Dashboard first).
2. Paste a target job description (up to **4,000 characters**) and submit.
3. Review your **0–100 weighted fit score** across four weighted categories:
   - **Skills match** (40%)
   - **Experience relevance** (30%)
   - **Keyword coverage** (20%)
   - **Education and credentials** (10%)
4. Inspect **Matched Keywords**, **Missing Keywords**, **Strengths**, **Gaps**, and **Suggestions**, along with whether the analysis used **AI** or the **keywords** fallback. Up to the 20 newest match results are saved per user and can be viewed or deleted from the history list.

---

## 6. Configure and start an interview

Click **New interview** in the navigation bar (or **Start interview** on the Dashboard) to open `/new-interview`.

![Interview setup screen](design/screens/swiss-setup.png)

1. **Role (required):** Pick one of the three supported roles:
   - **Software Engineer** — focuses: *System design*, *Data structures and algorithms*, *Debugging*, *Frontend*, *Object-oriented programming*
   - **Data Analyst** — focuses: *SQL*, *Statistics*, *Data visualization*, *Product metrics*
   - **Backend Developer** — focuses: *API design*, *Databases*, *Caching*, *Reliability*, *Operating systems*, *Computer networks*
2. **Focus (optional):** Select one focus chip for the chosen role, or leave it open.
3. **Company and level (optional):** Enter a target company (up to 100 characters) and choose **Entry**, **Mid**, or **Senior**.
4. **Target job description (optional):** Paste up to **4,000 characters** from a posting so the interviewer and evaluator tailor questions and criteria to the role.
5. **Answering mode:**
   - **Voice:** Opens the **MicCheck** panel to pick your microphone device and verify live audio input before joining.
   - **Typed:** Read questions and type your answers with no microphone required.
6. Check the **Your interview** summary card (length is **15 min**, and your newest uploaded resume is linked automatically) and click **Start interview**.

---

## 7. Conduct the interview

You are redirected to `/interview/:sessionId`.

![Live interview room](design/screens/swiss-interview-room.png)

### Room features

- **15-minute countdown & phases:** The interviewer guides the conversation through three timed phases (warm-up, deep-dive, pressure-test) and receives an automatic wrap-up cue when **2 minutes remain**. Questions from your last 3 sessions in the same role are avoided automatically.
- **Voice mode (Gemini Live + fallbacks):**
  - Connects directly to **Gemini Live** over WebSocket using a single-use token minted by the API (your microphone audio goes straight to Google; no API keys reach the browser).
  - Supports **barge-in** (speaking while the AI talks immediately stops AI audio playback), **Mute/Unmute**, **Done Speaking**, and gentle encouragement prompts after **9 seconds of silence**.
  - Switching away to another browser tab pauses the microphone, the interviewer's audio and the silence prompts until you return, with a banner saying the interview is paused. The 15-minute countdown keeps running.
  - If the connection drops, the room attempts up to **3 automatic reconnects**. If Gemini Live is unavailable, it automatically falls back to browser speech (`SpeechRecognition` / `speechSynthesis` in Chrome and Edge) powered by `POST /api/sessions/:id/next-question`, or shows **Retry** / **Type instead**.
  - A collapsible **Type instead** accessibility box lets you submit typed text even during a voice session.
- **Typed mode:** Displays the interviewer's current question (with a replay option) and a text box to submit your answers sequentially.
- **Live Transcript:** Every finished turn (max **4,000 characters**) is saved sequentially on the server with server-authoritative timestamps and turn indices.
- **Ending the interview:** Click **End Interview** at any time (or let the 15-minute timer finish). The confirmation dialog lets you optionally record an early-end reason (*Finished early*, *Technical problem*, *Need to stop*, *Other*, or decline). Ending marks the session `ENDED` and queues grading in the background; if the end call fails due to a transient network error, click **Retry ending** without losing your transcript.

---

## 8. View results and feedback

After ending, you land on `/interview/:sessionId/feedback`.

![Results and feedback screen](design/screens/swiss-results.png)

- **Pending state:** While the background worker grades your transcript against the role and level rubric (timeout: 60 seconds), the page polls automatically every 3 seconds without needing a reload.
- **Summary stats & controls:** View **Questions Asked**, **Answers Given**, and **Duration**, download a **Markdown** copy (**Download Markdown**), toggle **Keep interview** / **Unkeep interview** (protects the session from the automatic 30-day purge), or **Delete interview**.
- **Evaluation details:**
  - **Overall Summary** and average score (`/5`)
  - **Rubric Evaluation** radar chart (plus an accessible screen-reader score table)
  - **Category Details** cards (score `1–5`, comment, **Strengths**, **To improve**, and a direct **quote** from your transcript)
  - **Per-Answer Feedback** breakdown for individual questions
  - Collapsible **Transcript** section
- **Failure & zero-answer handling:**
  - If you ended without answering any questions, a **No Answers Recorded** card appears instead of fake scores.
  - If grading fails due to an upstream error, your transcript remains intact and a **Try again** button lets you re-queue evaluation without re-interviewing.

---

## 9. History and progress analytics

Open **History** (`/history`) to review past sessions and longitudinal trends.

![Interview history screen](design/screens/swiss-history.png)

- **Performance Graph:** Plots your overall scores (`1–5`) chronologically across evaluated interviews.
- **Category-wise Trends:** Appears once you have **3 or more evaluated interviews**, showing per-category averages and improving/declining markers over recent sessions.
- **Session Cards:** Click any past session to reopen its feedback and transcript, or delete a session directly from the list using its delete button and confirmation dialog.

---

## 10. Improvement guide

Open **Guide** (`/guide`) for a personalized study plan generated from your recent interviews (`insights.refresh`).

![Improvement guide screen](design/screens/swiss-guide.png)

1. **Topic Weaknesses:** Displays scores (`1–5`) across 7 core CS subjects (**DBMS**, **OOP**, **OS**, **CN**, **DSA**, **SQL**, **System Design**), prioritizing weak topics scoring `≤ 3`.
2. **Improvement Roadmap:** Lists prioritized study actions with completion checkboxes (`PATCH /api/insights/progress`). Your checked progress is preserved when the guide refreshes after future graded interviews.
3. **Curated Learning Resources:** Links each action item to vetted documentation, tutorials, guides, or interactive references.

---

## 11. Owner dashboard (admins only)

Confirmed accounts whose email is listed in the API's `ADMIN_EMAILS` environment variable see an **Admin** link in the navigation bar (`/admin`). All other users receive a `404` response.

![Owner admin dashboard](design/screens/swiss-admin.png)

The dashboard displays total registered users, a 14-day daily interview chart, feedback ready vs. failed counts, and average scores by role.

---

## 12. Limits, data retention, and troubleshooting

### Built-in limits

| Area | Limit |
|---|---|
| Resume upload | PDF only (with selectable text), max `5 MB` |
| Turn text & job description | Max `4,000 characters` each (`Company`: `100` chars) |
| Interview duration | `15 minutes` |
| Automatic data retention | `ENDED` sessions with `Keep` off are purged automatically after `30 days` |
| Per-user rate limits (per hour, per API instance) | `5` voice tokens · `60` next-question requests · `5` resume analyses · `5` feedback retries |

### Troubleshooting

| Symptom | What to check |
|---|---|
| Email verification code or password reset email did not arrive | Check your Spam/Junk folder; on `/verify-email`, wait for the 60-second cooldown and click **Resend code**. |
| Sign-in does not persist after closing the browser | Enable **Stay signed in** on the Sign In form; leaving it unchecked intentionally uses `sessionStorage`. |
| Resume upload rejected (`400` or `413`) | Ensure the file is a text-selectable PDF (not a scanned image), under `5 MB`, and contains resume content rather than an unrelated document. |
| Resume shows **Basic parse** instead of **AI** | The Gemini API was unavailable or unconfigured during upload; the deterministic fallback parser extracted basic fields. Review `/profile` and re-upload later if needed. |
| Voice interview falls back to browser speech or fails to connect | Verify microphone permission in the browser, check **MicCheck** on `/new-interview`, wear headphones to avoid echo, or click **Type instead**. Browser speech fallback requires Chrome or Edge. |
| `429 Too Many Requests` error | You hit a per-user hourly limit (for example, 5 voice sessions or 5 resume uploads per hour on an API instance). Wait for the `Retry-After` interval shown or switch to typed mode if applicable. |
| Feedback stays **Preparing** or shows **Feedback Unavailable** | Wait up to 60 seconds for the background worker; if it fails, click **Try again** on the Results screen. On local dev, verify `GEMINI_API_KEY` is set in `apps/api/.env` and the worker is running. |
| `/admin` returns 404 | Confirm your account email is verified and included in `ADMIN_EMAILS` (locally in `apps/api/.env`, or via the GitHub `ADMIN_EMAILS` variable in production). |
| Local web app is blank or API calls return `401` | Verify `apps/web/.env.local` has valid `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_URL`, and that `apps/api/.env` has matching `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL`. |
