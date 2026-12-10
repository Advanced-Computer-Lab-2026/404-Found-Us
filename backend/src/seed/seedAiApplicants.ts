import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../modules/users/User.js";
import { InternshipPosting, InternshipStudent } from "../modules/internships/InternshipPosting.js";

// Several normal and advising students apply for the "AI System" internship,
// so its supervisor and the coordinator have applicants to review. Records
// left with the old "Signed Up" status become "Applied". The application
// limit is raised so they all fit (the 5 accepted seats stay as they are).
// No notifications are sent. Re-running it changes nothing.
// Run: npx tsx --env-file-if-exists=.env src/seed/seedAiApplicants.ts
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");

const APPLICATION_LIMIT = 12;
// In the order they applied, oldest first.
const APPLICANTS = [
    "normal1@student.guc.edu.eg",
    "advising14@student.guc.edu.eg",
    "normal2@student.guc.edu.eg",
    "advising7@student.guc.edu.eg",
    "advising11@student.guc.edu.eg",
    "normal3@student.guc.edu.eg",
    "advising12@student.guc.edu.eg",
    "normal4@student.guc.edu.eg",
    "advising15@student.guc.edu.eg",
    "advising18@student.guc.edu.eg",
];

await mongoose.connect(env.MONGODB_URI);
try {
    const posting = await InternshipPosting.findOne({ title: "AI System", isActive: true });
    if (!posting) throw new Error('No active "AI System" posting');
    if ((posting.applicationLimit ?? posting.capacity) < APPLICATION_LIMIT) {
        posting.applicationLimit = Math.max(APPLICATION_LIMIT, posting.capacity);
        await posting.save();
    }

    const hour = 60 * 60 * 1000;
    // The first applied three days ago, then one every few hours.
    const firstAppliedAt = Date.now() - 72 * hour;
    for (const [i, email] of APPLICANTS.entries()) {
        const student = await User.findOne({ email });
        if (!student?.student) {
            console.warn(`Skipped ${email}: no such student`);
            continue;
        }
        if (
            !posting.eligibleMajors.includes(student.student.major as never) ||
            !posting.eligibleSemesters.includes(student.student.currentSemester)
        ) {
            console.warn(
                `Skipped ${email}: not eligible (${student.student.major}, semester ${student.student.currentSemester})`,
            );
            continue;
        }
        const existing = await InternshipStudent.findOne({
            posting: posting._id,
            student: student._id,
        });
        // An accepted, rejected or already applied student keeps their record.
        if (existing && ["Applied", "Accepted", "Rejected"].includes(existing.status)) {
            console.log(`${student.fullName}: already ${existing.status}`);
            continue;
        }
        await InternshipStudent.updateOne(
            { posting: posting._id, student: student._id },
            {
                $set: { status: "Applied", appliedAt: new Date(firstAppliedAt + i * 5 * hour) },
                $unset: { signedUpAt: "", withdrawnAt: "" },
            },
            { upsert: true, strict: false },
        );
        console.log(`${student.fullName} (${student.role}): applied`);
    }
    console.log(`"AI System" now takes up to ${posting.applicationLimit} applications.`);
} finally {
    await mongoose.disconnect();
}
