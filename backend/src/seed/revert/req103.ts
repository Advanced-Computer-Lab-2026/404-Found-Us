import { ExitExamRequest } from "../../modules/graduationPlans/ExitExamRequest.js";
import { GraduationPlan } from "../../modules/graduationPlans/GraduationPlan.js";
import { Notification } from "../../modules/notifications/Notification.js";
import { User } from "../../modules/users/User.js";

// Req 103-113: the Advisor's graduation-plan and exit-exam flow, and the Coordinator's
// review of it. Puts the three graduation demo students (all advisor1's, semester 8)
// back to the start of that flow:
//   advising11  Hamada Mahmoud Ali   CS    failed CSEN 703, CSEN 704  (plan with two courses)
//   advising12  Shady Khaled Nabil   CS    failed CSEN 701            (plan with one course)
//   advising13  Nadine Ashraf Kamel  DMET  failed DMET 703            (exit-exam candidate)
// For each student this:
//   1. deletes their graduation plans (drafts, submitted, accepted) and exit-exam requests,
//   2. takes them off the "Graduation Plan Approval" and "Exit Exam" pending lists,
//   3. deletes the notifications those plans and requests produced.
// Only these three students' records are touched.
export const DEMO_STUDENTS = [
    "advising11@student.guc.edu.eg",
    "advising12@student.guc.edu.eg",
    "advising13@student.guc.edu.eg",
];
const PENDING_REQUEST_TYPES = ["Graduation Plan Approval", "Exit Exam"];

export async function revertReq103(): Promise<string[]> {
    const students = await User.find({ email: { $in: DEMO_STUDENTS }, role: "Advising Student" });
    if (students.length !== DEMO_STUDENTS.length) {
        throw new Error("The graduation demo students are missing; run `npm run seed` first");
    }
    const studentIds = students.map((student) => student._id);

    const plans = await GraduationPlan.find({ studentId: { $in: studentIds } }).select("_id");
    const requests = await ExitExamRequest.find({ studentId: { $in: studentIds } }).select("_id");
    const planIds = plans.map((plan) => String(plan._id));
    const requestIds = requests.map((request) => String(request._id));

    await GraduationPlan.deleteMany({ studentId: { $in: studentIds } });
    await ExitExamRequest.deleteMany({ studentId: { $in: studentIds } });
    const notifications = await Notification.deleteMany({
        $or: [
            { "link.kind": "graduation-plan", "link.id": { $in: planIds } },
            { "link.kind": "exit-exam-request", "link.id": { $in: requestIds } },
        ],
    });
    await User.updateMany(
        { _id: { $in: studentIds } },
        { $pull: { "student.workflow.pendingRequestTypes": { $in: PENDING_REQUEST_TYPES } } },
    );

    return [
        `deleted ${planIds.length} plan(s), ${requestIds.length} exit-exam request(s) and ${notifications.deletedCount} notification(s)`,
        ...students.map((student) => `${student.fullName} (${student.student?.studentId}) is back at the start`),
    ];
}
