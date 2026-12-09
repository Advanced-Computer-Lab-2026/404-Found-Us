import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../modules/users/User.js";
import { InternshipPosting, InternshipStudent } from "../modules/internships/InternshipPosting.js";

// Gives advising2 a 2-week internal internship that already ended, applied for
// (Req 138), so the internship reminder shows 2 of the required weeks as completed.
// Re-running it changes nothing: both records are matched, not duplicated.
// Run: npx tsx --env-file-if-exists=.env src/seed/seedFinishedInternship.ts
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");
await mongoose.connect(env.MONGODB_URI);
try {
    const student = await User.findOne({
        email: "advising2@student.guc.edu.eg",
        role: "Advising Student",
    });
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg" });
    const supervisor = await User.findOne({ email: "advisor1@guc.edu.eg" });
    if (!student?.student || !coordinator || !supervisor)
        throw new Error("advising2, the coordinator and advisor1 must exist (run the seed first)");

    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    // Ended last month: started 6 weeks ago, ran 2 weeks.
    const startDate = new Date(now - 42 * day);
    const endDate = new Date(now - 28 * day);
    const signUpDeadline = new Date(now - 49 * day);

    const posting = await InternshipPosting.findOneAndUpdate(
        { title: "Summer Lab Internship" },
        {
            $setOnInsert: {
                title: "Summer Lab Internship",
                description:
                    "Two weeks in the department's research lab, helping with data collection and analysis.",
                supervisor: supervisor._id,
                supervisorName: supervisor.fullName,
                durationWeeks: 2,
                startDate,
                endDate,
                capacity: 5,
                signUpDeadline,
                eligibleMajors: [student.student.major],
                eligibleSemesters: [student.student.currentSemester],
                createdBy: coordinator._id,
            },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
    );

    await InternshipStudent.findOneAndUpdate(
        { posting: posting._id, student: student._id },
        { $set: { status: "Applied" }, $setOnInsert: { appliedAt: signUpDeadline } },
        { upsert: true, returnDocument: "after", runValidators: true },
    );

    console.log(
        `${student.fullName} applied for "${posting.title}" (${posting.durationWeeks} weeks, ended ${posting.endDate.toDateString()}).`,
    );
} finally {
    await mongoose.disconnect();
}
