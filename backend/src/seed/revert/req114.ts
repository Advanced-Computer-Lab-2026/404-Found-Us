import { GraduationPlan } from "../../modules/graduationPlans/GraduationPlan.js";
import { Notification } from "../../modules/notifications/Notification.js";
import { User } from "../../modules/users/User.js";

// Req 114: an Advising Student views their accepted graduation plan, and only after
// the Coordinator accepted it. Puts the demo student (advising11, Hamada Mahmoud Ali,
// CS semester 8, advisor1's student) back to the start of that flow:
//   1. deletes the student's graduation plans (drafts, submitted and accepted),
//   2. takes the student off the Coordinator's "Graduation Plan Approval" list,
//   3. deletes the notifications those plans produced.
// Only this student's plans are touched.
export const DEMO_STUDENT = "advising11@student.guc.edu.eg";
const PENDING_REQUEST_TYPE = "Graduation Plan Approval";

export async function revertReq114(): Promise<string[]> {
    const student = await User.findOne({ email: DEMO_STUDENT, role: "Advising Student" });
    if (!student) throw new Error(`${DEMO_STUDENT} not found; run \`npm run seed\` first`);

    const plans = await GraduationPlan.find({ studentId: student._id }).select("_id");
    const planIds = plans.map((plan) => plan._id);
    await GraduationPlan.deleteMany({ _id: { $in: planIds } });
    const notifications = await Notification.deleteMany({
        "link.kind": "graduation-plan",
        "link.id": { $in: planIds.map(String) },
    });
    await User.updateOne(
        { _id: student._id },
        { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
    );

    return [
        `deleted ${planIds.length} plan(s) and ${notifications.deletedCount} notification(s)`,
        `${student.fullName} (${student.student?.studentId}) has no graduation plan`,
    ];
}
