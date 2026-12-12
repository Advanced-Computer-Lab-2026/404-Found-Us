import { User } from "../../modules/users/User.js";
import AnalyticsQuery from "../../modules/analytics/AnalyticsQuery.js";

/**
 * Ask Your Data: questions already asked, some reported as not helpful, so the
 * admin questions log has data after a re-seed (the AI model is not called).
 *
 * Every submission is stored, reported or not, as the app does. The log's
 * Incorrect section only lists questions asked at least twice, and of those only
 * the answered copies that were reported, so each reported question is asked 2+ times.
 * The No metric section works the same way for questions no metric covers.
 * Expected: summary 5 incorrect and 3 no-metric questions, Incorrect list 7 rows,
 * No metric list 7 rows, Activity 18 rows.
 */

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

type Asker = "admin" | "coordinator" | "advisor1" | "advisor2" | "advisor3";
type Reason = "irrelevant" | "no-metric" | "other";

interface Submission {
    asker: Asker;
    question: string;
    /** Unused when noMetric is set. */
    metric: string;
    answerText: string;
    /** No metric covers the question: stored unanswered, as analytics.route.ts does. */
    noMetric?: boolean;
    /** When it was asked; reported (if at all) one hour later. */
    daysAgo: number;
    report?: { reason: Reason; comment?: string };
}

const SUBMISSIONS: Submission[] = [
    // Asked three times, reported twice.
    {
        asker: "coordinator",
        question: "What is the fail rate in CSEN 401 this term?",
        metric: "fail_rate",
        answerText: "In Spring 2026, 7 of 52 students (13.5%) failed CSEN 401.",
        daysAgo: 13,
        report: { reason: "irrelevant" },
    },
    {
        asker: "advisor2",
        question: "What is the fail rate in CSEN 401 this term?",
        metric: "fail_rate",
        answerText: "In Spring 2026, 7 of 52 students (13.5%) failed CSEN 401.",
        daysAgo: 9,
        report: { reason: "irrelevant" },
    },
    {
        asker: "admin",
        question: "What is the fail rate in CSEN 401 this term?",
        metric: "fail_rate",
        answerText: "In Spring 2026, 7 of 52 students (13.5%) failed CSEN 401.",
        daysAgo: 2,
    },
    {
        asker: "advisor1",
        question: "How many of my students are on probation?",
        metric: "students_by_standing",
        answerText: "18 students are on probation: 12 on first probation and 6 on second.",
        daysAgo: 11,
        report: { reason: "other", comment: "It counted all students, not only mine." },
    },
    {
        asker: "advisor3",
        question: "How many of my students are on probation?",
        metric: "students_by_standing",
        answerText: "18 students are on probation: 12 on first probation and 6 on second.",
        daysAgo: 4,
    },
    {
        asker: "admin",
        question: "What is the average GPA of DMET students in semester 8?",
        metric: "avg_gpa",
        answerText: "The average GPA of all students is 2.41.",
        daysAgo: 10,
        report: { reason: "no-metric" },
    },
    {
        asker: "coordinator",
        question: "What is the average GPA of DMET students in semester 8?",
        metric: "avg_gpa",
        answerText: "The average GPA of all students is 2.41.",
        daysAgo: 6,
        report: { reason: "no-metric" },
    },
    {
        asker: "coordinator",
        question: "Which students haven't started advising before the deadline?",
        metric: "not_started_before_deadline",
        answerText: "9 students had not started advising before the deadline.",
        daysAgo: 8,
        report: { reason: "other", comment: "It used last term's deadline." },
    },
    {
        asker: "advisor2",
        question: "Which students haven't started advising before the deadline?",
        metric: "not_started_before_deadline",
        answerText: "9 students had not started advising before the deadline.",
        daysAgo: 3,
    },
    {
        asker: "advisor3",
        question: "Which courses do my students fail the most?",
        metric: "failed_courses_top",
        answerText: "Most failed: MATH 401 (11), CSEN 401 (7), DMET 502 (5).",
        daysAgo: 7,
        report: { reason: "irrelevant" },
    },
    {
        asker: "advisor1",
        question: "Which courses do my students fail the most?",
        metric: "failed_courses_top",
        answerText: "Most failed: MATH 401 (11), CSEN 401 (7), DMET 502 (5).",
        daysAgo: 1,
    },

    // No metric matched: questions no metric covers, each asked 2+ times.
    ...noMetric("How many students live outside Cairo?", [
        ["coordinator", 12],
        ["admin", 8],
        ["advisor1", 2],
    ]),
    ...noMetric("Which instructor gets the best course ratings?", [
        ["admin", 10],
        ["coordinator", 5],
    ]),
    ...noMetric("How many students redeemed a voucher this month?", [
        ["coordinator", 6],
        ["advisor2", 1],
    ]),
];

function noMetric(question: string, asked: [Asker, number][]): Submission[] {
    return asked.map(([asker, daysAgo]) => ({
        asker,
        question,
        metric: "",
        answerText: "",
        daysAgo,
        noMetric: true,
    }));
}

export async function seedEvalAnalyticsQueries(): Promise<void> {
    const emails: Record<Asker, string> = {
        admin: "admin@guc.edu.eg",
        coordinator: "coordinator@guc.edu.eg",
        advisor1: "advisor1@guc.edu.eg",
        advisor2: "advisor2@guc.edu.eg",
        advisor3: "advisor3@guc.edu.eg",
    };
    const users = new Map<Asker, InstanceType<typeof User>>();
    for (const [asker, email] of Object.entries(emails) as [Asker, string][]) {
        const user = await User.findOne({ email });
        if (!user) throw new Error(`Analytics questions seed: ${email} was not created`);
        users.set(asker, user);
    }

    const now = Date.now();
    for (const s of SUBMISSIONS) {
        const user = users.get(s.asker)!;
        const askedAt = new Date(now - s.daysAgo * DAY);
        const reportedAt = s.report ? new Date(askedAt.getTime() + HOUR) : null;
        const query = await AnalyticsQuery.create({
            askedBy: user._id,
            // Only these three roles can ask (the schema's enum).
            askedByRole: user.role as "Administrator" | "Coordinator" | "Advisor",
            question: s.question,
            metric: s.noMetric ? null : s.metric,
            answered: !s.noMetric,
            answerText: s.noMetric ? null : s.answerText,
            noMetricMatched: Boolean(s.noMetric),
            reportedIncorrectAt: reportedAt,
            feedbackReason: s.report?.reason ?? null,
            feedbackComment: s.report?.reason === "other" ? s.report.comment : null,
        });
        // Timestamps would say "now": move the record back to when it was asked.
        await AnalyticsQuery.collection.updateOne(
            { _id: query._id },
            { $set: { createdAt: askedAt, updatedAt: reportedAt ?? askedAt } },
        );
    }
    const reported = SUBMISSIONS.filter((s) => s.report).length;
    const unmatched = SUBMISSIONS.filter((s) => s.noMetric).length;
    console.log(
        `Ask Your Data: ${SUBMISSIONS.length} questions logged, ${reported} reported as not helpful, ${unmatched} with no metric matched.`,
    );
}
