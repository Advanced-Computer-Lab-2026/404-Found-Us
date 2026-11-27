import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import "../modules/terms/AcademicTerm.js";

// Graduation-plan test student: an 8th-semester CS student with the same
// history and advisor as Shady (61-09312), except that two prerequisite
// courses are failed instead of passed:
//   CSEN 301 -> needed by CSEN 901 (semester 9)
//   CSEN 502 -> needed by CSEN 1003 (semester 10)
// The planner must retake each failed course before the course that needs it.
// Safe to re-run: the student and their records are only created when missing.
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");

const TEMPLATE_ID = "61-09312";
const STUDENT_ID = "61-09314";
const FAILED = ["CSEN 301", "CSEN 502"];

await mongoose.connect(env.MONGODB_URI);
try {
    const template = await User.findOne({ "student.studentId": TEMPLATE_ID });
    if (!template?.student) throw new Error(`Template student ${TEMPLATE_ID} not found`);

    const email = "failed-prereqs@student.guc.edu.eg";
    let student = await User.findOne({ "student.studentId": STUDENT_ID });
    if (!student) {
        const t = template.student;
        student = await User.create({
            email,
            password: await hashSecret("Password123!"),
            fullName: "Youssef Tarek Mansour",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: STUDENT_ID,
                studentType: t.studentType,
                major: t.major,
                majorDeclared: t.majorDeclared,
                currentSemester: 8,
                academicStanding: "Good Academic Standing",
                gpa: 2.3,
                assignedAdvisorId: t.assignedAdvisorId,
                advisorHistory: t.advisorHistory,
                workflow: { status: "Not Started" },
                advisingReasons: ["Failed courses"],
            },
        });
    }

    const failedIds = new Set(
        (await Course.find({ courseCode: { $in: FAILED } })).map((c) => c._id.toString()),
    );
    if (failedIds.size !== FAILED.length) throw new Error(`Missing one of ${FAILED.join(", ")}`);

    // Shady's records, with the two prerequisites failed. His own failed
    // CSEN 701 is left out so these two are the only failed courses.
    const records = await AcademicRecord.find({ student: template._id, status: "completed" });
    for (const record of records) {
        const failed = failedIds.has(record.course.toString());
        await AcademicRecord.updateOne(
            { student: student._id, course: record.course, term: record.term },
            {
                $setOnInsert: {
                    status: failed ? "failed" : "completed",
                    grade: failed ? "F" : record.grade,
                },
            },
            { upsert: true },
        );
    }

    console.log(
        JSON.stringify({
            email: student.email,
            studentId: STUDENT_ID,
            advisorId: student.student!.assignedAdvisorId,
            failed: FAILED,
            records: records.length,
        }),
    );
} finally {
    await mongoose.disconnect();
}
