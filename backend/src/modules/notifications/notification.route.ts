import { Router } from "express";
import { z } from "zod";
import { Notification } from "./Notification.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";
import { sendAdvisingDeadlineReminderEmail } from "../../utils/mailer.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AcademicTerm, type AcademicTermDocument } from "../terms/AcademicTerm.js";
import { UNIVERSITY_TIME_ZONE, endOfDeadlineDay } from "../terms/term.utils.js";
import { User, type UserDocument } from "../users/User.js";

export const notificationRouter = Router();

// ---------------------------------------------------------------------------
// Req 121: remind Advisors and Coordinators the day before the advising
// deadline about advising schedules that are still open (not processed).
// Each person gets one reminder notification and one email. The notification
// is created when they open their notifications or by the 12-hour email check
// (index.ts), whichever comes first; its emailedAt field records the email.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60_000;
const MAX_EMAILED_STUDENTS = 10;

/** The active term, if its advising deadline is tomorrow or today (and not passed). */
async function termWithDeadlineTomorrow(now: Date): Promise<AcademicTermDocument | null> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term?.advisingDeadline) return null;

    // endOfDeadlineDay is 23:59 Cairo time on the deadline day, so the last
    // 48 hours are the day before plus the deadline day itself.
    const msLeft = endOfDeadlineDay(term.advisingDeadline).getTime() - now.getTime();
    return msLeft >= 0 && msLeft <= 2 * DAY_MS ? term : null;
}

/** "Name (64-12345)" for each open schedule: an Advisor's own students, or all for a Coordinator. */
async function openSchedulesFor(staff: UserDocument, term: AcademicTermDocument): Promise<string[]> {
    const students = await User.find({
        role: "Advising Student",
        isActive: true,
        ...(staff.role === "Advisor" ? { "student.assignedAdvisorId": staff._id } : {}),
    }).sort({ fullName: 1 });

    const processed = await StudentSchedule.find({ termId: term._id, status: "processed" }).distinct(
        "studentId",
    );
    const processedIds = new Set(processed.map(String));

    return students
        .filter((student) => !processedIds.has(student._id.toString()))
        .map((student) => `${student.fullName} (${student.student?.studentId ?? "unknown"})`);
}

function reminderIntro(term: AcademicTermDocument, openCount: number): string {
    const date = term.advisingDeadline!.toLocaleDateString("en-GB", {
        timeZone: UNIVERSITY_TIME_ZONE,
        dateStyle: "full",
    });
    const schedules = openCount === 1 ? "1 advising schedule is" : `${openCount} advising schedules are`;
    return `The advising deadline is ${date}. ${schedules} still open:`;
}

/** One key per person and deadline, so moving the deadline allows one new reminder. */
function reminderKey(term: AcademicTermDocument, user: UserDocument): string {
    return `advising-deadline:${term._id.toString()}:${term.advisingDeadline!.toISOString()}:${user._id.toString()}`;
}

/** Creates this person's reminder notification unless it already exists. */
async function ensureReminderNotification(
    user: UserDocument,
    term: AcademicTermDocument,
    open: string[],
): Promise<void> {
    await Notification.updateOne(
        { dedupeKey: reminderKey(term, user) },
        {
            $setOnInsert: {
                userId: user._id,
                type: "SCHEDULE",
                title: "Advising deadline approaching",
                body: `${reminderIntro(term, open.length)} ${open.join(", ")}.`,
                link: { kind: "advising-deadline", id: term._id.toString() },
                isRead: false,
            },
        },
        { upsert: true },
    );
}

/** Portal half: runs when an Advisor or Coordinator opens their notifications. */
async function addDeadlineReminderIfDue(user: UserDocument): Promise<void> {
    if (user.role !== "Advisor" && user.role !== "Coordinator") return;

    const term = await termWithDeadlineTomorrow(new Date());
    if (!term) return;
    if (await Notification.exists({ dedupeKey: reminderKey(term, user) })) return;

    const open = await openSchedulesFor(user, term);
    if (open.length > 0) await ensureReminderNotification(user, term, open);
}

/**
 * Email half, called every 12 hours from index.ts so it arrives even when the
 * portal is not open. Every run looks at every Advisor and Coordinator, so
 * someone who only becomes relevant later (a new Coordinator, an Advisor's
 * first assigned student) is still emailed on the next run. Each person is
 * emailed once, tracked by emailedAt on their reminder notification.
 * `now` is only passed by tests.
 */
export async function sendAdvisingDeadlineEmails(now: Date = new Date()): Promise<void> {
    const term = await termWithDeadlineTomorrow(now);
    if (!term) return;

    const staff = await User.find({ role: { $in: ["Advisor", "Coordinator"] }, isActive: true });
    for (const member of staff) {
        const open = await openSchedulesFor(member, term);
        if (open.length === 0) continue;

        await ensureReminderNotification(member, term, open);

        // Claim the email before sending, so it never goes out twice.
        const claimed = await Notification.updateOne(
            { dedupeKey: reminderKey(term, member), emailedAt: { $exists: false } },
            { $set: { emailedAt: now } },
        );
        if (claimed.modifiedCount === 0) continue;

        const listed = open.slice(0, MAX_EMAILED_STUDENTS);
        try {
            await sendAdvisingDeadlineReminderEmail({
                to: member.email,
                fullName: member.fullName,
                intro: reminderIntro(term, open.length),
                students: listed,
                more: open.length - listed.length,
            });
        } catch (error) {
            console.error(`[reminders] Advising deadline email to ${member.email} failed`, error);
            // Release the claim so the next 12-hour check tries again.
            await Notification.updateOne(
                { dedupeKey: reminderKey(term, member) },
                { $unset: { emailedAt: 1 } },
            );
        }
    }
}

notificationRouter.use(requireAuth);

function formatNotification(n: InstanceType<typeof Notification>) {
    return {
        id: n._id,
        type: n.type,
        title: n.title,
        body: n.body,
        message: n.title ? `${n.title}: ${n.body}` : n.body,
        link: n.link,
        isRead: n.isRead,
        readAt: n.readAt,
        createdAt: n.createdAt,
    };
}

notificationRouter.get("/", async (req, res) => {
    await addDeadlineReminderIfDue(req.user!);

    const notifications = await Notification.find({ userId: req.user!._id }).sort({ createdAt: -1 });

    res.json({
        notifications: notifications.map(formatNotification),
    });
});

const idParamSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/),
});

notificationRouter.patch("/:id/read", validate({ params: idParamSchema }), async (req, res) => {
    const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, userId: req.user!._id },
        { isRead: true, readAt: new Date() },
        { returnDocument: "after" },
    );

    if (!notification) {
        res.status(404).json({ error: "Notification not found" });
        return;
    }

    res.json({
        notification: formatNotification(notification),
    });
});
