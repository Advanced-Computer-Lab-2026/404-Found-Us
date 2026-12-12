import { User } from "../../modules/users/User.js";
import { InternshipPosting, InternshipStudent } from "../../modules/internships/InternshipPosting.js";

/**
 * Internal internships (Req 129-135) for the evaluation database.
 *
 * A copy of src/seed/seedFinishedInternship.ts and src/seed/seedAiApplicants.ts,
 * wrapped in a function so seedEval.ts runs them on its own connection (those
 * scripts connect and disconnect by themselves). Plus the open "AI System"
 * posting that seedAiApplicants expects but no seed created.
 * Keep in step with those two scripts if they change.
 * Emails are mapped to the eval-final accounts (the originals name advising4 and advising11-18).
 */

const day = 24 * 60 * 60 * 1000;

// ---- From seedFinishedInternship.ts ----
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
    // advising4 is salma.mahran in eval-final.
    "salma.mahran@student.guc.edu.eg": ["Data Analytics Internship", "Research Assistant Internship"],
    "advising7@student.guc.edu.eg": ["Mobile App Internship", "Winter Workshop Internship"],
};

// ---- From seedAiApplicants.ts ----
const APPLICATION_LIMIT = 12;
// In the order they applied, oldest first.
const APPLICANTS = [
    "normal1@student.guc.edu.eg",
    "advising8@student.guc.edu.eg", // DMET, sem 6
    "normal2@student.guc.edu.eg",
    "advising7@student.guc.edu.eg",
    "advising10@student.guc.edu.eg", // CS, sem 8
    "normal3@student.guc.edu.eg",
    "advising1@student.guc.edu.eg", // CS, sem 5
    "normal4@student.guc.edu.eg",
    "normal5@student.guc.edu.eg", // CS, sem 3
    "advising9@student.guc.edu.eg", // CS, sem 9
];

export async function seedEvalInternships(): Promise<void> {
    const now = Date.now();
    const coordinator = await User.findOne({ email: "coordinator@guc.edu.eg" });
    const supervisor = await User.findOne({ email: "advisor1@guc.edu.eg" });
    if (!coordinator || !supervisor)
        throw new Error("The coordinator and advisor1 must exist (run the seed first)");

    // 1. Finished internships, applied for and accepted (seedFinishedInternship.ts).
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

    // 2. The open "AI System" posting (new: before, it was created by hand in the app).
    // Created with room for every applicant below, so seedAiApplicants' step that
    // raised the application limit is not needed here.
    const aiStart = new Date(now + 21 * day);
    const posting = await InternshipPosting.findOneAndUpdate(
        { title: "AI System" },
        {
            $setOnInsert: {
                title: "AI System",
                description:
                    "Eight weeks building and evaluating a course-recommendation model with the department's AI lab.",
                supervisor: supervisor._id,
                supervisorName: supervisor.fullName,
                durationWeeks: 8,
                startDate: aiStart,
                endDate: new Date(aiStart.getTime() + 8 * 7 * day),
                capacity: 5,
                applicationLimit: APPLICATION_LIMIT,
                signUpDeadline: new Date(now + 14 * day),
                eligibleMajors: ["CS", "DMET"],
                eligibleSemesters: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                createdBy: coordinator._id,
            },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
    );

    // 3. Students who applied for "AI System" (seedAiApplicants.ts).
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
}
