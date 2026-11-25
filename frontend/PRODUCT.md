# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Everyone at the GUC Faculty of Media Engineering and Technology (MET/DMET) who takes part in scheduling and advising, treated as equally important at the shared sign-in:

- **Students:** plan and register their semester, swap slots, follow their degree and graduation plan, and work with their advisor.
- **Advisors:** guide assigned students, review advising requests and graduation plans.
- **Instructors:** see the offerings and slots they teach.
- **Coordinators:** review requests such as extra hours and slot changes.
- **Administrators:** run terms, the course catalogue, course offerings and their slots, users and financial records.

All roles sign in through the same page with their university email.

## Product Purpose

GUC Schedule (the "University Schedule Management System") is the place where a GUC semester is planned and run: course offerings and their lecture, tutorial and lab slots are set up, students build clash-free schedules, and the requests, approvals and advising around scheduling happen in one system. Success means a student can get a workable schedule and the guidance they need without paper forms or back-and-forth, and staff can manage offerings and approvals in one place.

## Positioning

Presented as GUC's own scheduling system ("GUC Schedule"), built around how GUC actually runs a term: lecture groups shared by up to eight tutorials, tutorial and lab sessions, MET/DMET eligibility by semester, standard schedule groups, extra-hours and exit-exam requests, and advisor assignments. The course-project origin (CSEN704/DMET706 Advanced Computer Lab) stays out of the UI.

## Operating Context

- Used around the academic calendar: term setup, offering publication, registration, swaps and slot changes, advising sessions, graduation planning.
- Campus life at GUC is part of the identity: the GUC bus and the lecture-hall board (projector screen over a green chalkboard) are factual parts of the students' and staff's day.
- Sign-in is by GUC email and password; accounts are created by the university (no self sign-up). Password reset is by emailed one-time code.

## Capabilities and Constraints

- Roles: Student, Advisor, Instructor, Coordinator, Administrator, each with its own home and navigation.
- Student features: schedule and schedule history, swap requests and available swaps, slot-change requests, academic history and transcript, graduation plan, my advisor, my courses, exit-exam requests, wallet, notifications, calendar integration, bachelor topics.
- Staff features: course offerings (groups, tutorials, labs, rooms, capacity, publish state), terms, course catalogue, student directory, user management, advisor assignments, extra-hours, removal and slot-change review, financial records, schedule templates.
- Stack: React + Vite + Mantine frontend, Express + MongoDB backend, shared Zod schemas; the Urbanist font is self-hosted.
- Local development keeps a hidden test-account picker on the sign-in page (development builds only).

## Brand Commitments

- Name: "GUC Schedule". Copyright line: "© German University in Cairo".
- The animated GUC bus on the sign-in page stays (and stays pausable).
- The motivational messages in `src/assets/motivation-messages.json` are part of the product voice: short, encouraging, practical.
- Voice: plain and helpful; error messages say what went wrong and what to do.

## Evidence on Hand

- `src/assets/guc-bus.png`: the GUC bus illustration.
- A photo of a GUC lecture-hall board (pull-down projector screen over a green chalkboard), supplied by the team for the sign-in page.
- `src/assets/motivation-messages.json`: 63 messages, 49 of them general (no placeholders or student targeting).
- No real usage numbers, testimonials or press exist; none may be invented.

## Product Principles

1. One system for the whole term: every role finds its scheduling work in the same place.
2. GUC-specific over generic: model and show the way GUC actually runs lectures, tutorials, labs and approvals.
3. Every role counts equally at the door; role-specific depth comes after sign-in.
4. Help, not just records: guidance, clear next steps and encouragement are part of the product.
