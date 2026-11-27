# 404-Found-Us — University Schedule Management System

A centralized web platform that helps **students, advisors, coordinators and administrators** at the German University in Cairo (GUC) set up advising students' schedules, and moves the advising work that is usually done on paper (course selection, scheduling preferences, slot changes, schedule swaps, extra-hours requests, graduation plans, approvals, transcripts) into one system.

Built for **Advanced Computer Lab (CSEN 704), Winter 2026**.

---

## Motivation

Advising at the GUC is mostly manual: students who fall behind their standard study plan ("advising students") meet their advisors, agree on courses and tutorial/lab slots on paper, and coordinators then have to collect, check and approve every schedule by hand. Normal students who want a different group have to find someone to swap with on their own.

We built this system to:

- give every advising student one place to share their scheduling preferences, review their schedule once it is ready and ask for slot changes before the advising deadline;
- let advisors build and validate schedules against real course offerings, capacities and clashes instead of spreadsheets, then process the final version;
- give coordinators a live view of the pending work for every advisor and student;
- give administrators control over terms, deadlines, courses and offerings;
- remove the paperwork, and the mistakes that come with it.

---

## Build Status

**Sprint 2 is complete.** The `main` branch builds and runs, and the backend test suite runs with `npm test -w backend`.

**Known issues / not finished yet** (there is no such thing as a perfect project):

- **Whole-schedule swap deadline:** the swap page uses the swap deadline of the term the student's assigned schedule template belongs to, and only falls back to the active term's deadline when that term has none. If a student's template or processed schedule is from an older term (as with seeded data), the page shows a passed deadline and blocks swap requests, even though the active term's swap deadline is still open.
- **`blockingStep`** for advising students is calculated for the advisor's student overview, but the Student Directory still shows the stored value, which only the seed data sets.
- **Term delete** on the Term Management page is on hold until confirmed by our TA; term search is available.
- **Leftover student routes:** `POST /schedules/me/accept` and `POST /schedules/me/change-request` are still in the backend even though the app no longer has Accept or Send back buttons; `accept` still lets a student mark their own schedule *Processed* through the API.
- **Time-dependent test:** the slot-change test *"filters by status, Advisor, course and submission date"* builds today's date in UTC, so it fails when run between 00:00 and 02:00 Cairo time.
- **Lint:** the frontend still has 4 `react-hooks/set-state-in-effect` errors in older data-loading code.
- **Dependencies:** `npm install` reports 16 known vulnerabilities (11 moderate, 5 high) that have not been reviewed yet.
- Emails (password reset OTP, advising deadline reminders) only send when SMTP is configured.
- Google Calendar sync only works when the Google OAuth variables are configured.
- There are no automated frontend tests; the frontend is checked with `tsc` and ESLint only.

---

## Code Style

- **Language:** TypeScript everywhere (backend, frontend and the `shared` package).
- **Linting / formatting:** ESLint (`typescript-eslint`) and Prettier, 4-space indentation, double quotes, semicolons, trailing commas and a 100-character line width (`.prettierrc.json` in `backend/` and `frontend/`).
  ```bash
  npm run lint -w backend       # ESLint (backend)
  npm run format -w backend     # Prettier (backend)
  npm run lint -w frontend      # ESLint (frontend)
  npm run format -w frontend    # Prettier (frontend)
  ```
- **Naming conventions:**
  - `camelCase` for variables and functions (`checkDeadline`, `isExactCourseSetMatch`)
  - `PascalCase` for React components, Mongoose models and types (`SchedulePage`, `StudentSchedule`, `IStudentSchedule`)
  - `UPPER_SNAKE_CASE` for constants (`OTP_TTL_MS`, `UNIVERSITY_TIME_ZONE`)
  - Route files are named `<feature>.route.ts`, models are named after the model (`AcademicTerm.ts`), tests are `<file>.test.ts` next to the file they test
- **Structure:** the backend is split into feature modules (`backend/src/modules/<feature>/`), each holding its model, route, helpers and tests. The frontend has one page per route in `pages/`, reusable UI in `components/`, one typed API file per backend resource in `api/`, and shared logic in `hooks/`, `context/` and `utils/`.
- **Validation:** request bodies are validated with Zod schemas; schemas used by both sides live in the `shared` workspace package (`shared/src/schemas/`).
- **Comments** reference the requirement number they implement (e.g. `// Req 121: ...`).
- **Git:** one branch per feature, merged through Pull Requests (no rebasing / force pushing).

---

## Screenshots

More than 160 screenshots of every page, sorted by role, are in [`website-screenshots-so-far/`](website-screenshots-so-far).

| | |
|---|---|
| ![Login](website-screenshots-so-far/public/login.jpg) <br> **Login page** | ![Academic history](website-screenshots-so-far/advising-student/academic-history.jpg) <br> **Advising student — academic history** |
| ![Slot-change request approved](website-screenshots-so-far/advising-student/slot-change-approved.jpg) <br> **Advising student — an approved slot-change request with the advisor's response** | ![Slot-change review](website-screenshots-so-far/advisor/slot-change-review--6b0801b0e45e9ef160a83b8a.jpg) <br> **Advisor — reviewing a slot-change request on the student's timetable** |
| ![Pending work](website-screenshots-so-far/coordinator/pending-work.jpg) <br> **Coordinator — pending work dashboard** | ![Schedule history](website-screenshots-so-far/administrator/schedule-history.jpg) <br> **Administrator — schedule processing and reopening history** |
| ![Term management](website-screenshots-so-far/administrator/academicterm.jpg) <br> **Administrator — academic term management** | ![Whole-schedule swap](website-screenshots-so-far/normal-student/group-swap-options.jpg) <br> **Normal student — whole-schedule swap** |

---

## Tech/Framework Used

**MERN stack:**

| Layer | Technology |
|---|---|
| Database | **MongoDB** (Atlas) with **Mongoose 9** |
| Backend | **Express 5** on **Node.js** (≥ 20) |
| Frontend | **React 19** with **Vite 8** |
| Runtime | **Node.js** |

**Also used:**

- **TypeScript 6** in all packages, with npm workspaces (`backend`, `frontend`, `shared`)
- **Mantine 9** UI components, **@mantine/hooks** and **@mantine/notifications** for toast messages, **Tabler Icons**, and the Urbanist font (**@fontsource/urbanist**)
- **React Router 8**
- **Zod 4** for request and environment validation (schemas shared between frontend and backend)
- **express-session** + **connect-mongo** for cookie-based sessions; **bcrypt** for password hashing
- **Helmet**, **CORS** and **Morgan** for security headers and logging
- **Nodemailer** for emails: password-reset OTPs, advising deadline reminders, advisor added/removed emails and probation warnings
- **PDFKit** for PDFs on the backend: transcripts, payment receipts and the schedule-history export; the printable schedule PDF is built in the browser by our own code (`frontend/src/utils/timetablePdf.ts`)
- **Paymob** payment gateway for paying extra credit hours by card, called directly over HTTPS with HMAC-verified callbacks
- **Multer** + **csv-parse** for CSV course import
- **Google Calendar API** (OAuth) for calendar sync, called directly over HTTPS; tokens are encrypted with Node's built-in `crypto`
- **Vitest** + **Supertest** + **mongodb-memory-server** for backend tests
- **ESLint** + **Prettier**, **tsx**, **concurrently**

---

## Features

All 128 requirements of Sprint 1 and Sprint 2 are implemented. The requirement number of each feature is shown in brackets.

### All users
- Log in with GUC email and password, and log out (Req 1, 3)
- Reset a forgotten password with a one-time password sent to the GUC email (Req 2)
- View my profile information for my role (Req 4)
- View in-app notifications and mark them as read (Req 5)
- A role-based home page and a collapsible sidebar menu grouped by area of work

### Normal Student
- View my weekly schedule with course codes, names, and lecture, tutorial and lab times and locations (Req 31)
- View my registered courses, their credit hours and my total, and open a course to see its lecture, tutorial and lab details (Req 32, 33)
- Download or print my processed schedule (Req 49)
- **Whole-schedule swaps:**
  - view eligible destination groups with their complete weekly schedules (Req 34)
  - submit a swap request for one or more desired groups before the deadline (Req 35)
  - view open swap requests I am eligible to complete, and complete one to move into the requester's group (Req 36, 37)
  - view my submitted or completed swap requests and their statuses, and withdraw an open one (Req 38, 39)
- Connect a calendar with OAuth and sync my processed schedule (Req 116)
- Notifications about open or completed swaps and schedule processing (Req 117)

### Advising Student
- View my assigned advisor's name and GUC email (Req 15)
- View my weekly schedule, registered courses and course details, and download or print the processed schedule (Req 31–33, 49)
- **My schedule** shows the advising steps (preferences, advisor's draft, review, processed) and the deadline, with tabs for Schedule, Courses, Slot changes and Preferences
- **Scheduling preferences:** submit or update preferred and avoided days, desired days off, preferred and avoided time ranges, preferred groups, a priority ranking and a note before the advising deadline (Req 57)
- **Slot changes:** pick a lecture, tutorial or lab on the timetable and request a change with an optional preference note (Req 40); view my requests, their statuses and the advisor's response (Req 41); withdraw a pending request (Req 42)
- **Academic history:** completed courses with grades, current courses and remaining courses, plus failed courses (Req 54)
- **Transcript:** choose an attended academic year and view each term including makeup exams; download it as a PDF (Req 55, 56)
- **Wallet:** view my balance and transaction history (Req 89)
- **Extra-hours payments:**
  - view an approved extra-hours request with its courses, credit hours, price per hour and totals (Req 88)
  - pay now or add the amount to my next installment (Req 90, 92)
  - pay now from my wallet or by card through Paymob (Req 91), and retry a failed or cancelled card payment (Req 93)
  - download a payment receipt or a deferred-payment confirmation (Req 94)
  - view the request's status history and my payment and deferred-charge history (Req 95, 97)
- View my accepted graduation plan and the status of exit-exam requests submitted for me (Req 114, 115)
- Connect a calendar with OAuth and sync my processed schedule (Req 116)
- Notifications about schedule review, slot-change decisions, processing or reopening, extra hours, payments and refunds (Req 117), and a warning email after two consecutive semesters on probation (Req 118)

### Advisor
- **Advising students:** view, search and filter them by advisor, major, advising reason, schedule status and pending-request type, and open a student (Req 50–53)
- View a student's academic history, transcript (with PDF) and scheduling preferences (Req 54–56, 58)
- View a student's advising reason, credit-hour allowance, schedule status and bachelor-project eligibility (Req 59)
- **Build the advising schedule:**
  - create an open draft and select the mandatory courses; failed and unattended courses are shown as mandatory-course candidates (Req 61–63)
  - request the removal of a mandatory course with a reason (Req 64)
  - view other eligible courses, and add or remove non-mandatory courses (Req 70–72)
  - add the bachelor project for Winter or Spring when the student is eligible (Req 60)
  - see selected, allowed, extra and remaining credit hours, and save an unfinished draft (Req 73, 74)
  - view a course's lecture, tutorial and lab slots with remaining capacity, and assign, change or remove a slot (Req 75–78)
  - view all validation issues, mark the schedule *Ready for Student Review*, process it, and reopen a processed schedule with a reason (Req 79–82)
- **Slot-change requests:** list, search, filter and open them (Req 43–46), compare the current slot with alternatives, seats and clashes (Req 47), and approve or reject with an optional note (Req 48)
- **Extra hours:** request extra credit hours for courses (Req 83), withdraw a request before approval (Req 96), and view its status history (Req 95)
- **Graduation plans:** create, update, delete, save as a private draft and submit a plan (Req 103–107), and view submitted plans (Req 110)
- **Exit exams:** request an exit exam for a student with one remaining failed course that cannot be repeated (Req 108)
- Email when added to or removed from the advising system (Req 13), and notifications when assigned a student or when a student submits or withdraws a slot-change request (Req 119)
- Reminders before the advising deadline for schedules that are still open (Req 121)

### Coordinator
- **Student directory:** view all students with their workflow status, search, filter and open a student's details (Req 6–9)
- **Advisors:** add an advisor or remove one from the advising system by GUC email (Req 11, 12), and assign or reassign advisors to advising students (Req 14)
- **Schedule templates:** create and update standard schedule templates by major, semester and study group, and assign normal students to a group (Req 28–30)
- Everything the Advisor can do with an advising student's schedule and slot-change requests (Req 43–48, 54–56, 58–63, 70–82)
- **Mandatory-course removal requests:** list, search, filter, open, and approve or reject with a note (Req 65–69)
- **Extra-hours requests:** view, search and filter them, and approve or reject with a note (Req 84–87)
- **Financial records:** list, search, filter and open them, refund a paid charge or cancel a deferred one, and export them (Req 98–102, 127)
- **Graduation plans:** view, filter and search submitted plans, and accept or reject them with a note (Req 110–113); approve or reject exit-exam requests (Req 109)
- **Pending-work dashboard** with every student's workflow status, blocking step and requests awaiting action (Req 122)
- **Schedule history:** view the recorded processing and reopening actions, filter by action and date, search by student or staff, and export it (Req 123–126)
- Notifications for submitted graduation plans and new exit-exam, removal and extra-hours requests (Req 120), and advising deadline reminders (Req 121)

### Administrator
- **Users:** activate or deactivate accounts (Req 10), and view, search, filter and open students in the student directory (Req 6–9)
- **Academic terms:** create and update terms with their registration and advising-season dates (Req 16, 17)
- **Course catalogue:** create, view, update and delete courses (Req 18–21), and import courses from a CSV file (Req 128)
- **Course offerings:** create offerings with lecture, tutorial and lab slots, view, update and delete them or their slots, and publish or unpublish them (Req 22, 23, 25–27); duplicate offerings from a previous term (Req 24)
- View an advising student's advising reason, credit-hour allowance, schedule status and bachelor eligibility (Req 59)
- **Financial records** (Req 98–102, 127) and **schedule history** (Req 123–126), as for the Coordinator

---

## Code Examples

**1. Login with a session (`backend/src/modules/auth/auth.route.ts`)**
```ts
authRouter.post("/login", validate({ body: loginSchema }), async (req, res, next) => {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");
    if (!user || !(await verifySecret(password, user.password))) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
    }

    if (!user.isActive) {
        res.status(403).json({ error: "Account is inactive" });
        return;
    }

    req.session.regenerate((err) => {
        if (err) return next(err);
        req.session.userId = user._id.toString();
        req.session.save((saveErr) => {
            if (saveErr) return next(saveErr);
            res.json({
                message: "Logged in",
                user: { id: user._id, fullName: user.fullName, email: user.email, role: user.role },
            });
        });
    });
});
```

**2. Role-based access middleware (`backend/src/middleware/requireRole.ts`)**
```ts
export function requireRole(...roles: UserRole[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
        if (!req.user || !roles.includes(req.user.role)) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        next();
    };
}
```

**3. Deadline check in university time (`backend/src/modules/terms/term.utils.ts`)**
```ts
export async function checkDeadline(user: UserDocument): Promise<void> {
    if (!isStudentRole(user.role)) return; // Administrator, Coordinator, Advisor bypass

    const term = await getActiveTerm();
    if (!term) throw new DeadlineExceededError("No active term; this action is currently unavailable");

    const isNormal = user.role === "Normal Student";
    const deadline = isNormal ? term.swapDeadline : term.advisingDeadline;

    if (!isBeforeDeadline(deadline)) {
        throw new DeadlineExceededError(
            isNormal
                ? "The schedule swap deadline has passed for normal students"
                : "The advising deadline has passed"
        );
    }
}
```

**4. Whole-schedule swap eligibility (`backend/src/modules/swaps/swapEligibility.ts`)**
```ts
export function isExactCourseSetMatch(
    studentCodes: readonly string[],
    groupCodes: readonly string[],
): boolean {
    const student = normaliseCourseCodes(studentCodes);
    const group = normaliseCourseCodes(groupCodes);

    // Different cardinality can never be the same set.
    if (student.length !== group.length) return false;

    // Same cardinality + no missing code => no extra code either.
    const groupSet = new Set(group);
    return student.every((code) => groupSet.has(code));
}
```

**5. Advisor or Coordinator processes an advising schedule (`backend/src/modules/advising_schedule/advisingSchedule.route.ts`)**
```ts
export async function processAdvisingSchedule(
    studentNumber: string,
    actor: UserDocument,
    termId: mongoose.Types.ObjectId,
) {
    if (actor.role !== "Advisor" && actor.role !== "Coordinator") {
        throw new AdvisingSlotError("Forbidden", 403);
    }

    const dbSession = await mongoose.startSession();
    try {
        await dbSession.withTransaction(async () => {
            // ... load the student, the active term and the schedule under review ...

            const pendingSlotChange = await SlotChangeRequest.exists({
                scheduleId: studentSchedule._id,
                status: "pending",
            }).session(dbSession);
            if (pendingSlotChange) {
                throw new AdvisingSlotError(
                    "Resolve all pending slot-change requests before processing",
                );
            }

            const approvalOrPaymentBlocker =
                await findUnresolvedApprovalOrPaymentBlocker(student, dbSession);
            if (approvalOrPaymentBlocker) {
                throw new AdvisingSlotError(approvalOrPaymentBlocker);
            }

            // ... mark the schedule Processed and record it in the schedule history ...
        });
    } finally {
        await dbSession.endSession();
    }
}
```

**6. Typed API client on the frontend (`frontend/src/api/client.ts`)**
```ts
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timeout = options.timeoutMs
        ? window.setTimeout(() => controller.abort(), options.timeoutMs)
        : undefined;

    let res: Response;
    try {
        res = await fetch(`${API_BASE_URL}${path}`, {
            method: options.method ?? "GET",
            credentials: "include",
            headers:
                options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
            signal: controller.signal,
        });
    } catch (error) {
        if (controller.signal.aborted) {
            throw new ApiError(408, "The request timed out. Please try again.");
        }
        throw error;
    } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
    }

    const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
        if (res.status === 401) {
            window.dispatchEvent(new Event("auth:unauthenticated"));
        }
        const message =
            isRecord(data) && typeof data.error === "string"
                ? data.error
                : `Request failed with status ${res.status}`;
        const issues =
            isRecord(data) && Array.isArray(data.issues) ? (data.issues as ApiIssue[]) : undefined;
        const code = isRecord(data) && typeof data.code === "string" ? data.code : undefined;
        throw new ApiError(res.status, message, issues, code);
    }

    return data as T;
}
```

---

## Installation

**Requirements**

- [Node.js](https://nodejs.org/) 20 or newer (comes with npm)
- A [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (a replica set is needed for transactions)
- [Git](https://git-scm.com/)
- Optional: an SMTP account (e.g. a Gmail app password) for emails, and a Google Cloud OAuth client for calendar sync

**Steps**

```bash
# 1. Clone the repository
git clone https://github.com/Advanced-Computer-Lab-2026/404-Found-Us.git
cd 404-Found-Us

# 2. Install all workspaces (backend, frontend, shared)
npm install

# 3. Create the backend environment file and fill it in
cp backend/.env.example backend/.env
#    required: MONGODB_URI, SESSION_SECRET
#    optional: PORT (default 5001), SMTP_*, MAIL_TEST_DOMAIN, MAIL_TEST_TO,
#              GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI,
#              CALENDAR_TOKEN_KEY, CLIENT_URL

# 4. Seed the database with test data
npm run seed -w backend

# 5. Run backend and frontend together
npm run dev
```

The frontend runs on `http://localhost:5173` and the API on `http://localhost:5001/api` (or the `PORT` set in `backend/.env`). No frontend `.env` is needed: the frontend calls `/api`, and Vite's dev server forwards those calls to the backend port from `backend/.env`.

The backend also has extra data scripts, run with `npm run <script> -w backend`:

- `seed:eval`, `seed:eval-final` and `seed:standings` load other test data sets (same password as the seeded accounts in **How to Use**);
- `reset:payments` resets extra-hours payments;
- `revert -- <requirement|all>` resets the demo accounts and records of one requirement (95, 103, 114, 115, 118, 119 or 121) so it can be demonstrated again.

---

## How to Use

1. Open `http://localhost:5173` and log in with one of the seeded accounts (password `Password123!`):

   | Role | Email |
   |---|---|
   | Administrator | `admin@guc.edu.eg` |
   | Coordinator | `coordinator@guc.edu.eg` |
   | Advisor | `advisor1@guc.edu.eg` |
   | Advising Student | `advising1@student.guc.edu.eg` |
   | Normal Student | `normal1@student.guc.edu.eg` |

   In development, double-clicking the lock icon on the login page opens a list of these accounts.
2. **Administrator:** create the academic term and set its deadlines, add courses and course offerings, and publish them.
3. **Coordinator:** add advisors, assign them to advising students and publish schedule templates.
4. **Advising student:** submit scheduling preferences before the advising deadline (*My schedule → Preferences*).
5. **Advisor:** open an advising student, build and validate their schedule, then mark it *Ready for Student Review*.
6. **Advising student:** review the schedule and, if needed, pick a class on the timetable to request a slot change.
7. **Advisor or Coordinator:** approve or reject the slot-change requests, then process the schedule once no request is pending (a processed schedule can be reopened with a reason).
8. **Normal student:** view the schedule and request a whole-schedule swap before the swap deadline.

---

## API References

Base URL: `http://localhost:5001/api` (or the `PORT` set in `backend/.env`). All routes except login and forgot-password need the session cookie from `/auth/login`.

| Method | Route | Who | Description |
|---|---|---|---|
| POST | `/auth/login` | Public | Log in. Body: `{ email, password }`. Returns the user and sets the `sid` cookie |
| POST | `/auth/logout` | Logged in | Log out and clear the session |
| POST | `/auth/forgot-password/request` | Public | Send a 6-digit OTP to the email. Body: `{ email }` |
| POST | `/auth/forgot-password/verify` | Public | Reset the password. Body: `{ email, otp, newPassword }` |
| GET | `/profile/me` | Logged in | Current user's profile |
| GET | `/academicterm` | Logged in | List terms; `?active=true` returns the active term |
| POST | `/academicterm` | Administrator | Create a term (dates, advising and swap deadlines) |
| PUT | `/academicterm/:termId` | Administrator | Update a term |
| GET | `/courses` | Logged in | List courses in the catalogue |
| POST | `/courses` | Administrator | Create a course |
| GET | `/course-offerings` | Logged in | List course offerings and their slots |
| PATCH | `/course-offerings/:id/publish` | Administrator | Publish an offering |
| GET | `/schedules/me` | Student | My weekly schedule |
| GET | `/schedules/me/preferences` | Advising Student | My scheduling preferences and the advising deadline |
| PUT | `/schedules/me/preferences` | Advising Student | Submit or update my scheduling preferences |
| GET | `/schedules/students/:studentId` | Advisor / Coordinator | A student's schedule |
| PATCH | `/advising-schedules/:studentId/ready-for-review` | Advisor / Coordinator | Validate and release the draft to the student |
| PATCH | `/advising-schedules/:studentId/process` | Advisor / Coordinator | Process the schedule (blocked while a slot change or approval is pending) |
| PATCH | `/advising-schedules/:studentId/reopen` | Advisor / Coordinator | Reopen a processed schedule. A reason is required |
| GET | `/advising-schedules/schedule-history` | Coordinator / Administrator | History of processed and reopened schedules (`/export` for a PDF) |
| POST | `/slot-changes` | Advising Student | Request a slot change. Body: `{ courseCode, sessionType, day, startTime, note? }` |
| GET | `/slot-changes/me` | Advising Student | My slot-change requests and their responses |
| PATCH | `/slot-changes/:id/withdraw` | Advising Student | Withdraw a pending request |
| GET | `/slot-changes` | Advisor / Coordinator | List, search and filter slot-change requests |
| GET | `/slot-changes/:id/alternatives` | Advisor / Coordinator | Compare the current slot with alternatives (seats left, clashes) |
| PATCH | `/slot-changes/:id/:decision` | Advisor / Coordinator | Approve or reject a slot-change request |
| GET | `/advisors/advising-students/:studentId/academic-history` | Advising Student (own) / Advisor / Coordinator | Completed, current, remaining and failed courses |
| GET | `/advisors/advising-students/:studentId/transcript` | Advising Student (own) / Advisor / Coordinator | Transcript for an academic year (`/transcript/pdf` to download) |
| GET | `/swaps/whole-schedule/groups` | Normal Student | Eligible destination groups |
| POST | `/swaps/whole-schedule/requests` | Normal Student | Create a whole-schedule swap request |
| POST | `/swaps/whole-schedule/requests/:requestId/complete` | Normal Student | Complete an open swap request from another student |
| GET | `/advisors/advising-students` | Advisor | My assigned advising students |
| POST | `/advisors/assign` | Coordinator | Assign an advisor to students |
| GET | `/notifications` | Logged in | My notifications |
| PATCH | `/notifications/:id/read` | Logged in | Mark a notification as read |
| GET | `/wallet` | Student | Wallet balance and transactions |

**Example:**
```http
POST /api/auth/login
Content-Type: application/json

{ "email": "advisor1@guc.edu.eg", "password": "Password123!" }
```
```json
{
  "message": "Logged in",
  "user": { "id": "665f...", "fullName": "...", "email": "advisor1@guc.edu.eg", "role": "Advisor" }
}
```

---

## Tests

Backend tests use **Vitest** with **Supertest**, against an in-memory MongoDB replica set (`mongodb-memory-server`, needed for transactions), so no real database is needed. There are 47 test files covering auth, advisors, advising requests (extra hours, removals), advising schedules and their history, bachelor topics, calendar, courses, graduation plans, notifications, offerings, payments, academic records, schedule templates, schedules, slot changes, swaps, terms, users and wallet.

```bash
npm test -w backend
```

Some of the tests:

| File | Test |
|---|---|
| `auth/auth.route.test.ts` | logs in with valid credentials |
| `auth/auth.route.test.ts` | rejects an incorrect password |
| `auth/auth.route.test.ts` | rejects an inactive account |
| `auth/auth.route.test.ts` | requests an OTP and resets password successfully |
| `notifications/notification.route.test.ts` | blocks marking another user's notification as read |
| `slotChanges/slotChange.route.test.ts` | refuses a second pending request for the same slot |
| `slotChanges/slotChange.route.test.ts` | is closed after the advising deadline |
| `slotChanges/slotChange.route.test.ts` | never lets an Advisor filter into another advisor's students |
| `advisors/advisor.route.test.ts` | returns academic history for an advisor |
| `advising_schedule/advisingScheduleHistory.route.test.ts` | is limited to Coordinators and Administrators |
| `wallet/wallet.route.test.ts` | blocks staff, normal students, and unauthenticated access |
| `terms/term.utils.test.ts` | ends at 23:59 Cairo time during winter time (UTC+2) |

**Example test (`auth.route.test.ts`):**
```ts
it("rejects an incorrect password", async () => {
    const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "active@student.guc.edu.eg", password: "wrong" });

    expect(res.status).toBe(401);
});
```

**Test run** (auth, slot changes, swaps, wallet, notifications and terms: 7 files, 85 tests passed):

![Backend test run with Vitest](readme-test-screenshots/01-backend-tests-vitest.png)

**API requests** (Postman-style screenshots of real requests to the local backend for slot changes, scheduling preferences, academic history and transcripts; long lists are shortened to their first 2 items):

| | |
|---|---|
| ![Student's preferences](readme-test-screenshots/my-api-01-req-57-advising-student-views-their-scheduling-preferences.png) <br> **Req 57 — GET `/schedules/me/preferences`** (Advising Student) → `200` | ![Student's slot-change requests](readme-test-screenshots/my-api-02-req-41-advising-student-views-their-slot-change-requests.png) <br> **Req 41 — GET `/slot-changes/me`** (Advising Student) → `200` |
| ![Incomplete request rejected](readme-test-screenshots/my-api-03-req-40-a-slot-change-request-without-the-slot-details-is-rejected.png) <br> **Req 40 — POST `/slot-changes`** without the slot details → `400` | ![Student blocked from staff list](readme-test-screenshots/my-api-04-req-43-a-student-cannot-open-the-staff-list-of-requests.png) <br> **Req 43 — GET `/slot-changes`** as a student → `403` |
| ![Academic history](readme-test-screenshots/my-api-05-req-54-advising-student-views-their-academic-history.png) <br> **Req 54 — GET `/advisors/advising-students/:id/academic-history`** → `200` | ![Pending requests](readme-test-screenshots/my-api-06-req-43-and-45-advisor-lists-pending-slot-change-requests-filter-by-status.png) <br> **Req 43, 45 — GET `/slot-changes?status=pending`** (Advisor) → `200` |
| ![Search requests](readme-test-screenshots/my-api-07-req-44-advisor-searches-slot-change-requests-by-student-id.png) <br> **Req 44 — GET `/slot-changes?search=64-00001`** (Advisor) → `200` | ![Open one request](readme-test-screenshots/my-api-08-req-46-advisor-opens-one-slot-change-request.png) <br> **Req 46 — GET `/slot-changes/:id`** (Advisor) → `200` |
| ![Compare alternatives](readme-test-screenshots/my-api-09-req-47-advisor-compares-the-current-slot-with-alternatives-seats-clashes.png) <br> **Req 47 — GET `/slot-changes/:id/alternatives`** (Advisor) → `200` | ![Student's preferences for the advisor](readme-test-screenshots/my-api-10-req-58-advisor-views-the-student-s-scheduling-preferences.png) <br> **Req 58 — GET `/advisors/advising-students/:id/preferences`** (Advisor) → `200` |
| ![Transcript](readme-test-screenshots/my-api-11-req-55-advisor-views-the-student-s-transcript-for-one-academic-year.png) <br> **Req 55 — GET `/advisors/advising-students/:id/transcript?year=…`** (Advisor) → `200` | |

---

## Contribute

We welcome contributions; the project still has known issues (see **Build Status**).

1. Fork the repository and create a feature branch: `git checkout -b feature/<feature-name>`
2. Follow the **Code Style** section and reference the requirement number in comments.
3. Add or update tests and make sure `npm test -w backend` and `npm run lint -w backend` pass.
4. Commit with a clear message and push your branch.
5. Open a Pull Request to `main` describing the change. Please do not rebase or force push.

You can also report bugs or suggest features by opening an issue.

---

## Credits

<!-- TODO: list every source the team used, INCLUDING YouTube videos and AI tools -->

- [Mongoose documentation](https://mongoosejs.com/docs/)
- [Express documentation](https://expressjs.com/)
- [React documentation](https://react.dev/)
- [Mantine documentation](https://mantine.dev/)
- [Zod documentation](https://zod.dev/)
- [Vitest documentation](https://vitest.dev/)
- [Google Calendar API documentation](https://developers.google.com/calendar/api)
- [README template article — Great Learning](https://www.mygreatlearning.com/blog/readme-file/)
- YouTube: <!-- TODO: add video titles and links -->
- AI tools: Claude Code (Anthropic) and ChatGPT (OpenAI), used for parts of the UI/UX redesign, debugging, code review and documentation
- Course TAs and the ACL CSEN 704 / DMET 706 course materials

---

## License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

Third-party services and libraries keep their own licenses:

- The **Google Calendar API** is used under the [Google APIs Terms of Service](https://developers.google.com/terms).
- **Paymob** (online card payments for extra credit hours) is used under [Paymob's Terms and Conditions](https://paymob.com).
- **Mantine**, **React**, **Express**, **Mongoose** and **Tabler Icons** are MIT licensed.
