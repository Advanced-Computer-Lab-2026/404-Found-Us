---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/index.css","src/theme.ts","src/tokens.css","src/components/AppLayout.tsx","src/components/TopNavigation.tsx"]
---

# Frontend university workspace redesign

Mode: Operate. Audience: normal students, advising students, advisors, coordinators, and administrators. Job: make the user's current academic or operational state, deadline, and next valid action findable within seconds while preserving existing backend contracts and role authorization. Scope: the shared application shell and every routed frontend surface. Proof: the 129 supplied functional requirements, the evaluation database ranges, and the UI/UX rubric. Constraints: React, TypeScript, Mantine, Tabler Icons, responsive layouts, light and dark mode, reduced motion, keyboard access, and truthful API-backed content.

## Direction contract

**THESIS:** Registrar Almanac is a role-aware academic operating system: each record shows where the user is, what blocks progress, and what happens next. It refuses the generic portal of interchangeable KPI cards under an oversized top navigation.

**OWN-WORLD:** Ivory and cool-paper canvases sit beside a registrar-navy rail, burgundy decision accents, muted gold deadlines, and slate structure. Editorial display hierarchy meets compact sans-serif controls; bordered sheets, tabular numerals, section rules, and restrained 12–16px corners replace floating card piles.

**STORY:** The user recognizes their role, term, and status immediately, follows a consistent path from overview to record to action, sees deadlines and constraints before committing, and always has an explicit in-app route back. The semester/workflow ribbon is the memorable move connecting schedules, requests, approvals, settlement, and processing.

**FIRST VIEWPORT:** A 240px role-aware navy rail holds grouped navigation and account context. The main canvas opens with a compact page title and term control, followed by the workflow ribbon when the route has stages. The primary record or decision fills the wider left column; deadlines, totals, and next actions occupy a narrower right context column. On mobile, the rail becomes a drawer and the ribbon becomes a horizontally scrollable step strip without hiding the primary action.

**FORM:** University registrar almanac and course-catalogue system, candidate 3 of 7. `seed:01b94a60d706596f`. Signature interaction: the workflow ribbon updates its active segment and adjacent action as a record changes state, with an immediate reduced-motion-safe ink-slide transition.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Acceptance: every requirement supported by an existing backend contract is traceable to a route, role, API call, validation state, and verification result; missing backend contracts are recorded rather than represented as completed UI; prior behavior remains functional; loading, empty, error, permission, deadline, conflict, inactive-account, probation, and overflow states are legible; desktop and mobile navigation are reversible without relying on browser history.
