---
version: 1
slug: "src-pages-loginpage-tsx"
primary_target: "src/pages/LoginPage.tsx"
related_targets: ["src/pages/LoginPage.css"]
---

## Scope

Sign-in page (`/login`). Mode: Operate (the visitor signs in), with one authored arrival moment. Every role signs in here and counts equally.

## Audience, task, constraints

- Students, advisors, instructors, coordinators and administrators sign in with their GUC email and password.
- Keep: email + password form, forgot-password link (carrying the typed email), sign-in errors, the copyright line, the pausable GUC bus, the dev-only test-account picker (invisible corner button in the sign-in panel, and double-click on the "GUC Schedule" plate). Removed by the user: subtitle, security note, visible lock icon, board frame (except the rail between screen and slate).
- Show one general motivational message from `src/assets/motivation-messages.json`.
- The board photo is the team's own lecture-hall board; the manufacturer logo is removed.

## Direction contract

THESIS: GUC's own lecture-hall board tells every visitor what GUC Schedule does, one board at a time: the projector screen unrolls with a slide and the chalkboard is written with that lecture, beside a plain sign-in card. It refuses the gradient panel with fake app previews.

OWN-WORLD: No board frame (user request): a matte projector screen with black masking borders and a weighted bottom bar above a green slate in the real chalkboard texture cropped from the team's board photo, both on the photo's off-white wall (#fbfbfb) inside the card. Chalk writing in Kalam, off-white with soft grain. The sign-in card keeps the app's Urbanist and brand blue Mantine inputs, so the projected slides and the card read as the same app.

STORY: The visitor sees their lecture hall, flips through what the system does for every role, and signs in on the card beside it.

FIRST VIEWPORT: Restored card layout (user request after the first build): a rounded card in the page, the board slideshow on the left (about 60% of the card) on the photo's wall colour, the white sign-in panel on the right with a centred "Welcome back" (no subtitle, no security note, no lock icon, per the user), stacked email and password, Forgot password, Sign in and the copyright line. Each board: the screen shows that board's projected slide (title and one sentence), the chalkboard its lecture (title and four features in two columns); the fifth board carries today's motivational note. Arrows and dots under the board; swipe on touch. The GUC bus laps the whole card in a lane around it. Below 900px the board sits above the form in one column.

FORM: Pinned by the user ("3 · Screen rolls down", then "the login card on the right and the board on the left, let the board be slidable with new features on each board, the bus moving around the whole card"); the user supplied the GUC lecture-hall board image: "write onto it the data needed of what our website does". Signature interaction: each board unrolls its screen from the housing (bottom edge first), then its chalk lines write themselves; boards advance every 8s, held while hovered or focused; reduced motion shows boards at rest and never advances. seed: none (pinned) "3 · Screen rolls down"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
