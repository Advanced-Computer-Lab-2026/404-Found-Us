import { Router } from "express";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { Notification } from "../notifications/Notification.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User } from "../users/User.js";
import AnalyticsQuery from "./AnalyticsQuery.js";
import { AnalyticsShare } from "./AnalyticsShare.js";
import { METRICS, type AnalyticsAnswer, type Metric, type AskingUser } from "./metrics.js";
import { chooseMetric, AiUnavailableError } from "./chooseMetric.js";

export const analyticsRouter = Router();

const analyticsRoles = ["Administrator", "Coordinator", "Advisor"] as const;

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

const objectId = z.string().regex(/^[a-f0-9]{24}$/iu, "Invalid ID");
const shareBody = z.object({ submissionId: objectId, recipientId: objectId });
const recipientQuery = z.object({
    submissionId: objectId,
    search: z.string().trim().max(80).optional(),
});

// Only the reviewed aggregate metrics can be shared.
const shareableMetrics = new Set(Object.keys(TOPICS));

function answerForSharing(metric: string | undefined, values: unknown, answer: AnalyticsAnswer | null) {
    if (!metric || !shareableMetrics.has(metric) || !answer?.columns?.length || !answer.rows?.length) {
        return undefined;
    }
    if (values && typeof values === "object" && "whose" in values && values.whose === "mine") {
        return undefined;
    }
    if (answer.columns.some((column) => /^(student|student id)$/iu.test(column.trim()))) {
        return undefined;
    }

    return {
        title: answer.title,
        summary: answer.summary,
        term: answer.term,
        columns: answer.columns,
        rows: answer.rows,
    };
}

function cantAnswer(allowed: Metric[]) {
    return {
        title: "I can't answer that yet",
        summary: "Try asking about one of these topics.",
        topics: allowed.map((metric) => TOPICS[metric.name] ?? metric.name),
    };
}

analyticsRouter.post(
    "/ask",
    requireAuth,
    requireRole(...analyticsRoles),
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
            const problems = metric && choice ? [...new Set(metric.problems(choice.values))] : [];
            const answer =
                metric && choice && problems.length === 0
                    ? await metric.parseAndRun(choice.values, user)
                    : null;

            const shareableAnswer = answerForSharing(metric?.name, choice?.values, answer);
            const logged = await AnalyticsQuery.create({
                askedBy: user._id,
                askedByRole: user.role as (typeof analyticsRoles)[number],
                question,
                metric: metric && (answer || problems.length > 0) ? metric.name : null,
                answered: answer !== null,
                answerText: answer?.summary ?? null,
                // Preserve the question log's outcome handling.
                noMetricMatched: answer === null && problems.length === 0,
                ...(shareableAnswer ? { shareableAnswer } : {}),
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
            res.json({
                ...answer,
                metric: metric.name,
                values: choice.values,
                queryId: logged.id,
                submissionId: logged.id,
                canShare: Boolean(shareableAnswer),
            });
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

function findShareableSubmission(submissionId: Types.ObjectId, user?: AskingUser) {
    return AnalyticsQuery.findOne({
        _id: submissionId,
        ...(user ? { askedBy: user._id } : {}),
        answered: true,
        shareableAnswer: { $exists: true, $ne: null },
    }).select("question metric shareableAnswer createdAt").lean();
}

function findAllowedMetric(metricName: string | null | undefined, role: AskingUser["role"]) {
    return METRICS.find((metric) => metric.name === metricName && metric.roles.includes(role));
}

analyticsRouter.get(
    "/shares/recipients",
    requireAuth,
    requireRole(...analyticsRoles),
    async (req, res, next) => {
        try {
            const parsed = recipientQuery.safeParse(req.query);
            if (!parsed.success) {
                res.status(400).json({ error: "A valid submission ID and search are required." });
                return;
            }

            const user = req.user!;
            const { submissionId, search } = parsed.data;
            const submission = await findShareableSubmission(new Types.ObjectId(submissionId), user);
            const metric = findAllowedMetric(submission?.metric, user.role);
            if (!submission?.shareableAnswer || !metric) {
                res.status(404).json({ error: "Shareable answer not found." });
                return;
            }

            const name = search?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const users = await User.find({
                _id: { $ne: user._id },
                role: { $in: [...metric.roles] },
                isActive: true,
                ...(name ? { $or: [{ fullName: new RegExp(name, "i") }, { email: new RegExp(name, "i") }] } : {}),
            }).select("fullName email role").sort({ fullName: 1, _id: 1 }).limit(20).lean();

            res.json({ recipients: users.map((recipient) => ({
                id: String(recipient._id),
                name: recipient.fullName,
                email: recipient.email,
                role: recipient.role,
            })) });
        } catch (error) {
            next(error);
        }
    },
);

analyticsRouter.post(
    "/shares",
    requireAuth,
    requireRole(...analyticsRoles),
    validate({ body: shareBody }),
    async (req, res, next) => {
        try {
            const user = req.user!;
            const { submissionId, recipientId } = req.body as z.infer<typeof shareBody>;
            const submissionObjectId = new Types.ObjectId(submissionId);
            const recipientObjectId = new Types.ObjectId(recipientId);

            if (recipientObjectId.equals(user._id)) {
                res.status(400).json({ error: "Choose another staff member." });
                return;
            }

            const submission = await findShareableSubmission(submissionObjectId, user);
            const metric = findAllowedMetric(submission?.metric, user.role);
            if (!submission?.shareableAnswer || !metric) {
                res.status(404).json({ error: "Shareable answer not found." });
                return;
            }

            const recipient = await User.exists({
                _id: recipientObjectId,
                isActive: true,
                role: { $in: [...metric.roles] },
            });
            if (!recipient) {
                res.status(400).json({ error: "That staff member cannot view this answer." });
                return;
            }

            const filter = { submissionId: submissionObjectId, recipientId: recipientObjectId };
            let share;
            try {
                share = await AnalyticsShare.findOneAndUpdate(
                    filter,
                    { $setOnInsert: filter },
                    { upsert: true, new: true },
                );
            } catch (error) {
                if (typeof error !== "object" || !error || !("code" in error) || error.code !== 11000) throw error;
                share = await AnalyticsShare.findOne(filter);
            }
            if (!share) throw new Error("Could not save the shared answer.");

            const notificationFilter = { _id: share._id, userId: recipientObjectId };
            try {
                // Use one notification ID per share so retries cannot send it twice.
                await Notification.updateOne(
                    notificationFilter,
                    {
                        $setOnInsert: {
                            type: "SYSTEM",
                            title: "Analytics answer shared with you",
                            body: `${user.fullName} shared an analytics answer with you.`,
                            link: { kind: "analytics-share", id: String(share._id) },
                            isRead: false,
                        },
                    },
                    { upsert: true, runValidators: true },
                );
            } catch (error) {
                // A concurrent request may have already delivered this notification.
                if (
                    typeof error !== "object" || !error || !("code" in error) || error.code !== 11000 ||
                    !(await Notification.exists(notificationFilter))
                ) throw error;
            }

            res.json({ id: String(share._id) });
        } catch (error) {
            next(error);
        }
    },
);

analyticsRouter.get(
    "/shares/:id",
    requireAuth,
    requireRole(...analyticsRoles),
    async (req, res, next) => {
        try {
            const user = req.user!;
            const id = objectId.safeParse(req.params.id);
            if (!id.success) {
                res.status(404).json({ error: "Shared answer not found." });
                return;
            }

            const share = await AnalyticsShare.findOne({ _id: id.data, recipientId: user._id }).lean();
            const submission = share ? await findShareableSubmission(share.submissionId) : null;
            if (!submission?.shareableAnswer || !findAllowedMetric(submission.metric, user.role)) {
                res.status(404).json({ error: "Shared answer not found." });
                return;
            }

            const { title, term, summary, columns, rows } = submission.shareableAnswer;
            res.json({ question: submission.question, createdAt: submission.createdAt, title, term, summary, columns, rows });
        } catch (error) {
            next(error);
        }
    },
);
