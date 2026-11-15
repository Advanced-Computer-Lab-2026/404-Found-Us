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
3. Create an OAuth client of type **Web application** with the authorized redirect URI `http://localhost:5000/api/calendar/google/callback` (adjust for your port or host).
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `CALENDAR_TOKEN_KEY` in `.env` as described in `.env.example`, then restart the server.

`calendar.app.created` only reaches calendars this app created, so schedules go to a dedicated "University schedule" calendar and personal events stay private. Passwords never reach the platform. Tokens are stored encrypted with AES-256-GCM and removed on disconnect.

## Stripe Sandbox Payments

Extra-hours payments by card use Stripe Checkout in **test mode** (Req 91). No card data touches this app, and live keys (`sk_live_…`) are refused. To enable it:

1. Set `STRIPE_SECRET_KEY` (a `sk_test_…` or `rk_test_…` key) and `STRIPE_WEBHOOK_SECRET` in `.env`, as described in `.env.example`, then restart the server.
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run `stripe login` once.
3. In a separate terminal, keep the webhook forwarder running while you test card payments. Start it **before** paying, because Stripe does not replay missed events:

```bash
stripe listen --events checkout.session.completed,checkout.session.expired,checkout.session.async_payment_failed --forward-to localhost:5000/api/payments/webhook
```

It prints `Your webhook signing secret is whsec_…`. That value must match `STRIPE_WEBHOOK_SECRET`. Use the test card `4242 4242 4242 4242` (any future expiry and CVC), or `4000 0000 0000 0002` for a declined card.

To make every Approved extra-hours request payable again while testing (clears settlement, deletes its payment and deferred-charge records, and gives back wallet money spent on it):

```bash
npm run reset:payments -w backend
```

## Tests

```bash
npm run test -w backend
```

Runs against an ephemeral `mongodb-memory-server` replica set — no Atlas connection needed.

## Adding a New Module

Each feature lives in its own folder under `src/modules/<feature>/`, bundling its model(s), route, and test together — see `src/modules/notifications/` for a complete example. To add one:

1. **Create the folder**: `src/modules/<feature>/`.
2. **Add the model** (`<Model>.ts`), following the existing pattern (e.g. `src/modules/users/User.ts`): an `I<Model>` interface, a `<Model>Document` type via `HydratedDocument<I<Model>>`, the `mongoose.Schema<I<Model>>`, and the exported `mongoose.model<I<Model>>(...)`. A model that only supports another module (like `modules/auth/OtpCode.ts` supports auth) doesn't need its own route — just place it in the owning module's folder.
3. **Add the route** (`<feature>.route.ts`): export a named `Router` (e.g. `courseRouter`). Protect it with `requireAuth` (`src/middleware/requireAuth.js`) unless it's genuinely public. Validate input with the `validate()` middleware (`src/middleware/validate.js`) and zod schemas — put a schema in `shared/src/schemas/` instead of defining it locally if the frontend needs the same validation (see `shared/src/schemas/auth.ts`).
4. **Add a test** (`<feature>.route.test.ts`): use `startTestServer`/`stopTestServer` from `src/test/testServer.ts`, which spins up an ephemeral `mongodb-memory-server` replica set and a real `createApp()` instance, then drive it with `supertest`. See `src/modules/notifications/notification.route.test.ts` for the pattern.
5. **Register the router** in `src/modules/index.ts`: `apiRouter.use("/<path>", <feature>Router)`.
6. **Seed data if needed**: add to `src/seed/seed.ts` so the feature is manually testable (`npm run seed -w backend`).
7. **Verify before committing**: `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (all from `backend/`).
