# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

404 Found Us serves normal students, advising students, advisors, coordinators, and administrators at a university. Students use it to understand and act on their academic journey; staff use it to manage advising and university operations.

## Product Purpose

The portal brings academic scheduling, advising, graduation planning, course administration, payments, requests, notifications, and account access into one role-aware system. Success means each user can quickly see what matters now and move into the relevant workflow without searching across disconnected tools.

## Positioning

The product connects personal academic progress and day-to-day university operations in the same role-aware workspace, adapting the information and actions to the responsibilities of each user.

## Operating Context

- Normal students review schedules, academic history, wallet and payments, notifications, calendar integration, and schedule-swap requests.
- Advising students collaborate with assigned advisors, review advised schedules and advising reasons, manage extra-credit-hour payments, submit slot-change requests, view transcripts, and plan graduation.
- Advisors manage assigned students, prepare schedules and graduation plans, review requests, and follow academic progress.
- Coordinators assign advisors, supervise advising operations, review graduation and exit-exam requests, manage templates, and monitor pending work.
- Administrators manage users, academic terms, courses, offerings, schedules, and other university data.

## Capabilities and Constraints

- The application is a React and TypeScript web app built with Mantine and Tabler Icons.
- The profile is a personal academic and operational dashboard, not only an account-settings page.
- Existing profile, profile-summary, schedule, notifications, logout, and password-reset contracts must remain intact.
- Role checks and supported actions must remain truthful; the interface must not expose unsupported actions or invent data.
- The experience supports loading, empty, API-error, inactive-account, probation, unassigned-advisor, responsive, dark-mode, and selectable-accent-palette states.
- Password reset signs the user out and sends a six-digit verification code to the university email.

## Brand Commitments

The product name is “404 Found Us.” Its voice is clear, calm, trustworthy, concise, and supportive. The interface should feel professional for university staff while remaining welcoming and motivating for students.

## Evidence on Hand

Real product behavior and interface content are implemented in the repository, including the profile page, shared theme tokens, API clients, route structure, and role-aware data models. No external marketing claims, testimonials, or performance evidence were supplied and none should be fabricated.

## Product Principles

- Put the user’s identity, current status, and next meaningful action first.
- Show academic progress or operational responsibility according to role, without empty student-oriented framing for staff.
- Turn alerts and recent events into clear, contextual next steps.
- Preserve user trust through accurate status language, predictable behavior, and restrained visual treatment.
- Keep essential university workflows accessible across desktop, tablet, mobile, light mode, and dark mode.

## Accessibility & Inclusion

Use semantic headings, keyboard-operable controls, visible focus states, sufficient contrast, accessible touch targets, and status indicators that never rely on color alone. Respect reduced-motion preferences and support content overflow at responsive widths.
