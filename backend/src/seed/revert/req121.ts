import { Notification } from "../../modules/notifications/Notification.js";
import { sendAdvisingDeadlineEmails } from "../../modules/notifications/notification.route.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { UNIVERSITY_TIME_ZONE } from "../../modules/terms/term.utils.js";

// Req 121: Advisors and Coordinators are reminded about advising schedules that are
// still open when the active term's advising deadline is within 48 hours (see
// notification.route.ts). The reminder window is measured in whole days (a deadline
// stays open until 23:59 Cairo time on its day), so a deadline cannot open it at an
// exact minute. This script therefore does the timing itself:
//   1. at once: moves the active term's advising deadline 30 days out (outside the
//      window, so nothing fires early) and deletes the earlier reminder notifications,
//   2. waits 3 minutes (keep this command running; Ctrl+C leaves it in step 1's state),
//   3. then sets the deadline to tomorrow (inside the window) and runs the same check
//      as saving a new deadline in the term settings: every Advisor and Coordinator
//      with open schedules gets the reminder notification and the email.
// Only the deadline and the reminder notifications are touched.
const WAIT_MINUTES = 3;
const DAY_MS = 24 * 60 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const cairo = (date: Date) => date.toLocaleString("en-GB", { timeZone: UNIVERSITY_TIME_ZONE });

export async function revertReq121(): Promise<string[]> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("There is no active academic term; run `npm run seed` first");

    // updateOne skips the term's date validation on purpose: only the deadline moves.
    const far = new Date(Date.now() + 30 * DAY_MS);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: far } });
    const cleared = await Notification.deleteMany({
        "link.kind": "advising-deadline",
        "link.id": term._id.toString(),
    });
    console.log(
        `  - deadline for ${term.name} moved to ${cairo(far)} (Cairo); deleted ${cleared.deletedCount} earlier reminder(s)`,
    );

    for (let left = WAIT_MINUTES; left > 0; left--) {
        console.log(`  - reminder in ${left} minute${left === 1 ? "" : "s"}... (keep this running)`);
        await sleep(60_000);
    }

    const near = new Date(Date.now() + DAY_MS);
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: near } });
    // The same check the term settings run when a deadline is saved.
    await sendAdvisingDeadlineEmails();

    return [
        `deadline set to ${cairo(near)} (Cairo), inside the 48-hour window`,
        "reminder notifications created and emails sent to every Advisor and Coordinator with open schedules",
    ];
}
