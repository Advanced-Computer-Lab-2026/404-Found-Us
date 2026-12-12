import mongoose, { Types, type ClientSession } from "mongoose";
import {
    EarnTask,
    PointsLedger,
    PointsLock,
    Redemption,
    Sponsor,
    TaskSubmission,
    Voucher,
    type EarnTaskDocument,
    type ISurveyAnswer,
    type ISurveyQuestion,
} from "./rewards.models.js";

// Sponsor Rewards business rules. Routes stay thin and call these functions.
// Every write that touches points runs in a transaction together with the
// PointsLedger row that records it.

export const RATING_MIN = 1;
export const RATING_MAX = 5;

/** A refusal the route turns into `{ error }` with this HTTP status. */
export class RewardsError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = "RewardsError";
        this.status = status;
    }
}

export function isDuplicateKeyError(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: unknown }).code === 11000
    );
}

/** Runs fn in a transaction; withTransaction retries it on write conflicts. */
async function inTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = await mongoose.startSession();
    try {
        let result!: T;
        await session.withTransaction(async () => {
            result = await fn(session);
        });
        return result;
    } finally {
        await session.endSession();
    }
}

// ---------------------------------------------------------------- balance

/** A student's balance: always the sum of their ledger rows. */
export async function getPointsBalance(
    student: Types.ObjectId,
    session: ClientSession | null = null,
): Promise<number> {
    const [row] = await PointsLedger.aggregate<{ total: number }>([
        { $match: { student } },
        { $group: { _id: null, total: { $sum: "$delta" } } },
    ]).session(session);
    return row?.total ?? 0;
}

// ---------------------------------------------------------------- open tasks

/** Filter for tasks a student can do right now. */
export function openTaskFilter(now = new Date()) {
    return {
        isActive: true,
        // `null` also matches a missing field, so open-ended windows count.
        $and: [
            { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
            { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
        ],
    };
}

/** The same rule as openTaskFilter, for a task that is already loaded. */
export function isTaskOpen(task: EarnTaskDocument, now = new Date()): boolean {
    return (
        task.isActive &&
        (!task.startsAt || task.startsAt <= now) &&
        (!task.endsAt || task.endsAt > now)
    );
}

async function findOpenTask(taskId: string): Promise<EarnTaskDocument> {
    const task = await EarnTask.findOne({ _id: taskId, ...openTaskFilter() });
    if (!task) throw new RewardsError(404, "This task is not open");
    return task;
}

// ---------------------------------------------------------------- submissions

export interface SubmittedAnswer {
    questionId: string;
    value: string | number;
}

/** Checks a survey's answers: one valid answer for every question, nothing else. */
export function checkSurveyAnswers(
    questions: ISurveyQuestion[],
    answers: SubmittedAnswer[],
): ISurveyAnswer[] {
    const byQuestion = new Map(answers.map((answer) => [answer.questionId, answer.value]));
    if (byQuestion.size !== answers.length) {
        throw new RewardsError(400, "Each question can only be answered once");
    }

    const known = new Set(questions.map((question) => String(question._id)));
    if (answers.some((answer) => !known.has(answer.questionId))) {
        throw new RewardsError(400, "An answer refers to a question that is not in this survey");
    }

    return questions.map((question) => {
        const value = byQuestion.get(String(question._id));
        if (value === undefined) {
            throw new RewardsError(400, `Please answer: "${question.prompt}"`);
        }

        if (question.kind === "rating") {
            if (
                typeof value !== "number" ||
                !Number.isInteger(value) ||
                value < RATING_MIN ||
                value > RATING_MAX
            ) {
                throw new RewardsError(
                    400,
                    `"${question.prompt}" needs a whole-number rating from ${RATING_MIN} to ${RATING_MAX}`,
                );
            }
            return { questionId: question._id, value };
        }

        if (typeof value !== "string" || value.trim() === "") {
            throw new RewardsError(400, `Please answer: "${question.prompt}"`);
        }

        if (question.kind === "choice" && !question.options.includes(value)) {
            throw new RewardsError(400, `"${value}" is not an option for "${question.prompt}"`);
        }

        return { questionId: question._id, value: value.trim() };
    });
}

/**
 * Surveys are approved on submit and award their points straight away.
 * AI logs wait as "pending" for an administrator to review.
 */
export async function submitTask(
    student: Types.ObjectId,
    taskId: string,
    input: { answers?: SubmittedAnswer[]; logText?: string; logUrl?: string },
) {
    const task = await findOpenTask(taskId);
    if (task.formId) {
        throw new RewardsError(409, "Complete this survey using its form.");
    }

    try {
        if (task.type === "ai_log") {
            // A .txt file (read in the browser and sent as text), a share link,
            // or both. The text is kept so the reviewer has a copy even if the
            // link is later deleted or made private.
            const logText = input.logText?.trim() || undefined;
            if (!logText && !input.logUrl) {
                throw new RewardsError(
                    400,
                    "Attach your AI log as a .txt file or add a link to it",
                );
            }
            if (input.answers?.length) {
                throw new RewardsError(400, "An AI log task does not take survey answers");
            }

            const existing = await TaskSubmission.findOne({ task: task._id, student });
            if (existing) {
                if (existing.status !== "rejected") {
                    throw new RewardsError(409, "You have already submitted this task");
                }
                return await resubmitRejectedLog(existing._id, logText, input.logUrl);
            }

            return await TaskSubmission.create({
                task: task._id,
                student,
                ...(logText ? { logText } : {}),
                ...(input.logUrl ? { logUrl: input.logUrl } : {}),
                status: "pending",
            });
        }

        if (input.logText?.trim() || input.logUrl) {
            throw new RewardsError(400, "A survey task does not take an AI log");
        }
        const answers = checkSurveyAnswers(task.questions, input.answers ?? []);

        return await inTransaction(async (session) => {
            const [submission] = await TaskSubmission.create(
                [
                    {
                        task: task._id,
                        student,
                        answers,
                        status: "approved",
                        pointsAwarded: task.points,
                    },
                ],
                { session },
            );
            await PointsLedger.create(
                [
                    {
                        student,
                        delta: task.points,
                        reason: `Survey: ${task.title}`,
                        refType: "task",
                        refId: submission!._id,
                    },
                ],
                { session },
            );
            return submission!;
        });
    } catch (error) {
        if (isDuplicateKeyError(error)) {
            throw new RewardsError(409, "You have already submitted this task");
        }
        throw error;
    }
}

/**
 * Sends a rejected AI log again: the same submission goes back to "pending"
 * with the new log, and the old decision is cleared. A rejected submission
 * never wrote a ledger row, so approving it later still awards points once.
 */
async function resubmitRejectedLog(
    submissionId: Types.ObjectId,
    logText: string | undefined,
    logUrl: string | undefined,
) {
    // The status condition makes a second, concurrent resend fail here.
    const reopened = await TaskSubmission.findOneAndUpdate(
        { _id: submissionId, status: "rejected" },
        {
            $set: {
                status: "pending",
                pointsAwarded: 0,
                submittedAt: new Date(),
                ...(logText ? { logText } : {}),
                ...(logUrl ? { logUrl } : {}),
            },
            $inc: { attempt: 1 },
            // The new attempt replaces the old one: whatever it leaves out is cleared.
            $unset: {
                reviewedBy: 1,
                reviewNote: 1,
                ...(logText ? {} : { logText: 1 }),
                ...(logUrl ? {} : { logUrl: 1 }),
            },
        },
        { returnDocument: "after", runValidators: true },
    );
    if (!reopened) throw new RewardsError(409, "You have already submitted this task");
    return reopened;
}

/** Administrator decision on a pending (AI log) submission. */
export async function reviewSubmission(
    reviewer: Types.ObjectId,
    submissionId: string,
    decision: "approve" | "reject",
    note?: string,
) {
    return inTransaction(async (session) => {
        const submission = await TaskSubmission.findById(submissionId).session(session);
        if (!submission) throw new RewardsError(404, "Submission not found");
        if (submission.status !== "pending") {
            throw new RewardsError(409, `This submission is already ${submission.status}`);
        }

        const task = await EarnTask.findById(submission.task).session(session);
        if (!task) throw new RewardsError(404, "The task for this submission no longer exists");

        const approve = decision === "approve";
        // The status condition makes a second, concurrent decision fail here.
        const updated = await TaskSubmission.findOneAndUpdate(
            { _id: submission._id, status: "pending" },
            {
                $set: {
                    status: approve ? "approved" : "rejected",
                    pointsAwarded: approve ? task.points : 0,
                    reviewedBy: reviewer,
                    ...(note ? { reviewNote: note } : {}),
                },
            },
            { returnDocument: "after", runValidators: true, session },
        );
        if (!updated) throw new RewardsError(409, "This submission was already reviewed");

        if (approve) {
            await PointsLedger.create(
                [
                    {
                        student: submission.student,
                        delta: task.points,
                        reason: `AI log: ${task.title}`,
                        refType: "task",
                        refId: submission._id,
                    },
                ],
                { session },
            );
        }
        return updated;
    });
}

// ---------------------------------------------------------------- vouchers

/** Filter for vouchers a student can redeem right now (stock aside). */
export async function availableVoucherFilter(now = new Date()) {
    const activeSponsors = await Sponsor.find({ isActive: true }).distinct("_id");
    return {
        isActive: true,
        sponsor: { $in: activeSponsors },
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    };
}

/**
 * Spends points on one voucher code. In one transaction: lock the student,
 * check the balance, take a code, record the Redemption and its ledger row.
 */
export async function redeemVoucher(student: Types.ObjectId, voucherId: string) {
    const filter = { _id: voucherId, ...(await availableVoucherFilter()) };

    return inTransaction(async (session) => {
        await PointsLock.updateOne(
            { _id: student },
            { $inc: { version: 1 } },
            { upsert: true, session },
        );

        const voucher = await Voucher.findOne(filter).session(session);
        if (!voucher) throw new RewardsError(404, "This voucher is not available");

        const balance = await getPointsBalance(student, session);
        if (balance < voucher.costPoints) {
            throw new RewardsError(
                409,
                `You need ${voucher.costPoints - balance} more points for this voucher`,
            );
        }

        // Take the first code and lower the stock in one atomic update.
        const before = await Voucher.findOneAndUpdate(
            { ...filter, stock: { $gt: 0 }, "codes.0": { $exists: true } },
            { $pop: { codes: -1 }, $inc: { stock: -1 } },
            { returnDocument: "before", session },
        ).select("+codes");
        const code = before?.codes[0];
        if (!code) throw new RewardsError(409, "This voucher is sold out");

        const [redemption] = await Redemption.create(
            [
                {
                    student,
                    voucher: voucher._id,
                    sponsor: voucher.sponsor,
                    voucherTitle: voucher.title,
                    code,
                    costPoints: voucher.costPoints,
                },
            ],
            { session },
        );
        await PointsLedger.create(
            [
                {
                    student,
                    delta: -voucher.costPoints,
                    reason: `Redeemed: ${voucher.title}`,
                    refType: "redemption",
                    refId: redemption!._id,
                },
            ],
            { session },
        );

        return { redemption: redemption!, balance: balance - voucher.costPoints };
    });
}

/** Adds codes to a voucher and raises its stock by the same amount. */
export async function addVoucherCodes(voucherId: string, codes: string[]) {
    const unique = new Set(codes);
    if (unique.size !== codes.length)
        throw new RewardsError(400, "The new codes contain duplicates");

    const voucher = await Voucher.findById(voucherId).select("+codes");
    if (!voucher) throw new RewardsError(404, "Voucher not found");

    const existing = new Set(voucher.codes);
    const clash =
        codes.find((code) => existing.has(code)) ??
        (await Redemption.findOne({ voucher: voucher._id, code: { $in: codes } }))?.code;
    if (clash) throw new RewardsError(409, `The code "${clash}" was already added to this voucher`);

    const updated = await Voucher.findByIdAndUpdate(
        voucher._id,
        { $push: { codes: { $each: codes } }, $inc: { stock: codes.length } },
        { returnDocument: "after" },
    );
    return updated!;
}
