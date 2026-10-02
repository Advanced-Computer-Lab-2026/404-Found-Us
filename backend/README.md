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

See `.env.example`. Required: `NODE_ENV`, `PORT`, `MONGODB_URI` (MongoDB Atlas connection string — a replica set is required for transactions), `SESSION_SECRET`. Optional: `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`/`SMTP_FROM` (password-reset OTP emails).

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
