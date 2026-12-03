# Black-Box System Tests: Equivalence Classes & Boundary Values (`TS-6`)

> **Task ID:** TS-6 (Issue [#352](https://github.com/prayag-kachhia/AI-Interviewer/issues/352))  
> **Test Suites:** [`apps/api/src/__tests__/black-box.test.ts`](../../apps/api/src/__tests__/black-box.test.ts) (Supertest HTTP endpoints), [`apps/web/src/lib/blackBoxValidation.test.ts`](../../apps/web/src/lib/blackBoxValidation.test.ts) (client sign-up email & password checks)  
> **Codebase Baseline:** `main` (`fe2c460`); first written against `e8c7604` (see §2)

This document specifies black-box equivalence partitions and boundary value test cases (`min − 1`, `min`, nominal, `max`, `max + 1`) derived strictly from the functional requirements (`docs/requirements.md`), shared input specifications (`packages/contracts`), and endpoint contracts, together with actual execution results.

---

## 1. Input Partitions & Boundary Specifications

### 1.1 Sign-Up Email (`validateEmail` — Client Pre-Submit Gate for Supabase Auth)

| Partition / Boundary | Condition | Expected Result |
|---|---|---|
| Empty / whitespace (`min − 1`) | `""` or `"   "` | Rejected (`isValid = false`, `"Email address is required."`) |
| Minimal valid address (`min`) | 1-char local + `@` + 1-char label + 2-char TLD (`"a@b.cd"`) | Accepted (`isValid = true`) |
| Sub-minimum TLD (`TLD min − 1`) | 1-char TLD (`"a@b.c"`) or missing domain dot (`"user@localhost"`) | Rejected (`isValid = false`) |
| Max local-part (`max`) | Local part = `64` chars (`"a".repeat(64) + "@example.com"`) | Accepted (`isValid = true`) |
| Over max local-part (`max + 1`) | Local part = `65` chars (`"a".repeat(65) + "@example.com"`) | Rejected (`isValid = false`) |
| Max domain (`max`) | Domain part = `255` chars (valid dot-separated labels) | Accepted (`isValid = true`) |
| Over max domain (`max + 1`) | Domain part = `256` chars | Rejected (`isValid = false`) |
| Invalid syntax classes | Spaces, no `@`, multiple `@`, leading/trailing dot, `..` | Rejected (`isValid = false`) |

---

### 1.2 Sign-Up Password (`checkPasswordStrength` — Client Sign-Up Gate)

*(Requires 7 rules to reach `strength === "strong"` so sign-up enables: `≥ 8` chars, uppercase, lowercase, digit, special char, no email username token ≥ 3 chars, not a known common password.)*

| Partition / Boundary | Condition | Expected Result |
|---|---|---|
| Empty | `""` | Rejected (`strength = "weak"`) |
| Below minimum length (`min − 1`) | `7` chars even with mixed classes (`"Xk9#mP2"`) | Rejected (`strength = "weak"`) |
| Exact minimum length (`min`) | `8` chars meeting all 7 rules (`"Xk9#mP2q"`) | Accepted (`strength = "strong"`, score `7/7`) |
| Long valid password | `128` chars meeting all 7 rules | Accepted (`strength = "strong"`, score `7/7`) |
| Missing character class | Missing uppercase, lowercase, digit, or symbol (`≥ 8` chars) | Rejected (`strength = "fair"`, score `< 7`) |
| Weak / dictionary password | `"Password123!"` (in common password list) | Rejected (`strength = "fair"`) |
| Email username collision | Contains ≥ 3-char token from sign-up email (`"Prakriti99!"`) | Rejected (`strength = "fair"`) |

---

### 1.3 Resume File Type & 5 MB Limit (`POST /api/resume/analyze`)

| Partition / Boundary | Input | Expected Result |
|---|---|---|
| No file (`min − 1`) | Multipart request with no `resume` field | HTTP `400` (`No resume PDF uploaded`) |
| Non-PDF content (no `%PDF-` header) | `resume.txt` (`text/plain`), `cv.png` (`image/png`) | HTTP `400` (`Only PDF files are supported`) |
| Scanned / textless PDF (`0` extracted chars) | PDF returning empty/whitespace extracted text | HTTP `400` (`Could not extract text...`) |
| Non-resume PDF document | PDF containing invoice/menu (`looksLikeResume = false`) | HTTP `400` (`This doesn't look like a resume...`) |
| Valid PDF nominal | `cv.pdf` starting with `%PDF-` and holding resume text, sent as `application/pdf` or `application/x-pdf` | HTTP `200`, parsed `CandidateProfile` returned |
| Exact max size (`max`) | Valid PDF buffer of `5,242,880` bytes (`5 MiB`) | HTTP `200`, analyzed and stored |
| Over max size (`max + 1`) | PDF buffer of `5,242,881` bytes (`5 MiB + 1 B`) | HTTP `413` (`File too large. Maximum allowed size is 5 MB.`) |

*(Since FX-8 (#336) the server decides "is this a PDF" from the file's first bytes (`%PDF-`), not from the MIME type or file extension, so a `.txt` or `.png` is rejected for its content. Uploads are also limited to 5 per user per hour (HTTP `429`); the suite resets that limit before each case so it cannot mask the boundary results.)*

---

### 1.4 Job Description (`4,000` Characters: `POST /api/sessions` `jobContext` & `POST /api/resume/:id/matches` `jobDescription`)

| Endpoint & Partition | Boundary | Expected Result |
|---|---|---|
| `POST /sessions` omitted / whitespace | Optional (`undefined` or `"   "`) | HTTP `201`, stored as `null` |
| `POST /sessions` min (`1` char) | `"J"` | HTTP `201`, stored as `"J"` |
| `POST /sessions` exact max (`4,000` chars) | `"J".repeat(4000)` | HTTP `201`, `jobContext.length === 4000` |
| `POST /sessions` padded max | `"  " + "J".repeat(4000) + "  "` | HTTP `201` (trimmed to `4,000`) |
| `POST /sessions` over max (`4,001` chars) | `"J".repeat(4001)` (`max + 1`) | HTTP `400` (`Job description must not exceed 4,000 characters`) |
| `POST /resume/:id/matches` empty (`min − 1`) | `"   "` / `""` | HTTP `400` (`Job description is required`) |
| `POST /resume/:id/matches` valid min (`≥ 1`) | `"Node.js"` | HTTP `201` |
| `POST /resume/:id/matches` exact max (`4,000`) | `"R".repeat(4000)` | HTTP `201` |
| `POST /resume/:id/matches` over max (`4,001`) | `"R".repeat(4001)` (`max + 1`) | HTTP `400` (`must not exceed 4000 characters`) |

---

### 1.5 Company Name (`100` Characters: `POST /api/sessions` `company`)

| Partition / Boundary | Input | Expected Result |
|---|---|---|
| Omitted / whitespace | `undefined` or `"   "` | HTTP `201`, normalized to `null` |
| Minimum (`1` char) | `"X"` | HTTP `201`, stored as `"X"` |
| Exact max (`100` chars) | `"C".repeat(100)` | HTTP `201`, `company.length === 100` |
| Padded max | `"  " + "C".repeat(100) + "  "` | HTTP `201` (trimmed to `100`) |
| Over max (`101` chars, `max + 1`) | `"C".repeat(101)` | HTTP `400` |

---

### 1.6 Role, Focus, Level & Mode Choices (`POST /api/sessions`)

| Field | Valid Equivalence Classes | Invalid Equivalence Classes | Expected Invalid Result |
|---|---|---|---|
| `roleId` | `"software-engineer"`, `"data-analyst"`, `"backend-developer"` | `""` (`min − 1`), omitted, `"product-manager"` (unknown) | HTTP `400` |
| `focus` | Omitted, or a focus belonging to selected `roleId` (e.g., `"System design"`, `"SQL"`, `"Caching"`) | Cross-role focus (e.g., `"software-engineer"` + `"SQL"`), unknown string `"Quantum"`, `""` | HTTP `400` |
| `level` | Omitted, `"entry"`, `"mid"`, `"senior"` | `"principal"`, `""` | HTTP `400` |
| `mode` | Omitted (defaults to `"voice"`), `"voice"`, `"typed"` | `"video"`, `""` | HTTP `400` |

---

### 1.7 Turn Text (`4,000` Characters: `POST /api/sessions/:id/turns` `text`)

| Partition / Boundary | Input | Expected Result |
|---|---|---|
| Empty (`min − 1`) | `""` | HTTP `400` (`text is required`) |
| Whitespace-only | `"   \n\t  "` | HTTP `400` (`text is required`) |
| Minimum (`1` char) | `"A"` | HTTP `201` |
| Exact max (`4,000` chars) | `"T".repeat(4000)` | HTTP `201` |
| Padded max | `"  " + "T".repeat(4000) + "  "` | HTTP `201` (route trims before limit check) |
| Over max (`4,001` chars, `max + 1`) | `"T".repeat(4001)` | HTTP `400` (`Turn text exceeds maximum allowed length of 4000 characters`) |

---

### 1.8 Time Limit & Wrap-Up Threshold (`POST /api/sessions/:id/next-question` & `DR-02`)

*(Note: `POST /api/sessions` has no `timeLimitMin` field, so a client cannot change the duration; the server allows `15 min` by default (`SESSION_MAX_DURATION_MINUTES`) plus a `5 min` grace period (`SESSION_GRACE_PERIOD_MINUTES`) before it treats a session as expired, while `calculatePhaseTiming` is checked at the `15` and `45 min` ends of the `DR-02` range. `/next-question` switches into closing wrap-up mode when `remainingSeconds ≤ 120`.)*

| Partition / Boundary | Input | Expected Result |
|---|---|---|
| Zero remaining (`0 s` min) | `remainingSeconds = 0` | HTTP `200`, prompt enters closing wrap-up phase (`2 MINUTES OR LESS`) |
| Exact wrap-up ceiling (`120 s`) | `remainingSeconds = 120` | HTTP `200`, prompt enters closing wrap-up phase |
| Above wrap-up threshold (`121 s`) | `remainingSeconds = 121` | HTTP `200`, prompt uses standard follow-up phase |
| Briefing `15 min` default (`DR-02` min) | `calculatePhaseTiming(15)` | `{ warmUpMin: 3, deepDiveMin: 8, pressureTestMin: 4 }` (sum = 15) |
| Briefing `45 min` cap (`DR-02` max) | `calculatePhaseTiming(45)` | `{ warmUpMin: 9, deepDiveMin: 25, pressureTestMin: 11 }` (sum = 45) |

---

## 2. Executed Results Table

**Test Run Summary** (re-run on `main` at `fe2c460` with this suite added):
- `apps/api`: `npx vitest run src/__tests__/black-box.test.ts --maxWorkers=2` → **26 passed (26)**
- `apps/web`: `npx vitest run src/lib/blackBoxValidation.test.ts --maxWorkers=2` → **7 passed (7)**
- Full suites on the same tree: `apps/api` **943 passed, 26 skipped (969)**; `apps/web` **606 passed (606)**; `bun run typecheck` clean.
- Results table: **54 of 54** case IDs pass.

**Changes since the first run (`e8c7604`):** FX-8 (#336) merged, so BB-RES-09 now expects exactly HTTP `413` (the first run accepted `413` or the old unhandled `500`, and recorded a `500` fail). The test's mocks were also brought up to date: the real `%PDF-` check now runs, the upload rate limit is reset between cases, and the fake transaction supports the session row lock that turn writes use. No other expected value changed.

| Case ID | Input | Expected | Actual | Result |
|---|---|---|---|---|
| **BB-EML-01** | `validateEmail("")` & `"   "` (`min − 1`) | Rejected (`isValid: false`) | `isValid: false` (`Email address is required.`) | **Pass** |
| **BB-EML-02** | `validateEmail("a@b.cd")` (`min`) | Accepted (`isValid: true`) | `isValid: true` | **Pass** |
| **BB-EML-03** | `validateEmail("a@b.c")` (1-char TLD) | Rejected (`isValid: false`) | `isValid: false` | **Pass** |
| **BB-EML-04** | Local part = `64` chars (`max`) | Accepted (`isValid: true`) | `isValid: true` | **Pass** |
| **BB-EML-05** | Local part = `65` chars (`max + 1`) | Rejected (`isValid: false`) | `isValid: false` (`cannot exceed 64 characters`) | **Pass** |
| **BB-EML-06** | Domain part = `255` chars (`max`) | Accepted (`isValid: true`) | `isValid: true` | **Pass** |
| **BB-EML-07** | Domain part = `256` chars (`max + 1`) | Rejected (`isValid: false`) | `isValid: false` (`cannot exceed 255 characters`) | **Pass** |
| **BB-PWD-01** | Password `7` chars `"Xk9#mP2"` (`min − 1`) | Rejected (`strength: weak`) | `strength: "weak"` | **Pass** |
| **BB-PWD-02** | Password `8` chars `"Xk9#mP2q"` (`min`, all 7 rules) | Accepted (`strength: strong`, 7/7) | `strength: "strong"`, `score: 7` | **Pass** |
| **BB-PWD-03** | Password `128` chars (all 7 rules) | Accepted (`strength: strong`, 7/7) | `strength: "strong"`, `score: 7` | **Pass** |
| **BB-PWD-04** | Common (`"Password123!"`) / contains email (`"Prakriti99!"`) | Rejected (`strength !== strong`) | `strength: "fair"` | **Pass** |
| **BB-RES-01** | `POST /api/resume/analyze` with no file | HTTP `400` | HTTP `400` (`No resume PDF uploaded`) | **Pass** |
| **BB-RES-02** | Non-PDF upload `resume.txt` (`text/plain`) | HTTP `400` | HTTP `400` (`Only PDF files are supported`) | **Pass** |
| **BB-RES-03** | Non-PDF upload `cv.png` (`image/png`) | HTTP `400` | HTTP `400` (`Only PDF files are supported`) | **Pass** |
| **BB-RES-04** | Empty/scanned PDF (`0` extracted chars) | HTTP `400` | HTTP `400` (`Could not extract text...`) | **Pass** |
| **BB-RES-05** | Non-resume PDF (invoice text) | HTTP `400` | HTTP `400` (`doesn't look like a resume`) | **Pass** |
| **BB-RES-06** | Valid PDF (`application/pdf`) | HTTP `200` | HTTP `200` (`success: true`) | **Pass** |
| **BB-RES-07** | Valid PDF (`application/x-pdf`) | HTTP `200` | HTTP `200` (`success: true`) | **Pass** |
| **BB-RES-08** | PDF exact `5,242,880` bytes (`5 MiB`, `max`) | HTTP `200` | HTTP `200` (`success: true`) | **Pass** |
| **BB-RES-09** | PDF `5,242,881` bytes (`5 MiB + 1 B`, `max + 1`) | HTTP `413` Payload Too Large | HTTP `413` (`File too large. Maximum allowed size is 5 MB.`); was `500` before [#336 / FX-8](https://github.com/prayag-kachhia/AI-Interviewer/issues/336) | **Pass** |
| **BB-JD-01** | `POST /sessions` omitted `jobContext` | HTTP `201`, `null` | HTTP `201`, `jobContext: null` | **Pass** |
| **BB-JD-02** | `POST /sessions` whitespace-only `jobContext` | HTTP `201`, `null` | HTTP `201`, `jobContext: null` | **Pass** |
| **BB-JD-03** | `POST /sessions` `jobContext` `1` char (`min`) | HTTP `201` | HTTP `201`, stored `"J"` | **Pass** |
| **BB-JD-04** | `POST /sessions` `jobContext` `4,000` chars (`max`) | HTTP `201` | HTTP `201`, length `4000` | **Pass** |
| **BB-JD-05** | `POST /sessions` `jobContext` `4,001` chars (`max + 1`) | HTTP `400` | HTTP `400` (`must not exceed 4,000 characters`) | **Pass** |
| **BB-JD-06** | `POST /sessions` padded `4,000`-char `jobContext` | HTTP `201` (trimmed to `4,000`) | HTTP `201`, length `4000` | **Pass** |
| **BB-JD-07** | `POST /resume/:id/matches` whitespace JD (`min − 1`) | HTTP `400` | HTTP `400` | **Pass** |
| **BB-JD-08** | `POST /resume/:id/matches` valid min JD (`"Node.js"`) | HTTP `201` | HTTP `201` | **Pass** |
| **BB-JD-09** | `POST /resume/:id/matches` `4,000`-char JD (`max`) | HTTP `201` | HTTP `201` | **Pass** |
| **BB-JD-10** | `POST /resume/:id/matches` `4,001`-char JD (`max + 1`) | HTTP `400` | HTTP `400` (`must not exceed 4000 characters`) | **Pass** |
| **BB-CMP-01** | `POST /sessions` whitespace `company` | HTTP `201`, `null` | HTTP `201`, `company: null` | **Pass** |
| **BB-CMP-02** | `POST /sessions` `1`-char `company` (`min`) | HTTP `201` | HTTP `201`, `"X"` | **Pass** |
| **BB-CMP-03** | `POST /sessions` `100`-char `company` (`max`) | HTTP `201` | HTTP `201`, length `100` | **Pass** |
| **BB-CMP-04** | `POST /sessions` `101`-char `company` (`max + 1`) | HTTP `400` | HTTP `400` | **Pass** |
| **BB-CMP-05** | `POST /sessions` padded `100`-char `company` | HTTP `201` (trimmed to `100`) | HTTP `201`, length `100` | **Pass** |
| **BB-CHO-01** | Valid `roleId`: `software-engineer`, `data-analyst`, `backend-developer` | HTTP `201` each | HTTP `201` each | **Pass** |
| **BB-CHO-02** | Empty `roleId: ""` (`min − 1`) | HTTP `400` | HTTP `400` | **Pass** |
| **BB-CHO-03** | Unknown `roleId: "product-manager"` | HTTP `400` | HTTP `400` | **Pass** |
| **BB-CHO-04** | Matching `roleId` + `focus` pairs | HTTP `201` | HTTP `201` | **Pass** |
| **BB-CHO-05** | Cross-role focus (`software-engineer` + `SQL`) & `"Quantum"` | HTTP `400` | HTTP `400` | **Pass** |
| **BB-CHO-06** | Valid `level`: `entry`, `mid`, `senior` | HTTP `201` | HTTP `201` | **Pass** |
| **BB-CHO-07** | Invalid `level: "principal"` | HTTP `400` | HTTP `400` | **Pass** |
| **BB-CHO-08** | Valid `mode`: omitted (defaults `"voice"`), `"voice"`, `"typed"` | HTTP `201` | HTTP `201` with expected `mode` | **Pass** |
| **BB-CHO-09** | Invalid `mode: "video"` | HTTP `400` | HTTP `400` | **Pass** |
| **BB-TRN-01** | `POST /turns` empty string `""` (`min − 1`) | HTTP `400` | HTTP `400` (`text is required`) | **Pass** |
| **BB-TRN-02** | `POST /turns` whitespace `"   \n\t  "` | HTTP `400` | HTTP `400` (`text is required`) | **Pass** |
| **BB-TRN-03** | `POST /turns` `1`-char text (`min`) | HTTP `201` | HTTP `201` | **Pass** |
| **BB-TRN-04** | `POST /turns` `4,000`-char text (`max`) | HTTP `201` | HTTP `201` | **Pass** |
| **BB-TRN-05** | `POST /turns` `4,001`-char text (`max + 1`) | HTTP `400` | HTTP `400` (`4000 characters`) | **Pass** |
| **BB-TRN-06** | `POST /turns` padded `4,000`-char text | HTTP `201` (trimmed) | HTTP `201` | **Pass** |
| **BB-TIM-01** | `POST /next-question` `remainingSeconds: 120` (wrap-up max) | HTTP `200`, closing wrap-up cue | HTTP `200`, closing cue present | **Pass** |
| **BB-TIM-02** | `POST /next-question` `remainingSeconds: 0` (floor) | HTTP `200`, closing wrap-up cue | HTTP `200`, closing cue present | **Pass** |
| **BB-TIM-03** | `POST /next-question` `remainingSeconds: 121` (`wrap-up + 1`) | HTTP `200`, normal follow-up cue | HTTP `200`, no closing cue | **Pass** |
| **BB-TIM-04** | `calculatePhaseTiming(15)` & `(45)` (`DR-02` min/max) | `3/8/4` and `9/25/11` mins | `{3,8,4}` & `{9,25,11}` | **Pass** |
