# Evaluation test plan: graduation plans, exit exams, notifications, history, exports

Scope: **Item 4** (reqs 103–115) and **Item 6** (reqs 117–127). Expected results come from the
requirement text in the course spreadsheet, so nothing in it should be missing.

## Before every recording

1. `cd backend && npm run seed:eval` resets the local database (this also logs everyone out).
2. For the requirement being tested, run its fixture: `npm run revert -- <103|114|118|119|121|95>` (not 115).
3. Restart `npm run dev` if the test says so (Req 118 and the Req 121 email are sent at start-up).
4. Start the screen recording **on the login page**, so the account used is visible.
5. Name the file `<Test ID>_<short-title>.mp4` and write that name in the Recording column.

All passwords: `Password123!`. In the checklists, ☐ means "must be seen in the recording".

## Accounts

| Account | Role | Used for |
|---|---|---|
| `advisor1@guc.edu.eg` | Advisor | creates plans, requests exit exams (owns advising11, 12, 13 and the exit-exam student) |
| `advisor2@guc.edu.eg` | Advisor | negative case: must not see advisor1's drafts |
| `coordinator@guc.edu.eg` | Coordinator | decides plans and exit exams, dashboard, history, exports |
| `admin@guc.edu.eg` | Administrator | history and export access |
| `advising11@student.guc.edu.eg` | Advising Student, CS sem 8, failed CSEN 703 + 704 | plan with two courses |
| `advising12@student.guc.edu.eg` | Advising Student, CS sem 8, failed CSEN 701 (cannot be placed: only offered in Winter, and Winter is full) | exit exam, and the student-side exit-exam view (Req 115) |
| `advising13@student.guc.edu.eg` | Advising Student, DMET sem 8, failed DMET 703 (can be placed) | second plan, and negative cases |
| `normal1@student.guc.edu.eg` | Normal Student | negative case for notifications |

---

# Part A: Graduation plans and exit exams (Reqs 103–115)

Fixture: `npm run revert -- 103` (it resets advising11, 12 and 13). Do **not** use `revert 115`: it fails on the eval database (see G-6).

| ID | Req | Account | Steps | Expected (checklist) | Result | Recording |
|---|---|---|---|---|---|---|
| A-01 | 103, 106 | advisor1 | Graduation plans → open advising11. Place only CSEN 703 in a valid term and save. | ☐ Every failed course is listed to be placed in Winter, Spring or Summer<br>☐ The plan saves as a draft<br>☐ CSEN 704 is listed under "Resolve before submitting" | | |
| A-02 | 103 (negative) | advisor1 | In advising11's plan, place a course in a term where it is not offered, and one before its prerequisite. | ☐ Both placements are refused, with a reason<br>☐ A term cannot exceed the student's credit-hour limit | | |
| A-03 | 104 | advisor1 | Change the placement on the saved draft and save again. | ☐ The change is stored<br>☐ The plan is still a draft | | |
| A-04 | 106 | advisor2, coordinator, advising11 | Look for advising11's draft in each account. | ☐ advisor2 cannot see it<br>☐ The Coordinator cannot see it<br>☐ The student cannot see it | | |
| A-05 | 105 | advisor1 | Delete the draft, then create it again and place both courses. | ☐ The draft is removed<br>☐ A new plan can be created | | |
| A-06 | 107 | advisor1 | Submit the complete plan. Then try to edit and delete it. | ☐ The plan becomes read-only<br>☐ Edit and delete are gone (forcing it returns 409)<br>☐ The Coordinator gets "Graduation plan submitted" | | |
| A-07 | 107 (negative) | advisor1 | Try to submit advising11's plan with one course still unplaced. | ☐ Submission is refused<br>☐ The message says to assign every failed course or get an approved exit exam | | |
| A-08 | 110 | advisor1, advisor2, coordinator | Submit plans for advising11 and advising13. Open Graduation plans → Submitted in each account. | ☐ advisor1 sees the plans they submitted<br>☐ advisor2 does not see advisor1's plans<br>☐ The Coordinator sees all submitted plans<br>☐ Private drafts never appear in Submitted | | |
| A-09 | 111 | coordinator | Filter submitted plans by status, by Advisor, by submission date, then combined, then clear. | ☐ Each filter narrows the list correctly<br>☐ Combined filters work and can be cleared<br>☐ Private drafts are excluded | | |
| A-10 | 112 | coordinator | Search by student ID `61-09311`, by the Advisor's name, and by the Advisor's email. | ☐ Each search finds the matching plan<br>☐ A search with no match shows an empty state | | |
| A-11 | 113 (reject) | coordinator, advisor1, advising11 | Open advising11's plan and reject it with a note. | ☐ The plan returns to advisor1 as a private draft<br>☐ advisor1 gets "Graduation plan returned"<br>☐ The student still sees no plan<br>☐ The advisor can correct and resubmit | | |
| A-12 | 113 (accept), 114 | coordinator, advising11 | Resubmit, then accept with a note. Check advising11's Graduation plan page. | ☐ Status is Accepted<br>☐ advisor1 and the student are notified<br>☐ The student sees the plan, who accepted it and the note<br>☐ Before acceptance (draft, submitted, rejected) the student saw nothing | | |
| A-13 | 108 | advisor1 | Open advising12 (CSEN 701 cannot be placed) and request an exit exam. | ☐ The request needs a justification (at least 10 characters)<br>☐ The Coordinator gets "Exit-exam request"<br>☐ advising12 is listed as Exit Exam pending | | |
| A-14 | 108 (negative) | advisor1 | Try to request an exit exam for advising11 and advising13. | ☐ Both are refused, because their courses can be placed | | |
| A-15 | 109 (reject) | coordinator | Reject advising12's request: first with a note under 5 characters, then with a valid note. Try to decide it again. | ☐ A very short note is refused<br>☐ The valid rejection is stored<br>☐ A decided request cannot be decided again (409) | | |
| A-16 | 109 (approve), 103, 107 | coordinator, advisor1 | Run `revert 103`, request again, approve it. Then submit advising12's plan and accept it. | ☐ After approval, advisor1 can submit the plan with CSEN 701 as an exit exam<br>☐ Without approval, the same submission was refused<br>☐ The Coordinator can accept the plan | | |
| A-17 | 115 | advising12, advisor1, coordinator | Run `revert 103`. Student: open Exit-exam requests. Advisor requests one. Coordinator rejects with a note. Run the revert again, request again, approve. | ☐ The list is empty at first<br>☐ After the request it shows pending, with no response yet<br>☐ After rejection it shows Rejected and the note<br>☐ After approval it shows Approved and the note | | |

---

# Part B: Notifications, history and export (Reqs 117–127)

| ID | Req | Account | Steps | Expected (checklist) | Result | Recording |
|---|---|---|---|---|---|---|
| B-01 | 117 | advising11, advising12 | During A-11, A-12 and A-17, open the notification bell in the student account. | ☐ "Graduation plan returned" on rejection<br>☐ "Graduation plan accepted" on acceptance<br>☐ An exit-exam decision notification<br>☐ Opening one goes to the right page<br>☐ The unread count drops when read | | |
| B-02 | 117 (negative) | normal1, advising13 | After B-01, open the bell in a Normal Student and in another advising student. | ☐ normal1 has no advising-only events<br>☐ advising12 has none of advising11's events | | |
| B-03 | 118 | advising3 (email) | `revert 118`, restart the backend. Check the inbox (or `MAIL_TEST_TO`). Restart again. | ☐ "Academic warning" arrives at the student's GUC address<br>☐ It states two consecutive probation semesters and the termination risk<br>☐ A second restart sends nothing<br>☐ advising4, 7 and 9 (one probation semester) get none | | |
| B-04 | 119 | coordinator, advisor1, advising1 | `revert 119`. Assign a student to advisor1. As advising1, request a slot change, then withdraw it. | ☐ "New advising student assigned" appears, and clicking opens the student<br>☐ "Slot-change request" shows student, course, session and slot, and opens the review page<br>☐ "Slot-change request withdrawn" appears | | |
| B-05 | 120 | coordinator | During A-06 and A-13, open the Coordinator's bell. | ☐ "Graduation plan submitted"<br>☐ "Exit-exam request"<br>☐ Each opens the item that needs action<br>☐ Mandatory-course removal, extra-hours and reversal notifications: **not covered here** (other fixtures) | | |
| B-06 | 121 | coordinator, advisor1 | `revert 121` (sets the deadline 3 minutes from now). Open the bell as advisor1 and as the Coordinator. Restart the backend. Open the bell again. | ☐ "Advising deadline approaching" with the date and the count of open schedules<br>☐ advisor1 lists only their own students (advising5 and 6 are processed and absent); the Coordinator lists every open one<br>☐ The email arrives once per person after the restart<br>☐ A second restart, or opening the bell again, adds nothing<br>☐ Running the revert again sends one new reminder | | |
| B-07 | 122 | coordinator | Open `/pending-work`. | ☐ Totals match the 16 students<br>☐ Students grouped by student type, by request type and by Advisor<br>☐ Each student shows workflow status and blocking step<br>☐ No control changes a status<br>☐ Normal-student swap states appear: **only "Schedule Assigned" exists in the seed** | | |
| B-08 | 123 | coordinator, admin | Open `/schedule-history`, then one student's history from their details. **Needs fixtures (G-1).** | ☐ Each entry shows student ID, action, schedule version, staff full name, GUC email and role, date and time<br>☐ Reopening entries show their reason<br>☐ The global page lists all advising students<br>☐ A student's own history lists only that student | | |
| B-09 | 124 | coordinator, admin | Filter the history by action type, by date range, and both together. **Needs G-1.** | ☐ The action filter narrows correctly<br>☐ The date range is inclusive at both ends<br>☐ A start date after the end date is rejected<br>☐ Filters can be cleared | | |
| B-10 | 125 | coordinator, admin | Search by student ID, by student name, by staff name and by staff email. **Needs G-1.** | ☐ Each search finds the right entries<br>☐ Special characters like `.` and `(` are matched literally<br>☐ No match shows an empty state | | |
| B-11 | 126 | coordinator, admin, advisor1 | Apply a filter, then export the displayed history. **Needs G-1.** | ☐ A PDF downloads<br>☐ It contains only the filtered rows, with the same columns<br>☐ Coordinator and Administrator can export<br>☐ An Advisor cannot reach the history or export | | |
| B-12 | 127 | coordinator, admin | **Needs fixtures (G-3).** Open `/financial-records`, filter (date, settlement option, status), export. | ☐ A PDF downloads<br>☐ It holds exactly the records matching the filter<br>☐ Different statuses are covered (Paid, Deferred, Refunded, Cancelled)<br>☐ Only Coordinator and Administrator can export | | |

---

# Seed gaps found while writing this plan

| # | Gap | Affects | Proposed fix |
|---|---|---|---|
| G-1 | The eval database has **no schedule history entries** (`advisingschedulehistories` is empty). | B-08, B-09, B-10, B-11 | Add a fixture creating Processed and Reopened entries by advisor1 and the Coordinator, for several students, on different dates, with reopening reasons. |
| G-2 | Normal-student swap states other than "Schedule Assigned" don't exist (that is item 5). | B-07 (part) | Leave out, or ask for item 5 to be included. |
| G-3 | **No financial records exist.** `revert 95` creates 6 extra-hours requests (3 Approved, 1 Rejected, 2 Cancelled) but **0 payment records and 0 deferred charges**, and the financial-records page reads those. | B-12 (and Req 98–102) | Add a fixture creating payment records and deferred charges: Paid, Deferred, Refunded and Cancelled, for different students and dates. |
| G-4 | Reminder window for Req 121: the active term's advising deadline is within 48 hours (the day before plus the deadline day). | B-06 | Resolved: `revert 121` sets the deadline 3 minutes ahead. The seed deadline is 30 days out. |
| G-5 | `revert 95`, `103`, `114`, `118` and `119` run cleanly on the eval database (checked). | Part A, B-03, B-04 | None. |
| G-6 | **`revert 115` crashes**: it creates an "exit-exam" student with ID `61-09313`, which advising13 already has. | A-17 | Use advising12 in the plan (done). Optionally delete or fix `revert/req115.ts`. |
