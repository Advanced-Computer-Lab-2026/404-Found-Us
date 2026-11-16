# Backend

Backend for the University Schedule Management System (CSEN704/DMET706 Advanced Computer Lab project). MERN-stack backend built on Express and MongoDB/Mongoose.

## Tech Stack

| Package | Version | Purpose |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 26.x | Runtime |
| [TypeScript](https://www.typescriptlang.org/) | 6.0.x | Language |
| [tsx](https://tsx.is/) | 4.23 | Runs the TS server directly (dev + start), no separate build step |
| [Express](https://expressjs.com/) | 5.2.1 | HTTP server / routing |
| [Mongoose](https://mongoosejs.com/) | 9.10.3 | MongoDB ODM; connects to an Atlas replica set for transaction support |
| [express-session](https://www.npmjs.com/package/express-session) | 1.19.0 | Session middleware |
| [connect-mongo](https://www.npmjs.com/package/connect-mongo) | 6.0.0 | MongoDB-backed session store, reuses Mongoose's connection |
| [bcrypt](https://www.npmjs.com/package/bcrypt) | 6.0.0 | Password / OTP hashing |
| [zod](https://zod.dev/) | 4.6.5 | Request validation |
| [nodemailer](https://nodemailer.com/) | 10.0.13 | OTP emails |
| [helmet](https://helmetjs.github.io/) | 8.3.0 | Security headers |
| [morgan](https://www.npmjs.com/package/morgan) | 1.12.1 | Request logging |
| [vitest](https://vitest.dev/) + [supertest](https://www.npmjs.com/package/supertest) + [mongodb-memory-server](https://www.npmjs.com/package/mongodb-memory-server) | 5.0 / 7.3 / 11.3 | Tests, against an ephemeral in-memory Mongo replica set |
| [eslint](https://eslint.org/) + [typescript-eslint](https://typescript-eslint.io/) + [prettier](https://prettier.io/) | 10.11 / 8.71 / 3.9 | Linting / formatting |

Package manager: npm 12.x (workspaces — see the repo-root `package.json`). Module system: ESM (`"type": "module"`).

## Installation

Run from the repo root (npm workspaces install `backend`, `frontend` and `shared` together):

```bash
npm install
cp backend/.env.example backend/.env   # fill in MONGODB_URI (MongoDB Atlas) and SESSION_SECRET
npm run dev -w backend
```

## Environment Variables

See `.env.example`. Required: `NODE_ENV`, `PORT`, `MONGODB_URI` (MongoDB Atlas connection string — a replica set is required for transactions), `SESSION_SECRET`. Optional: `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM` (password-reset OTP emails) and `MAIL_TEST_DOMAIN`/`MAIL_TEST_TO` (development-only mail redirect, see below).

## Password Reset Emails

The reset flow is `POST /api/auth/forgot-password/request` (creates a 6-digit OTP and emails it) followed by `POST /api/auth/forgot-password/verify` (checks the OTP and sets the new password). The OTP is stored bcrypt-hashed in the `OtpCode` collection and expires after 10 minutes; the endpoints never reveal whether an email exists.

Sending is handled by `src/utils/mailer.ts` with Nodemailer:

- **Gmail setup:** `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587` (Nodemailer uses STARTTLS on 587 automatically), `SMTP_USER` set to the Gmail account, and `SMTP_PASS` set to a Gmail **app password** (requires 2-Step Verification). Your normal login password won't work.
- **Dev logging:** outside production, every email (recipient, redirect target, subject, plain-text body) is logged as `[DEV EMAIL] ...` to the console, whether or not SMTP is configured.
- **Without SMTP configured:** in development the email is only logged; in production sending throws an error.
- **Email body:** HTML built with inline styles and tables (email clients ignore most CSS), matching the reset-password page. A plain-text version is sent alongside it for clients that don't render HTML.

### Test inbox redirect (development only)

Test accounts use real GUC-format addresses (`@student.guc.edu.eg`, `@guc.edu.eg`), so an OTP sent to them would email real people during testing. Setting `MAIL_TEST_DOMAIN` redirects every OTP to a plus-addressed inbox on a domain you control:

```
advising1@student.guc.edu.eg  ->  advising1+student-guc-edu-eg@<MAIL_TEST_DOMAIN>
```

The domain part becomes the tag with `.` replaced by `-`. The redirect is ignored when `NODE_ENV=production`.

If you don't own a domain, set `MAIL_TEST_TO` to a full address you control instead (Gmail works, since it supports `+` tags). It takes precedence over `MAIL_TEST_DOMAIN`:

```
advising1@student.guc.edu.eg  ->  you+advising1-student-guc-edu-eg@gmail.com
```

For the redirected mail to arrive, the test domain must accept plus-addressed mail. With Cloudflare Email Routing, add a **catch-all address** under *Email → Email Routing → Routing rules* that forwards to your real inbox, and make sure that destination is verified. Without the catch-all, Cloudflare accepts the message and silently discards it, which looks like the email was sent but never arrived. Check the Email Routing logs if a test OTP doesn't show up.

## Calendar Sync

Normal and advising students can connect a Google account and sync their processed schedule (Req 116). See `src/modules/calendar`. To enable it:

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Calendar API**.
2. Configure the OAuth consent screen and add the scopes `openid`, `email` and `https://www.googleapis.com/auth/calendar.app.created`. While the app is in Testing, add each test student's Google account as a test user.
3. Create an OAuth client of type **Web application** with the authorized redirect URI `http://localhost:5002/api/calendar/google/callback` (adjust for your port or host).
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `CALENDAR_TOKEN_KEY` in `.env` as described in `.env.example`, then restart the server.

`calendar.app.created` only reaches calendars this app created, so schedules go to a dedicated "University schedule" calendar and personal events stay private. Passwords never reach the platform. Tokens are stored encrypted with AES-256-GCM and removed on disconnect.

## Stripe Sandbox Payments

Extra-hours payments (Req 88–97) are settled from **Wallet & payments** (`/wallet`) by wallet, by card through Stripe Checkout in **test mode**, or by adding the amount to the next installment. Card details are entered only on Stripe's hosted page and never reach this app, and live keys (`sk_live_…`) are refused.

### Setup

1. Set `STRIPE_SECRET_KEY` (a `sk_test_…` or `rk_test_…` key) and `STRIPE_WEBHOOK_SECRET` in `backend/.env`, as described in `.env.example`, then restart the server. Without both, the Stripe option is disabled and the page says checkout is awaiting sandbox configuration.
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run `stripe login` once.
3. In a separate terminal, keep the webhook forwarder running while you test card payments. Start it **before** paying, because Stripe does not replay missed events:

```bash
stripe listen --events checkout.session.completed,checkout.session.expired,checkout.session.async_payment_failed --forward-to localhost:5000/api/payments/webhook
```

It prints `Your webhook signing secret is whsec_…`. That value must match `STRIPE_WEBHOOK_SECRET`; it stays the same between runs on the same machine. If you change it, restart the backend.

### How a card payment is confirmed

- The app creates a Stripe Checkout Session for the approved amount (taken from the server, never from the browser) and redirects to Stripe.
- Stripe calls `POST /api/payments/webhook`. The body is verified with the webhook secret, then the payment is marked Paid and the approved courses are added to the student's draft.
- If a webhook is missed (for example `stripe listen` was not running), the page's payment-status refresh (`POST /api/payments/reconcile`) asks Stripe for the session and settles from the real state. Redirect parameters are never trusted.
- Stripe's **back** link returns to `/wallet?paymentReturn=cancelled`. The page calls `POST /api/payments/cancel-pending`, which expires the open Checkout Session, marks the attempt `Cancelled` and makes the request payable again. If the session was paid in the meantime it is settled as Paid instead. A closed tab (no return) stays `Pending` until the session expires after 30 minutes, then becomes `Cancelled`.
- A card decline stays on Stripe's page; it is recorded only if the session later expires. A failed or cancelled payment can be retried from the page.

### Test cards

Use any future expiry date, any 3-digit CVC and any postal code.

| Card | Result |
| --- | --- |
| `4242 4242 4242 4242` | Payment succeeds |
| `4000 0000 0000 0002` | Declined on purpose: Stripe shows "card declined" and you stay on its page |
| `4000 0000 0000 9995` | Declined on purpose: insufficient funds |

The two decline cards are meant to fail on Stripe's side. The payment stays `Pending` in the app, with no money taken, until you retry with a working card, click Stripe's back link, or the session expires.

More cards are listed in the [Stripe testing docs](https://docs.stripe.com/testing).

### Seeded data for testing

`npm run seed` (from `backend/`) gives `advising1@student.guc.edu.eg` (password `Password123!`) everything the payment flow needs, via `src/seed/extraHoursPayments.seed.ts`:

- an editable course-selection draft in the active term, sized so the approved request lands exactly 3 hours over the credit allowance (payment re-checks this)
- one **Approved** request (`Awaiting Payment Choice`, 3 extra hours at EGP 800 = EGP 2,400), plus one Pending and one Rejected request
- one upcoming unpaid installment, so deferral works
- a wallet balance of about EGP 5,060

Only this student's extra-hours, payment and draft data is reset on each seed. The seed may still end with the unrelated `seedStandardSchedules` error (issue #65); the payment data is created before that step.

Only one request can be paid at a time: paying changes the draft, so a second approved request would be rejected as out of date. Reset between tests (below).

### Reset payments between tests

To make every Approved extra-hours request payable again:

```bash
npm run reset:payments -w backend
```

(or `npm run reset:payments` from `backend/`). For each Approved request it revokes the activated hours and courses, deletes the payment and deferred-charge records and their wallet ledger entries, and puts the request back to `Awaiting Payment Choice`. A wallet payment is refunded to the balance. A Stripe test charge cannot be refunded here, but it is a sandbox charge and the wallet is left as if it never happened.

### Things to try

1. **Wallet:** Pay now → Wallet. The request becomes Paid and the wallet drops by the amount.
2. **Card:** Pay now → Stripe, pay with `4242 4242 4242 4242`. The history shows a Stripe payment as Paid.
3. **Decline and retry:** use `4000 0000 0000 0002`, then retry with the success card.
4. **Deferral:** choose the installment option and confirm. The installment card shows the outstanding extra-hours charge, the history shows it as Deferred, and nothing is charged to the wallet or Stripe.
5. **Documents:** download the receipt for a paid request. The deferred confirmation must not be labelled a paid receipt.

## Tests

### Normal Student bachelor-project assignments

Coordinator → Student Directory → a Normal Student → Bachelor-project semester. Select a published standard template matching the active Winter/Spring term, major and current semester. Bachelor templates contain exactly one bachelor project and at most two core courses and two permitted humanities, up to 34 total credit hours. They use these project limits instead of the ordinary coursework template minimum.

The backend checks semester 1–6 completion, the one/two-failure exception, all English/RPW courses, prior/current bachelor enrollment, offering eligibility, prerequisites and timetable completeness. Project-only templates are assigned immediately. Templates with accompanying courses create a pending extra-hours request at the full course-hour price. Review it in Extra Hours Requests; the Normal Student then settles via Wallet & payments. Wallet payment, verified Stripe payment or confirmed installment deferral assigns the standard template atomically. The previous assignment remains until settlement succeeds; the student's role stays Normal Student and no advising draft is created.

Published template changes invalidate the pending/approved quote. Duplicate settlement and conflicting reassignment are blocked. Applied bachelor standard schedules are processed and cannot be reversed through the unapplied-charge reversal action. Normal Student wallet access is available once bachelor-course charge records exist.

### Extra-hours payments: manual scenarios

From `backend/`, run `npx tsx --env-file=.env src/seed/seedPaymentScenarios.ts` to create isolated development scenarios based on the advising slots fixture. This requires a Stripe test-mode `STRIPE_SECRET_KEY` and refuses production. Existing settled scenarios are preserved when rerun.

All three test accounts use `Password123!`:

| Email | Scenario in Wallet & payments |
| --- | --- |
| `extra-hours-deferred@student.guc.edu.eg` | Confirmed EGP 2,400 extra-hours charge on the next installment; outstanding total and downloadable deferral confirmation |
| `extra-hours-failed@student.guc.edu.eg` | Synthetic failed gateway attempt; click Retry payment, choose Stripe, and continue to a fresh sandbox checkout |
| `extra-hours-cancelled@student.guc.edu.eg` | Synthetic cancelled gateway attempt; use the same retry flow |

The failed/cancelled seed records are explicitly marked as synthetic. They do not simulate Stripe's own decline behavior. Retry creates a real sandbox checkout; course activation requires Stripe verification (webhook or the payment-status refresh). Use Stripe's test cards (e.g. `4000 0000 0000 0002`) to see a decline on the hosted page.

Deferral confirmation means the charge is linked to the installment and still outstanding, not paid. The installment card shows only the extra-hours charges; tuition amounts are not configured here. Payment tests verify signed failed/cancelled webhooks, fresh checkout attempts, exact-once activation and duplicate deferral prevention:

```bash
npm run test -w backend -- src/modules/payments/payment.route.test.ts
```

```bash
npm run test -w backend
```

Runs against an ephemeral `mongodb-memory-server` replica set — no Atlas connection needed.

## Bachelor topics

Administrators create a course with type `project` and a name containing `Bachelor`
(the existing bachelor-course convention). Project credits can be entered independently
of weekly lecture/tutorial/lab hours. The coordinator then opens **Bachelor topics**
to create topics for a matching Winter or Spring term, assign each topic to a
supervising advisor, and set its student capacity. Only coordinators can access
the topic catalogue, management page, options, and student rosters.

Only coordinators can allocate, change, or remove a student's topic after the student
has selected its project. Normal students first
activate their bachelor schedule through the existing approval/settlement flow.
The project offering must be published and eligible for the student's major and semester.
The topic supervisor is independent of the academic advisor. Academic advisors and
supervisors can read the assigned topic on a relevant student's summary; students
can view their own topic on the schedule page. These summaries do not expose the
topic catalogue or assignment controls.

Assignments reserve places transactionally. Reassignment to a full topic preserves
the previous assignment, repeat assignment is idempotent, and removing/replacing the
project releases its topic place. Topic capacity cannot be reduced below its assigned
student count. Archiving a topic prevents new assignments and preserves its roster.
Existing bachelor schedules remain valid without a topic assignment.

The API is under `/api/bachelor-topics`; focused integration tests are:

```bash
npm run test -w backend -- src/modules/bachelorTopics/topic.route.test.ts
```

## Adding a New Module

Each feature lives in its own folder under `src/modules/<feature>/`, bundling its model(s), route, and test together — see `src/modules/notifications/` for a complete example. To add one:

1. **Create the folder**: `src/modules/<feature>/`.
2. **Add the model** (`<Model>.ts`), following the existing pattern (e.g. `src/modules/users/User.ts`): an `I<Model>` interface, a `<Model>Document` type via `HydratedDocument<I<Model>>`, the `mongoose.Schema<I<Model>>`, and the exported `mongoose.model<I<Model>>(...)`. A model that only supports another module (like `modules/auth/OtpCode.ts` supports auth) doesn't need its own route — just place it in the owning module's folder.
3. **Add the route** (`<feature>.route.ts`): export a named `Router` (e.g. `courseRouter`). Protect it with `requireAuth` (`src/middleware/requireAuth.js`) unless it's genuinely public. Validate input with the `validate()` middleware (`src/middleware/validate.js`) and zod schemas — put a schema in `shared/src/schemas/` instead of defining it locally if the frontend needs the same validation (see `shared/src/schemas/auth.ts`).
4. **Add a test** (`<feature>.route.test.ts`): use `startTestServer`/`stopTestServer` from `src/test/testServer.ts`, which spins up an ephemeral `mongodb-memory-server` replica set and a real `createApp()` instance, then drive it with `supertest`. See `src/modules/notifications/notification.route.test.ts` for the pattern.
5. **Register the router** in `src/modules/index.ts`: `apiRouter.use("/<path>", <feature>Router)`.
6. **Seed data if needed**: add to `src/seed/seed.ts` so the feature is manually testable (`npm run seed -w backend`).
7. **Verify before committing**: `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (all from `backend/`).
