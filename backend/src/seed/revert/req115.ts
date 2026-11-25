import { hashSecret } from "../../utils/hash.js";
import { Course } from "../../modules/courses/Course.js";
import { ExitExamRequest } from "../../modules/graduationPlans/ExitExamRequest.js";
import { GraduationPlan } from "../../modules/graduationPlans/GraduationPlan.js";
import { Notification } from "../../modules/notifications/Notification.js";
import { AcademicRecord } from "../../modules/records/AcademicRecord.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User } from "../../modules/users/User.js";

// Req 115: an Advising Student views the status and Coordinator response of an
// exit-exam request submitted for them. Uses the exit-exam demo student: an
// 8th-semester DMET student of advisor1 whose only failed course is DMET 703.
// Its prerequisite DMET 603 has no record, so the planner cannot place DMET 703 in
// any term and an exit exam is possible. The student is created if missing. This:
//   1. deletes the student's exit-exam requests and graduation plans,
//   2. takes the student off the "Exit Exam" pending list,
//   3. deletes the notifications those requests produced,
//   4. makes sure DMET 703 is on the student's record as failed.
// Only this student's records are touched.
export const DEMO_STUDENT = "exit-exam@student.guc.edu.eg";
const PENDING_REQUEST_TYPE = "Exit Exam";

export async function revertReq115(): Promise<string[]> {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("There is no active academic term; run `npm run seed` first");
    const advisor = await User.findOne({ email: "advisor1@guc.edu.eg", role: "Advisor" });
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg", role: "Coordinator" });
    if (!advisor || !coordinator) throw new Error("Run `npm run seed` first");
    const failedCourse = await Course.findOne({ courseCode: "DMET 703" });
    if (!failedCourse) throw new Error("The curriculum must be seeded first; run `npm run seed`");

    const log: string[] = [];
    let student = await User.findOne({ email: DEMO_STUDENT });
    if (!student) {
        student = await User.create({
            email: DEMO_STUDENT,
            password: await hashSecret("Password123!"),
            fullName: "TEST ONLY: Exit Exam Student",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: "61-09313",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.4,
                assignedAdvisorId: advisor._id,
                advisorHistory: [
                    { advisorId: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() },
                ],
                workflow: { status: "Not Started" },
                advisingReasons: ["Failed courses"],
            },
        });
        log.push(`created ${DEMO_STUDENT}`);
    }

    await AcademicRecord.updateOne(
        { student: student._id, course: failedCourse._id, term: term._id },
        { $setOnInsert: { status: "failed", grade: "F" } },
        { upsert: true },
    );

    const requests = await ExitExamRequest.find({ studentId: student._id }).select("_id");
    const requestIds = requests.map((request) => request._id);
    await ExitExamRequest.deleteMany({ _id: { $in: requestIds } });
    const plans = await GraduationPlan.deleteMany({ studentId: student._id });
    const notifications = await Notification.deleteMany({
        "link.kind": "exit-exam-request",
        "link.id": { $in: requestIds.map(String) },
    });
    await User.updateOne(
        { _id: student._id },
        { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
    );

    log.push(
        `deleted ${requestIds.length} request(s), ${plans.deletedCount} plan(s) and ${notifications.deletedCount} notification(s)`,
        `${student.fullName} (${student.student?.studentId}) can have an exit exam requested for DMET 703`,
    );
    return log;
}
