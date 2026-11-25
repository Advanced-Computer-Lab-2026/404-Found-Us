import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { isBeforeDeadline } from "../../modules/terms/term.utils.js";
import { StudentSchedule } from "../../modules/schedules/StudentSchedule.js";
import { isCompletedDraft } from "../../modules/schedules/scheduleAccess.js";
import { SlotChangeRequest } from "../../modules/slotChanges/SlotChangeRequest.js";
import { Notification } from "../../modules/notifications/Notification.js";
import { User } from "../../modules/users/User.js";

// Req 119: the assigned Advisor is notified when their student submits or
// withdraws a slot-change request. For advising1, whose seeded schedule is
// complete and Ready for Student Review, this:
//   1. opens the advising deadline on the active term when it is missing or past
//      (a missing deadline counts as closed, and slot changes need it open),
//   2. deletes the student's earlier slot-change requests and their notifications,
//   3. puts the schedule and the student's workflow back to Ready for Student Review.
// Only this student's records are touched, apart from the term's deadline.
export const DEMO_STUDENT = "advising1@student.guc.edu.eg";
const DEADLINE_DAYS = 30;

export async function revertReq119(): Promise<string[]> {
    const student = await User.findOne({ email: DEMO_STUDENT, role: "Advising Student" });
    if (!student?.student) throw new Error(`${DEMO_STUDENT} not found; run \`npm run seed\` first`);

    const advisor = student.student.assignedAdvisorId
        ? await User.findById(student.student.assignedAdvisorId)
        : null;
    if (advisor?.role !== "Advisor")
        throw new Error(`${DEMO_STUDENT} has no assigned Advisor to notify`);

    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("There is no active academic term; run `npm run seed` first");

    const log: string[] = [];
    if (isBeforeDeadline(term.advisingDeadline)) {
        log.push(`advising deadline already open for ${term.name}`);
    } else {
        const deadline = new Date(Date.now() + DEADLINE_DAYS * 24 * 60 * 60 * 1000);
        await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: deadline } });
        log.push(`advising deadline for ${term.name} set to ${deadline.toDateString()}`);
    }

    const earlier = await SlotChangeRequest.find({ studentId: student._id, termId: term._id });
    const notifications = await Notification.deleteMany({
        "link.kind": "slot-change-request",
        "link.id": { $in: earlier.map((request) => request._id.toString()) },
    });
    await SlotChangeRequest.deleteMany({ _id: { $in: earlier.map((request) => request._id) } });
    log.push(
        `deleted ${earlier.length} request(s) and ${notifications.deletedCount} notification(s)`,
    );

    const schedule = await StudentSchedule.findOne({
        studentId: student._id,
        termId: term._id,
        kind: "advising",
    });
    if (!schedule || !isCompletedDraft({ ...schedule.toObject(), status: "ready_for_review" }))
        throw new Error(`${DEMO_STUDENT} has no complete advising schedule; run \`npm run seed\``);
    if (schedule.status !== "ready_for_review") {
        schedule.status = "ready_for_review";
        await schedule.save();
    }

    await User.updateOne(
        { _id: student._id },
        {
            $set: {
                "student.workflow.status": "Ready for Student Review",
                "student.workflow.termId": term._id,
                "student.workflow.updatedAt": new Date(),
            },
            $pull: { "student.workflow.pendingRequestTypes": "Slot Change" },
            $unset: { "student.workflow.blockingStep": "" },
        },
    );
    log.push(`${student.fullName} can request a slot change; ${advisor.fullName} will be notified`);
    return log;
}
