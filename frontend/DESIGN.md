---
name: "404 Found Us — Registrar Almanac"
description: "A calm, role-aware academic operating system built from university records, paper, and ink."
colors:
  registrar-navy: "#18253a"
  registrar-navy-soft: "#263852"
  registrar-burgundy: "#8b2e3c"
  registrar-burgundy-deep: "#742432"
  accent-indigo: "#4f46e5"
  accent-violet: "#7c3aed"
  accent-emerald: "#047857"
  accent-teal: "#0f766e"
  accent-rose: "#be123c"
  accent-sunset: "#b45309"
  accent-graphite: "#334155"
  archive-gold: "#c9a55a"
  warm-paper: "#f4f0e6"
  raised-paper: "#fffdf8"
  cool-paper: "#e8edf0"
  slate-ink: "#18253a"
  muted-slate: "#66717d"
  ledger-line: "#cec6b5"
  dark-canvas: "#111924"
  dark-surface: "#182332"
  dark-cool-paper: "#223041"
  dark-text: "#f3eee4"
  dark-muted: "#abb5c1"
  dark-ledger-line: "#39495b"
  dark-registrar-navy: "#0c121c"
  dark-registrar-navy-soft: "#172538"
  semantic-accent: "var(--accent-600)"
  semantic-accent-hover: "var(--accent-700)"
  semantic-canvas: "var(--app-canvas)"
  semantic-surface: "var(--app-surface)"
  semantic-text: "var(--app-text)"
  semantic-muted: "var(--app-text-muted)"
  semantic-border: "var(--app-border)"
  semantic-navigation: "var(--registrar-navy)"
  semantic-gold: "var(--registrar-gold)"
typography:
  display:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "clamp(2.2rem, 4vw, 3.5rem)"
    fontWeight: 600
    lineHeight: 0.98
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.05
  body:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.075em"
rounded:
  sm: "6px"
  control: "7px"
  md: "10px"
  lg: "14px"
  xl: "18px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.semantic-accent}"
    textColor: "#fffdf8"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "42px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.semantic-accent}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "42px"
  button-light:
    backgroundColor: "color-mix(in srgb, var(--accent-600) 10%, transparent)"
    textColor: "{colors.semantic-accent}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "42px"
  button-subtle:
    backgroundColor: "transparent"
    textColor: "{colors.semantic-accent}"
    rounded: "{rounded.control}"
    padding: "0 18px"
    height: "42px"
  surface-record:
    backgroundColor: "{colors.semantic-surface}"
    textColor: "{colors.semantic-text}"
    rounded: "{rounded.md}"
    padding: "24px"
  input-default:
    backgroundColor: "{colors.semantic-surface}"
    textColor: "{colors.semantic-text}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  navigation-active:
    backgroundColor: "{colors.semantic-canvas}"
    textColor: "{colors.semantic-navigation}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
---

# Design System: 404 Found Us — Registrar Almanac

## Overview

**Creative North Star: "The Registrar Almanac"**

404 Found Us treats university operations as a living academic record. A deep institutional rail frames warm paper workspaces; editorial headings establish place and consequence, while compact sans-serif controls keep repetitive staff work fast. The result is serious enough for administration, but clear and supportive for students.

The system is information-dense without feeling compressed. Rules, statuses, deadlines, and next actions are visible before decoration. Individual pages may vary in density, but they share one shell, one page masthead, semantic working surfaces, and explicit routes through multi-step work.

**Key Characteristics:**

- Institutional navy structure with warm, paper-like working surfaces.
- Burgundy for decisions and current state; muted gold for deadlines and institutional marks.
- Editorial display type paired with compact, practical controls.
- Flat records, fine rules, and restrained corners instead of floating card piles.
- Role-aware navigation and responsive workflows that remain reversible.

## Colors

The palette reads like an archive: navy bindings, warm paper, burgundy annotations, gold indexing, and slate metadata. Registrar burgundy is the default accent, while the same semantic accent scale can be switched to indigo, violet, emerald, teal, rose, sunset, or graphite. Dark mode swaps the paper, ink, muted-text, and ledger-line aliases as a coordinated set; new components consume semantic aliases instead of picking a light or dark primitive directly.

### Primary

- **Registrar Burgundy:** The default scarce decision color for primary actions, selected workflow states, focus, and important counts. User-selected accent families replace this semantic role without changing component structure.
- **Registrar Navy:** The structural color for the persistent rail, mobile bar, table headings, and institutional framing.

### Secondary

- **Archive Gold:** Marks the institution, deadlines, unread state, and quiet emphasis. It supports rather than competes with the primary action.

### Neutral

- **Warm Paper:** The default application canvas.
- **Raised Paper:** Working records, forms, dialogs, and table bodies.
- **Cool Paper:** Secondary controls and supporting layers.
- **Slate Ink:** Primary text and record structure.
- **Muted Slate:** Explanatory text, metadata, and inactive state.
- **Ledger Line:** Dividers, table rules, and surface borders.

**The Ink Rarity Rule.** Burgundy should identify the current decision or state, not color every interactive element.

**The Paper Continuity Rule.** New surfaces must use semantic paper tokens so light and dark appearances remain parallel.

## Typography

**Display Font:** Newsreader (with Georgia fallback)  
**Body Font:** Urbanist (with sans-serif fallback)

**Character:** Newsreader gives page titles and institutional marks the authority of a printed catalogue. Urbanist keeps tables, forms, navigation, and status language contemporary and highly legible.

### Hierarchy

- **Display:** Page identity and authentication statements; compact line height and balanced wrapping.
- **Title:** Section and brand headings; never used as decorative filler.
- **Body:** Operational content, form guidance, and table cells; keep long explanations near 65–72 characters per line.
- **Label:** Navigation groups, table metadata, and compact context; uppercase is reserved for short structural labels.

**The One Editorial Moment Rule.** Use the serif for hierarchy and identity; controls and data remain sans-serif.

## Layout

Desktop uses a 240px persistent navigation rail beside a flexible content canvas. Page content opens with a masthead and a fine rule, then expands to the full available width for records, calendars, and tables. Spacing follows an 8px-derived rhythm, with 24px as the normal section interval.

At 62em and below, the rail becomes a full-width sticky bar and drawer. Content padding contracts without changing information order. At 48em and below, titles, workflow steps, authentication, and working surfaces use tighter mobile spacing. Horizontal overflow belongs inside tables and workflow ribbons, never on the page itself.

## Elevation & Depth

The system is flat by default. Borders, tonal paper layers, and the contrast between the navy shell and paper canvas establish depth. Shadows are reserved for transient overlays, the authentication card, and selected segmented controls.

### Shadow Vocabulary

- **Overlay lift:** A broad, low-opacity navy shadow for dialogs and the authentication card.
- **Control lift:** A tight shadow for the selected appearance-mode segment.

**The Flat Record Rule.** A record at rest uses a border or tonal change, not a decorative shadow.

## Shapes

Corners are restrained and functional: 7px for buttons, fields, and active navigation; 10px for records; 14px for larger dialogs; and 18px only for exceptional containers. The 6px theme step remains available for compact badges. Circular geometry belongs to avatars, unread dots, and numbered workflow steps. Fine borders and straight section rules preserve the ledger character.

## Components

### Buttons

- **Shape:** Compact controls with a 7px corner.
- **Primary:** Burgundy ink with raised-paper text and medium horizontal padding.
- **Hover / Focus:** Darken one ink step on hover; use a visible three-pixel semantic focus ring.
- **Secondary / Ghost:** Preserve neutral paper and use text or fine borders; do not introduce unrelated accent colors.

### Chips

- **Style:** Quiet tonal fills with readable text and small corners.
- **State:** Pair status color with explicit wording; never rely on hue alone.

### Cards / Containers

- **Corner Style:** Record-like rather than pill-like.
- **Background:** Semantic raised paper over the warm-paper canvas.
- **Shadow Strategy:** Flat at rest.
- **Border:** One-pixel ledger line where separation is needed.
- **Internal Padding:** Usually 16px for compact records and 24px for primary work surfaces.

### Inputs / Fields

- **Style:** Raised-paper fill, ledger border, 7px corner, and consistent medium height.
- **Focus:** Burgundy border with a visible semantic ring.
- **Error / Disabled:** Use explicit text and preserve contrast; disabled state remains readable.

### Navigation

The desktop rail groups destinations by role and responsibility. Links are full-row targets with an icon, text label, and paper active state. Mobile keeps the same groups inside a drawer and exposes current page context in the sticky bar.

### Workflow Ribbon

Courses, Slots, and Review form a horizontal record of progress. The current step uses burgundy and a gold underline; completed steps remain actionable, future steps remain legible but inactive. The ink-slide transition is brief and removed when reduced motion is requested.

## Do's and Don'ts

### Do:

- **Do** begin every routed workspace with the shared masthead and accurate page context.
- **Do** use semantic surface and text tokens for every new light/dark surface.
- **Do** keep statuses, deadlines, constraints, and next actions explicit in words.
- **Do** place dense records in responsive tables or scroll containers.
- **Do** preserve explicit in-app return routes for multi-step workflows.

### Don't:

- **Don't** rebuild the portal as interchangeable KPI cards under a generic top navigation.
- **Don't** add gradients, ornamental glass, or shadows to static records.
- **Don't** use serif type for controls, tables, or long operational copy.
- **Don't** rely on color alone for workflow or request status.
- **Don't** hardcode white surfaces or dark text outside semantic tokens.
