import { Notification } from "../../modules/notifications/Notification.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { UNIVERSITY_TIME_ZONE } from "../../modules/terms/term.utils.js";

// Req 121: Advisors and Coordinators are reminded about advising schedules that are
// still open when the active term's advising deadline is within 48 hours (see
// notification.route.ts). This moves the active term's advising deadline to 3 minutes
// from now, and deletes the earlier reminder notifications, so the reminder can be
// seen again. Only the deadline and those notifications are touched.
//
// The reminder is created when an Advisor or Coordinator opens their notifications,
// and emailed by the backend's start-up check (then every 12 hours), so restart the
// backend to get the email. Moving a deadline is also what makes the next reminder
// new: each reminder is keyed on the exact deadline.
//
// A deadline stays open until 23:59 Cairo time on its calendar day, so 3 minutes from
// now does not close anything for hours: it only starts the reminder.
const MINUTES = 3;

export async function revertReq121(): Promise<string[]> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("There is no active academic term; run `npm run seed` first");

    const deadline = new Date(Date.now() + MINUTES * 60_000);
    // updateOne skips the term's date validation on purpose: only the deadline moves.
    await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: deadline } });

    const reminders = await Notification.deleteMany({
        "link.kind": "advising-deadline",
        "link.id": term._id.toString(),
    });

    const when = deadline.toLocaleString("en-GB", { timeZone: UNIVERSITY_TIME_ZONE });
    return [
        `advising deadline for ${term.name} set to ${when} (Cairo), ${MINUTES} minutes from now`,
        `deleted ${reminders.deletedCount} earlier reminder notification(s)`,
        "open the notification bell as advisor1 or the Coordinator, or restart the backend to send the emails",
    ];
}
