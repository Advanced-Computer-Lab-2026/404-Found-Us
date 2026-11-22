import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { Course } from "../modules/courses/Course.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";

// Req 108-109 test student: an 8th-semester DMET student of advisor1 whose
// only failed course is DMET 703. Its prerequisite DMET 603 has no record, so
// the planner cannot place DMET 703 in any term and an exit exam is possible.
// Run `npm run seed` first.
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");
await mongoose.connect(env.MONGODB_URI);
try {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("An active term is required");
    const advisor = await User.findOne({ email: "advisor1@guc.edu.eg", role: "Advisor" });
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg", role: "Coordinator" });
    if (!advisor || !coordinator) throw new Error("Run `npm run seed` first");
    const failedCourse = await Course.findOne({ courseCode: "DMET 703" });
    if (!failedCourse) throw new Error("The curriculum must be seeded first");

    const email = "exit-exam@student.guc.edu.eg";
    let student = await User.findOne({ email });
    if (!student)
        student = await User.create({
            email,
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

    await AcademicRecord.updateOne(
        { student: student._id, course: failedCourse._id, term: term._id },
        { $setOnInsert: { status: "failed", grade: "F" } },
        { upsert: true },
    );

    console.log(
        JSON.stringify({
            email,
            studentId: student.student!.studentId,
            advisor: advisor.email,
            failed: "DMET 703",
            blockedBy: "DMET 603 (no record)",
        }),
    );
} finally {
    await mongoose.disconnect();
}
