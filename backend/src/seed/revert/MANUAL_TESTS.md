# Manual test checklist (run the revert first)

Tick the "Tested" box under a requirement once you have gone through its steps.

    npm run revert -- <number>     # or: npm run revert -- all

## Req 95: extra-hours request status and decision history

- [ ] Tested

Revert: `npm run revert -- 95` (only touches advising1's requests, payments, deferred
charges and wallet; restores the 60 EGP wallet and adds 6 finished demo requests).

1. Log in as `advising1@student.guc.edu.eg` > **Wallet & payments**.
    - The 6 demo requests show every end state: Paid, Rejected, Deferred to Next
      Installment, Refunded, Cancelled (deferred charge removed). The prices follow
      Req 83: repeated-course hours EGP 1,000, new-course hours EGP 800. Open one: its
      history shows only the Coordinator decision and the payment states (Approved,
      Rejected, Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed,
      Cancelled, Refunded).
    - The wallet balance is 60 EGP with five ledger entries.
2. Live flow (the history must grow by itself):
   a. Log in as the student's advisor (`advisor1@guc.edu.eg`) > the student > extra hours;
   submit a request.
   b. Log in as `coordinator@guc.edu.eg` > **Extra Hours Requests**; approve it.
   c. Back as advising1 > **Wallet & payments**: the new request is "Awaiting Payment
   Choice"; pay (wallet or deferral). History now shows Approved, Awaiting Payment
   Choice, then Paid / Deferred.
   d. As the Coordinator, cancel it: the history gains Cancelled / Refunded.
3. Run the revert again to reset before the next demo.

## Req 103-113: graduation plans and exit exams, Advisor and Coordinator

- [ ] Tested

Revert: `npm run revert -- 103` (deletes the graduation plans, exit-exam requests and their
notifications for advising11 Hamada Mahmoud Ali (CS, failed CSEN 703 and CSEN 704), advising12
Shady Khaled Nabil (CS, failed CSEN 701) and advising13 Nadine Ashraf Kamel (DMET, failed
DMET 703, cannot be placed in any term). All are `advisor1@guc.edu.eg`'s students).
Passwords are `Password123!`.

A. Create, draft, edit, delete (Req 103-106), as `advisor1@guc.edu.eg` > **Graduation plans**
1. Open Hamada. Every failed course must be placed in a Winter, Spring or Summer term.
   The page refuses a term where the course is not offered or its prerequisite comes later.
   Place only CSEN 703 and save: it stays a draft ("Resolve before submitting" lists CSEN 704).
2. Change the placement and save again (Req 104). Log in as `advisor2@guc.edu.eg`: Hamada's
   draft is not visible (Req 106); as the Coordinator and as Hamada it is not visible either.
3. Delete the draft (Req 105), then recreate it. Place both courses.

B. Submit and review (Req 107, 110-113)
4. As advisor1, submit the plan. The page becomes read-only; edit and delete are gone (409 if
   forced). Coordinator gets "Graduation plan submitted" (Req 120).
5. Repeat A for Shady (one course) and submit, so two plans are waiting.
6. As `coordinator@guc.edu.eg` > **Graduation plans > Submitted**: both plans appear
   (Req 110). Filter by status, advisor and submission date (Req 111); search by student ID
   `61-09311` and by the Advisor's name or email (Req 112). Private drafts never appear.
7. Open Hamada's plan, reject it with a note. Advisor1 gets "Graduation plan returned" and
   the plan is a draft again. Hamada still sees nothing.
8. Resubmit as advisor1, then accept as the Coordinator with a note: the plan is Accepted,
   advisor1 and Hamada are notified, Hamada's **Graduation plan** shows it (see Req 114).

C. Exit exam (Req 108-109), as advisor1 > Nadine
9. DMET 703 cannot be placed. Submitting without an exit exam is refused ("Assign every failed
   course to a valid term (or get an approved exit exam for it)"). Hamada and Shady, with
   placeable courses, cannot get an exit-exam request.
10. Request an exit exam with a justification. Coordinator gets "Exit-exam request" and
    Nadine is listed as "Exit Exam" pending.
11. As the Coordinator > **Exit-exam requests**: reject it with a note (a note under 5
    characters is refused). Advisor1 must now place the course in a term, which is
    impossible, so request again after running the revert, and approve it this time.
12. With the exit exam approved, advisor1 can submit Nadine's plan, and the Coordinator can
    accept it. A decided request cannot be decided again (409).
13. Withdraw: after the revert, request again as advisor1 and withdraw while pending. The
    Coordinator gets "Exit-exam request withdrawn" and no decision is possible.
14. Run `npm run revert -- 103` to repeat.

## Req 114: the student views their accepted graduation plan

- [x] Tested (all steps: nothing visible as draft, submitted or rejected; accepted plan shown with the Coordinator's note)

Revert: `npm run revert -- 114` (deletes the graduation plans and their notifications for
advising11, Hamada Mahmoud Ali, `advising11@student.guc.edu.eg`, CS semester 8; he is
`advisor1@guc.edu.eg`'s student).

1. As `advising11`: **Graduation plan** shows no accepted plan.
2. As `advisor1@guc.edu.eg` > **Graduation plans** > Hamada: place the failed courses and
   save a draft. As advising11 there is still no plan to see.
3. As the advisor, submit the plan. The Coordinator gets "Graduation plan submitted"
   (Req 120). advising11 still sees nothing.
4. As `coordinator@guc.edu.eg` > **Graduation plans**: reject it with a note. advising11
   gets "Graduation plan returned" (Req 117) but still sees no plan, and the advisor's plan
   is a draft again.
5. Submit again, and accept it with a note. advising11 gets "Graduation plan accepted"
   (Req 117); opening it (or **Graduation plan**) shows the accepted plan, who accepted it
   and the note.
6. Run the revert again to repeat.

## Req 115: the student views the status and response of an exit-exam request

- [ ] Tested

Revert: `npm run revert -- 115` (creates the exit-exam demo student `exit-exam@student.guc.edu.eg`
if missing: 8th semester DMET, advisor1's student, failed DMET 703 that cannot be placed in
any term. Deletes that student's exit-exam requests, graduation plans and notifications).

1. As `exit-exam@student.guc.edu.eg`: **Exit-exam requests** is empty.
2. As `advisor1@guc.edu.eg` > **Graduation plans** > the student: request an exit exam for
   DMET 703 with a justification (at least 10 characters). The Coordinator gets
   "Exit-exam request" (Req 120).
3. As the student: **Exit-exam requests** lists it as pending, with no Coordinator response
   yet.
4. As `coordinator@guc.edu.eg` > **Exit-exam requests**: reject it with a note. The student
   gets an exit-exam decision notification (Req 117); their list shows Rejected and the note.
5. Run the revert, request again, and this time approve it with a note: the student's list
   shows Approved and the note.
6. Run the revert again to repeat.

## Req 118: probation warning email

- [x] Tested (warning email received; no second email on restart)

Revert: `npm run revert -- 118` (clears the "already warned" mark on every Advising Student;
the seed puts `advising3@student.guc.edu.eg` on probation for two consecutive semesters, so
that student is warned again). Then **restart the backend**: the warning is only looked for
at start-up.

1. After the restart, that student's GUC address receives "Academic warning": two
   consecutive probation semesters, possible termination if still on probation the
   following semester, contact your advisor. (With `MAIL_TEST_TO` or `MAIL_TEST_DOMAIN`
   set, the email is redirected to that test inbox.)
2. Restart the backend again: no second email (it is sent once).
3. A student with one probation semester (advising4, 7, 9), or two that are not back to
   back, gets none.

## Req 119: Advisor notified of assignments and slot-change requests

- [x] Tested (assignment, slot-change submit and withdraw notifications received)

Revert: `npm run revert -- 119` (only touches advising1's slot-change requests; opens the
advising deadline on the active term if it is missing or has passed).

1. As `coordinator@guc.edu.eg` > **Assign advisors**: assign a student to
   `advisor1@guc.edu.eg`. The Advisor gets "New advising student assigned"; clicking it
   opens that student.
2. As `advising1@student.guc.edu.eg`: request a slot change for one session. The assigned
   Advisor (`advisor1@guc.edu.eg`) gets "Slot-change request" with the student, course,
   session and slot; clicking it opens the slot-change review page.
3. As advising1, withdraw the request: the Advisor gets "Slot-change request withdrawn".
4. Run the revert again to repeat.

## Req 121: deadline reminder for Advisors and Coordinators

- [ ] Tested

Revert: `npm run revert -- 121`. It moves the active term's advising deadline 30 days out
and deletes the earlier reminder notifications, **waits 3 minutes** (keep the command
running and start recording), then sets the deadline to tomorrow and runs the same check as
saving a deadline in the term settings. `revert all` skips it because of the wait.

The reminder window is the 48 hours before the end of the deadline's day (a deadline stays
open until 23:59 Cairo time on that day), so a deadline cannot open it at an exact minute;
the script times it instead.

1. Before the 3 minutes are up: no reminder in anyone's bell.
2. After: as `advisor1@guc.edu.eg`, the bell shows "Advising deadline approaching" with the
   date and the advisor's own students whose schedule is still open (not processed). As
   `coordinator@guc.edu.eg`, the same reminder lists every open advising schedule.
3. Each of them is also emailed once (with `MAIL_TEST_TO` set, to the test inbox).
4. Students with a processed schedule are not listed.
5. Opening the bell again, or restarting the backend: no second reminder or email.
6. Run the revert again to repeat.
