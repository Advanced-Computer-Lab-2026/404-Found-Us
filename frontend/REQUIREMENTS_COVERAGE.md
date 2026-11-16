# Requirements coverage note

Source reviewed: `GUC_316_70_71577_2026-10-05T10_27_22.xlsx`, Functional Requirements sheet.

The workbook contains **129 functional requirements** (Req. 1–129). This frontend redesign preserves the existing API calls and route behavior; it does not invent successful states for backend workflows that do not exist.

## Frontend redesign coverage

- All five supplied roles use one responsive, role-aware application shell: Normal Student, Advising Student, Advisor, Coordinator and Administrator.
- Authentication, profile, notifications, student and advisor directories, academic history, transcript, schedule, swaps, slot-change review, advising draft steps, catalogue, offerings, term management, templates, graduation planning, calendar integration, wallet and pending-work surfaces inherit the Registrar Almanac design system.
- Light, dark and system appearance modes share semantic surface tokens.
- The advising draft uses a visible Courses → Slots → Review workflow ribbon.
- Browser-history-dependent back actions were replaced with explicit application routes on the audited screens.
- The frontend production build and full ESLint gate pass with zero warnings or errors.

## Verified functional blockers outside this frontend-only scope

These are not safe to mark complete without backend work:

- **Req. 82–83:** the backend exposes validation and “Ready for Student Review,” but no complete processing/reopening API and no implemented reopening history service.
- **Req. 84–89 and 91–103:** there is no extra-hours request, approval, settlement, gateway/deferred-charge, receipt, withdrawal, refund or financial-record module/API. Req. 90 wallet viewing exists.
- **Req. 118 and 121:** notification types exist, but extra-hours/payment/reversal notifications cannot be complete while those workflows are absent.
- **Req. 124–127:** the schedule model contains implementation notes for processing/reopening history, but there is no global activity-history API/UI with filter, search and export.
- **Req. 128:** extra-hours financial-record export cannot exist until the financial-record workflow exists.

## Verification status

- Frontend: `npm run build` passes.
- Frontend: full ESLint passes with zero warnings or errors.
- Backend regression suite: **271 passed, 12 failed, 47 skipped**. Failures include advisor workflow fixtures, calendar weekday/timezone expectations, offering-duplicate setup and swap test data. Those failures predate and are independent of the visual redesign, but they prevent a truthful “all requirements fully fulfilled” certification.

The next implementation phase should add the missing backend contracts first, then build the corresponding role-specific frontend screens and acceptance tests.
