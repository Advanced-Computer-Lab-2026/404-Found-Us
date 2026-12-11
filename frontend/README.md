# Frontend

Frontend for the University Schedule Management System (CSEN704/DMET706 Advanced Computer Lab project). MERN-stack frontend built on Vite + React + Mantine, matching the project's Figma design file.

## Tech Stack

| Package                                                                                                               | Version            | Purpose                                                                  |
| --------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------ |
| [Vite](https://vite.dev/)                                                                                             | 8.3                | Dev server and build                                                     |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react)                                                   | 6.1                | React support for Vite                                                   |
| [React](https://react.dev/) / react-dom                                                                               | 19.3               | UI library                                                               |
| [react-router](https://reactrouter.com/)                                                                              | 8.4                | Routing, used in plain library mode (not framework mode)                 |
| [@mantine/core](https://mantine.dev/) + [@mantine/hooks](https://mantine.dev/)                                        | 9.6                | Component library — matches the Figma design file's own component system |
| [@tabler/icons-react](https://tabler.io/icons)                                                                        | 3.48               | Icon set referenced directly by the Figma design's Code Connect mapping  |
| [@fontsource/urbanist](https://fontsource.org/)                                                                       | 5.3                | Self-hosted Urbanist font (the design's typeface), no external request   |
| [TypeScript](https://www.typescriptlang.org/)                                                                         | 6.0                | Language                                                                 |
| [eslint](https://eslint.org/) + [typescript-eslint](https://typescript-eslint.io/) + [prettier](https://prettier.io/) | 10.11 / 8.71 / 3.9 | Linting / formatting — same stack as the backend                         |

Package manager: npm (workspaces — see the repo-root `package.json`). No caching/data-fetching library (e.g. TanStack Query) — components call the typed `api/*.ts` client directly via `useState`/`useEffect`.

## Installation

Run from the repo root (npm workspaces install `backend`, `frontend` and `shared` together):

```bash
npm install
cp backend/.env.example backend/.env
npm run dev
```

Set a valid `MONGODB_URI` and `SESSION_SECRET` in `backend/.env` before starting the app. `npm run dev` starts both the backend and frontend. To run only the frontend, use `npm run dev -w frontend`; no frontend `.env` file is needed because Vite proxies `/api` to the backend on port 5002.

## Environment Variables

See `.env.example`. `VITE_API_URL` — base URL of the backend API.

## Project Structure

- `api/` — typed fetch client (`client.ts`) plus one file per backend resource (`auth.ts`, `profile.ts`, `notifications.ts`), sharing validation schemas with the backend via the `@404-found-us/shared` workspace package.
- `context/AuthContext.tsx` — current-user state, backed by the session cookie; no client-side caching, just an explicit refetch after login/logout.
- `components/` — `AppLayout`/`Sidebar`/`AppHeader` (authenticated app shell with navbar), plus `ProtectedRoute`. Login and forgot-password pages share `pages/LoginPage.css`.
- `pages/` — one page per route: `LoginPage`, `ForgotPasswordPage` (`/forgot-password`), `ProfilePage`, `NotificationsPage`, `AdvisingStudentsPage`. Sidebar nav items without a built backend feature yet (Dashboard, My schedule, Courses, Requests, Academic record, Wallet & payments) render disabled rather than being hidden.
- `theme.ts` / `tokens.css` — Mantine theme (color scales, radius, typography) copied from the Figma file's "Foundations" page, not guessed.

## Dev-Only Helpers

### Forgot password

`ForgotPasswordPage` runs in two steps: enter a GUC email to request a code (`requestPasswordReset`), then enter the 6-digit code with a new password and confirmation (`verifyPasswordReset`). On success it returns to `/login`. The request step responds the same way whether or not the email exists, so the UI always moves to step 2.

Email delivery and the test-inbox redirect are covered in the backend README (_Password Reset Emails_).

### Test account picker

On the login page, double-clicking the lock badge opens a list of the seeded accounts. Clicking one fills in the email and the seed password (`Password123!`). It only renders when `import.meta.env.DEV` is true, so production builds don't include it.

The account list is hardcoded in `LoginPage.tsx` (`DEV_TEST_ACCOUNTS`). When you change the seed users in `backend/src/seed/seed.ts`, update that list to match.

## Adding a New Page

1. **Pull the Figma design context first** if one exists, rather than guessing styles — see `theme.ts`/`tokens.css` for the color/typography/radius tokens already extracted from the Figma file's "Foundations" page; reuse them instead of hardcoding new values.
2. **Add API calls it needs** under `api/<resource>.ts`, following `api/profile.ts` or `api/notifications.ts`: typed response interfaces matching the backend's actual response shape, thin functions built on `apiRequest()` from `api/client.ts`. If the backend route takes a body the frontend also needs to validate, import the zod schema from `@404-found-us/shared` instead of redefining it.
3. **Create the page** under `pages/<Name>Page.tsx`. Authenticated app pages use `AppHeader` for the title/subtitle; reuse the existing shell rather than rebuilding the chrome. For public authentication pages, follow `LoginPage` and `ForgotPasswordPage` and their shared `LoginPage.css` styles.
4. **Wire the route** in `App.tsx`. Authenticated pages go inside the existing `<ProtectedRoute><AppLayout /></ProtectedRoute>` route's children so they get the sidebar/header automatically; public pages (like `/login`) go as siblings outside it.
5. **If the page corresponds to a disabled sidebar item** (Dashboard, My schedule, Courses, Requests, Academic record, Wallet & payments — see `components/Sidebar.tsx`'s `MENU_ITEMS`), give that item a `to` path now that the page exists, so it switches from disabled to a real link.
6. **Verify before committing**: `npx tsc -b`, `npx eslint .` (both from `frontend/`), and check it visually in a real browser against the Figma design if one exists — type-checking doesn't catch visual regressions.
