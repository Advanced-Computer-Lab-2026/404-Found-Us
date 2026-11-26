# UI overhaul brief — match the Pending work reference

Goal: every routed page looks and behaves like `/pending-work` (src/pages/PendingWorkDashboardPage.tsx): calm, professional, warm-paper canvas, raised paper panels, quiet type, counts and statuses in words.

Read first: `frontend/DESIGN.md` (Registrar Almanac), `frontend/PRODUCT.md`, `.claude/skills/impeccable/reference/craft-floor.md`, and the primitives in `src/components/ui/index.tsx` + `src/ui.css`.

## The reference composition (top → bottom)

1. **Masthead** — rendered by `AppLayout` from `src/components/pageHeaderMeta.ts`. Pages do NOT render their own big title. If a page renders `<AppHeader title=… subtitle=…/>` without `section`/`icon` it renders nothing; remove it or leave it, but never add a second h1/Title.
2. **Back link** — `<PageBack to="/…" label="Back" />` (quiet gray subtle button, arrow left). Only on drill-down / detail pages or where the page already had one.
3. **Stat strip** (optional, only if the page already shows counts/totals) — `<StatStrip items={[{label, value, tone}]}/>`. Tones: `brand` (neutral total), `orange` (pending/attention), `red` (blocking/error), `green` (done), `gray`.
4. **Panels** — `<Panel title? description? actions?>`. One per logical block. Filters go in their own Panel above the results Panel. Tables go in `<Panel flush title=…><TableFrame><Table …/></TableFrame></Panel>`.
5. Inside panels: `<SectionLabel>` for group headings (short uppercase, e.g. "ADVISING STUDENTS · 18 STUDENTS"), `<CountCard>` for status-count rows, `<RecordRow>` for bordered list items, `<Field label>` for label/value pairs, `<Tabs color="brand">` for groupings.
6. States — `<LoadingState/>`, `<EmptyState title description action?/>`, `<ErrorState message onRetry?/>`. Never a bare centered Loader or plain "No data" text.

Wrap the page body in `<PageStack>` (16px gap; 24px between large sections is OK via `gap={24}`).

## Hard rules

- Do NOT change data fetching, API calls, routes, role checks, handlers, validation, or copy meaning. Visual/structural only. Keep every existing feature, button, and state.
- Colors only via tokens: `var(--app-surface)`, `var(--app-text)`, `var(--app-text-muted)`, `var(--app-border)`, `var(--accent-*)`, Mantine `color="brand"|"gray"|"orange"|"red"|"green"`. No hex values, no `white`/`#fff`, no `gray.0` backgrounds, no gradients, no shadows on static surfaces, no colored left borders.
- Buttons: primary action `variant="filled" color="brand"` (one per panel max), secondary `variant="default"` or `variant="light"`, tertiary `variant="subtle"`. Sizes: default (`md` from theme) for page actions, `size="xs"`/`"sm"` only inside table rows.
- Badges: `variant="light"`, status always spelled in words.
- Typography: serif only in the masthead (already done). Panel titles are sans 16/650 (Panel handles it). Replace `<Title order={2..4}>` inside pages with `Panel title` or `<Text fw={650} fz={16}>`. Body 14px, meta 12–13px muted.
- Radii: panels 24 (Panel), tiles 20 (StatTile), records/inner boxes 12 (RecordRow/TableFrame). Don't hand-roll radii.
- No nested Panels. No Paper/Card inside Panel — use RecordRow or plain Box.
- Replace `<Paper withBorder p=…>` / `<Card>` page containers with `<Panel>`.
- Responsive: no horizontal page scroll at 375px; tables scroll inside TableFrame; SimpleGrid with `base` cols.
- Dark mode must keep working (tokens do this for you).
- Do not edit shared files: `src/components/ui/*`, `src/ui.css`, `src/index.css`, `src/tokens.css`, `src/theme.ts`, `AppLayout`, `TopNavigation`, `AppHeader`, `pageHeaderMeta.ts`, `App.tsx`. If you need a new primitive, write it locally in your file and mention it in your report.
- Only touch the files you are assigned. Other agents are editing other files concurrently.

## Verify before reporting

- `cd frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep -E "<your file names>"` → no errors in your files.
- `npx eslint <your files>` → clean.
- Report: files changed, routes affected (+ which seed role sees them), anything you could not convert and why.

Seed logins (password `Password123!`): admin@guc.edu.eg, coordinator@guc.edu.eg, advisor1@guc.edu.eg, advising1@student.guc.edu.eg, normal1@student.guc.edu.eg.
