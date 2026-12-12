import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../modules/users/User.js";
import { InternshipPosting, InternshipStudent } from "../modules/internships/InternshipPosting.js";

// Gives several advising students internal internships that already ended,
// applied for and accepted by the supervisor, so the internship weeks tracker
// and the reminder show different progress (all below the required 8 weeks).
// Only accepted internships count, once they end.
// Re-running it changes nothing: every record is matched, not duplicated.
// Run: npx tsx --env-file-if-exists=.env src/seed/seedFinishedInternship.ts
if (env.NODE_ENV === "production") throw new Error("This scenario is development-only");

const day = 24 * 60 * 60 * 1000;
const now = Date.now();

// Finished internships, each in its own past window. `endedDaysAgo` is when it ended.
const POSTINGS = [
    {
        title: "Summer Lab Internship",
        description:
            "Two weeks in the department's research lab, helping with data collection and analysis.",
        weeks: 2,
        endedDaysAgo: 28,
    },
    {
        title: "Winter Workshop Internship",
        description:
            "One week helping run the department's hands-on winter workshop for new students.",
        weeks: 1,
        endedDaysAgo: 60,
    },
    {
        title: "Research Assistant Internship",
        description:
            "Two weeks assisting a faculty member with a literature review and experiments.",
        weeks: 2,
        endedDaysAgo: 90,
    },
    {
        title: "Data Analytics Internship",
        description: "Four weeks cleaning, analysing and visualising the department's course data.",
        weeks: 4,
        endedDaysAgo: 120,
    },
    {
        title: "Mobile App Internship",
        description: "Six weeks building features for the university's student mobile app.",
        weeks: 6,
        endedDaysAgo: 170,
    },
] as const;
type PostingTitle = (typeof POSTINGS)[number]["title"];

// Who completed which. Totals: 2, 3, 4, 5, 6 and 7 weeks.
const COMPLETED: Record<string, PostingTitle[]> = {
    "advising2@student.guc.edu.eg": ["Summer Lab Internship"],
    "advising5@student.guc.edu.eg": ["Winter Workshop Internship", "Research Assistant Internship"],
    "advising3@student.guc.edu.eg": ["Data Analytics Internship"],
    "advising6@student.guc.edu.eg": ["Data Analytics Internship", "Winter Workshop Internship"],
    "advising4@student.guc.edu.eg": ["Data Analytics Internship", "Research Assistant Internship"],
    "advising7@student.guc.edu.eg": ["Mobile App Internship", "Winter Workshop Internship"],
};

await mongoose.connect(env.MONGODB_URI);
try {
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg" });
    const supervisor = await User.findOne({ email: "advisor1@guc.edu.eg" });
    if (!coordinator || !supervisor)
        throw new Error("The coordinator and advisor1 must exist (run the seed first)");

    const postings = new Map<PostingTitle, InstanceType<typeof InternshipPosting>>();
    for (const p of POSTINGS) {
        const endDate = new Date(now - p.endedDaysAgo * day);
        const startDate = new Date(endDate.getTime() - p.weeks * 7 * day);
        const signUpDeadline = new Date(startDate.getTime() - 7 * day);
        const posting = await InternshipPosting.findOneAndUpdate(
            { title: p.title },
            {
                $setOnInsert: {
                    title: p.title,
                    description: p.description,
                    supervisor: supervisor._id,
                    supervisorName: supervisor.fullName,
                    durationWeeks: p.weeks,
                    startDate,
                    endDate,
                    capacity: 10,
                    applicationLimit: 10,
                    signUpDeadline,
                    eligibleMajors: ["CS", "DMET"],
                    eligibleSemesters: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                    createdBy: coordinator._id,
                },
            },
            { upsert: true, returnDocument: "after", runValidators: true },
        );
        postings.set(p.title, posting);
    }

    for (const [email, titles] of Object.entries(COMPLETED)) {
        const student = await User.findOne({ email, role: "Advising Student" });
        if (!student) {
            console.warn(`Skipped ${email}: no such advising student`);
            continue;
        }
        let total = 0;
        for (const title of titles) {
            const posting = postings.get(title)!;
            await InternshipStudent.findOneAndUpdate(
                { posting: posting._id, student: student._id },
                {
                    $set: {
                        status: "Accepted",
                        appliedAt: posting.signUpDeadline,
                        // Accepted by the supervisor the day after applications closed.
                        decidedAt: new Date(posting.signUpDeadline.getTime() + day),
                        decidedBy: supervisor._id,
                    },
                },
                { upsert: true, returnDocument: "after", runValidators: true },
            );
            total += posting.durationWeeks;
        }
        console.log(`${student.fullName}: ${total} weeks done (${titles.join(", ")})`);
    }
} finally {
    await mongoose.disconnect();
}
