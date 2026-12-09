import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import AnalyticsQuery from "./AnalyticsQuery.js";
import { METRICS, type Metric } from "./metrics.js";
import { chooseMetric, AiUnavailableError } from "./chooseMetric.js";

export const analyticsRouter = Router();

// AD-2: what each metric is about, in the words shown when a question can't be answered.
const TOPICS: Record<string, string> = {
    fail_rate: "a course's fail rate in a term",
    failed_courses_top: "the courses with the most failures",
    course_enrolment: "how many students take a course",
    grade_distribution: "a course's grade distribution",
    students_per_advisor: "students per advisor",
    users_by_role: "user accounts per role",
    students_by_standing: "academic standing and probation",
    avg_gpa: "average GPA",
    advising_status_counts: "advising progress",
    not_started_before_deadline: "students who have not started advising",
    students_with_failed_courses: "students with courses to retake",
    advising_reasons: "reasons for advising",
};

const askBody = z.object({
    question: z.string().trim().min(1, "Type a question").max(500),
    // AD-4: the previous answered question, sent back by the page for follow-ups
    previous: z
        .object({
            question: z.string().max(500),
            metric: z.string(),
            values: z.record(z.string(), z.unknown()),
        })
        .optional(),
});

// AD-2: the reply when no metric fits; lists only the topics this role may ask about.
function cantAnswer(allowed: Metric[]) {
    return {
        title: "I can't answer that yet",
        summary: "Try asking about one of these topics.",
        topics: allowed.map((metric) => TOPICS[metric.name] ?? metric.name),
    };
}

// AD-1: ask a question in plain words; the AI picks a metric, the code computes the answer.
analyticsRouter.post(
    "/ask",
    requireAuth,
    requireRole("Administrator", "Coordinator", "Advisor"),
    validate({ body: askBody }),
    async (req, res, next) => {
        try {
            const user = req.user!;
            const { question, previous } = req.body as z.infer<typeof askBody>;
            const allowed = METRICS.filter((metric) => metric.roles.includes(user.role));

            const terms = await AcademicTerm.find({}, { name: 1, isActive: 1 })
                .sort({ termStart: -1 })
                .lean();
            const activeTerm = terms.find((term) => term.isActive)?.name;

            const choice = await chooseMetric(question, allowed, {
                role: user.role,
                termNames: terms.map((term) => term.name),
                ...(activeTerm ? { activeTerm } : {}),
                ...(previous ? { previous } : {}),
            }).catch((error: unknown) => {
                if (error instanceof AiUnavailableError) return error;
                throw error;
            });
            // The AI is down, slow or over its limit: not the question's fault, so not logged.
            if (choice instanceof AiUnavailableError) {
                res.status(503).json({ error: choice.message });
                return;
            }

            // Only metrics this role may use can run, whatever the AI picked.
            const metric = choice ? allowed.find((item) => item.name === choice.metric) : undefined;
            // A metric fits, but a value in the question is wrong (e.g. semester 12).
            const problems = metric && choice ? [...new Set(metric.problems(choice.values))] : [];
            const answer =
                metric && choice && problems.length === 0
                    ? await metric.parseAndRun(choice.values, user)
                    : null;

            // The saved row's id goes back to the page, so the answer can be reported later.
            const logged = await AnalyticsQuery.create({
                askedBy: user._id,
                // requireRole above lets only these 3 roles reach this line
                askedByRole: user.role as "Administrator" | "Coordinator" | "Advisor",
                question,
                metric: metric && (answer || problems.length > 0) ? metric.name : null,
                answered: answer !== null,
                answerText: answer?.summary ?? null,
                // true only for "I can't answer that yet", not for a wrong value
                noMetricMatched: answer === null && problems.length === 0,
            });

            if (problems.length > 0) {
                res.json({
                    title: "Please check your question",
                    summary: `${problems.join(" ")} Please correct it and ask again.`,
                    queryId: logged.id,
                });
                return;
            }
            if (!answer || !metric || !choice) {
                res.json({ ...cantAnswer(allowed), queryId: logged.id });
                return;
            }
            // metric + values go back so the page can send them as "previous" next time.
            res.json({ ...answer, metric: metric.name, values: choice.values, queryId: logged.id });
        } catch (error) {
            next(error);
        }
    },
);

const reportBody = z
    .object({
        reason: z.enum(["irrelevant", "no-metric", "other"]),
        comment: z.string().trim().max(500).optional(),
    })
    .refine((body) => body.reason !== "other" || Boolean(body.comment), {
        message: "Write the reason",
        path: ["comment"],
    });

// Report an answer as not helpful; only the person who asked can report it.
analyticsRouter.post(
    "/queries/:id/report",
    requireAuth,
    requireRole("Administrator", "Coordinator", "Advisor"),
    validate({ body: reportBody }),
    async (req, res, next) => {
        try {
            const id = pathParam(req.params, "id");
            if (!mongoose.isValidObjectId(id)) {
                res.status(400).json({ error: "Invalid question id" });
                return;
            }
            const { reason, comment } = req.body as z.infer<typeof reportBody>;
            const updated = await AnalyticsQuery.findOneAndUpdate(
                { _id: id, askedBy: req.user!._id },
                {
                    reportedIncorrectAt: new Date(),
                    feedbackReason: reason,
                    feedbackComment: reason === "other" ? comment : null,
                },
            );
            if (!updated) {
                res.status(404).json({ error: "Question not found" });
                return;
            }
            res.json({ reported: true });
        } catch (error) {
            next(error);
        }
    },
);
