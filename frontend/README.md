# Frontend

Frontend for the University Schedule Management System (CSEN704/DMET706 Advanced Computer Lab project). MERN-stack frontend built on Vite + React + Mantine, matching the project's Figma design file.

## Tech Stack

| Package | Version | Purpose |
| --- | --- | --- |
| [Vite](https://vite.dev/) | 8.3 | Dev server and build |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | 6.1 | React support for Vite |
| [React](https://react.dev/) / react-dom | 19.3 | UI library |
| [react-router](https://reactrouter.com/) | 8.4 | Routing, used in plain library mode (not framework mode) |
| [@mantine/core](https://mantine.dev/) + [@mantine/hooks](https://mantine.dev/) | 9.6 | Component library — matches the Figma design file's own component system |
| [@tabler/icons-react](https://tabler.io/icons) | 3.48 | Icon set referenced directly by the Figma design's Code Connect mapping |
| [@fontsource/urbanist](https://fontsource.org/) | 5.3 | Self-hosted Urbanist font (the design's typeface), no external request |
| [TypeScript](https://www.typescriptlang.org/) | 6.0 | Language |
| [eslint](https://eslint.org/) + [typescript-eslint](https://typescript-eslint.io/) + [prettier](https://prettier.io/) | 10.11 / 8.71 / 3.9 | Linting / formatting — same stack as the backend |

Package manager: npm (workspaces — see the repo-root `package.json`). No caching/data-fetching library (e.g. TanStack Query) — components call the typed `api/*.ts` client directly via `useState`/`useEffect`.

## Installation

Run from the repo root (npm workspaces install `backend`, `frontend` and `shared` together):

```bash
npm install
cp frontend/.env.example frontend/.env   # VITE_API_URL, defaults to http://localhost:5000/api
npm run dev -w frontend
```

Needs the backend running (`npm run dev -w backend`) to actually log in / load data — or just `npm run dev` from the repo root to start both together.

## Environment Variables

See `.env.example`. `VITE_API_URL` — base URL of the backend API.

## Project Structure

- `api/` — typed fetch client (`client.ts`) plus one file per backend resource (`auth.ts`, `profile.ts`, `notifications.ts`), sharing validation schemas with the backend via the `@404-found-us/shared` workspace package.
- `context/AuthContext.tsx` — current-user state, backed by the session cookie; no client-side caching, just an explicit refetch after login/logout.
- `components/` — `AuthLayout` (login/forgot-password shell) and `AppLayout`/`Sidebar`/`AppHeader` (authenticated app shell with navbar), plus `ProtectedRoute`.
- `pages/` — one page per route, currently covering what the backend (Req 1-5) supports: `LoginPage`, `ProfilePage`, `NotificationsPage`. Sidebar nav items without a built backend feature yet (Dashboard, My schedule, Courses, Requests, Academic record, Wallet & payments) render disabled rather than being hidden.
- `theme.ts` / `tokens.css` — Mantine theme (color scales, radius, typography) copied from the Figma file's "Foundations" page, not guessed.
