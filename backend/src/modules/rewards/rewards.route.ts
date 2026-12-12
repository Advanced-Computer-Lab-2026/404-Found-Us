import { Router, type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { STUDENT_ROLES, User } from "../users/User.js";
import { Form, isClosed } from "../forms/Form.js";
import { isInAudience } from "../forms/audience.js";
import {
    EARN_TASK_TYPES,
    EarnTask,
    PointsLedger,
    Redemption,
    SURVEY_QUESTION_KINDS,
    Sponsor,
    TASK_SUBMISSION_STATUSES,
    TaskSubmission,
    Voucher,
    type EarnTaskDocument,
    type SponsorDocument,
    type TaskSubmissionDocument,
    type VoucherDocument,
} from "./rewards.models.js";
import {
    RewardsError,
    addVoucherCodes,
    availableVoucherFilter,
    getPointsBalance,
    isTaskOpen,
    isDuplicateKeyError,
    openTaskFilter,
    redeemVoucher,
    reviewSubmission,
    submitTask,
} from "./rewards.service.js";

// Sponsor Rewards (extra feature). Every student earns points from surveys
// (approved on submit) and AI logs (reviewed by an Administrator; a rejected
// log can be sent again), then spends them on sponsor vouchers. An AI log is a
// .txt file (the browser reads it and sends its text), a share link, or both.

export const rewardsRouter = Router();

type Handler = (req: Request, res: Response) => Promise<void>;

/** Sends RewardsError and mongoose validation errors as `{ error }`, the rest to next(). */
function route(handler: Handler) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            await handler(req, res);
        } catch (error) {
            if (error instanceof RewardsError) {
                res.status(error.status).json({ error: error.message });
            } else if (error instanceof mongoose.Error.ValidationError) {
                res.status(400).json({
                    error: Object.values(error.errors)
                        .map((issue) => issue.message)
                        .join("; "),
                });
            } else if (isDuplicateKeyError(error)) {
                res.status(409).json({ error: "That name is already in use" });
            } else {
                next(error);
            }
        }
    };
}

const studentOnly = [requireAuth, requireRole(...STUDENT_ROLES)];
const adminOnly = [requireAuth, requireRole("Administrator")];

// ---------------------------------------------------------------- schemas

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const idParams = z.object({ id: objectId });

const pageQuery = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const optionalText = (max: number) => z.string().trim().max(max).optional();

const submitBody = z.object({
    answers: z
        .array(
            z.object({
                questionId: objectId,
                value: z.union([z.string().max(2000), z.number()]),
            }),
        )
        .max(100)
        .optional(),
    logText: z.string().max(100_000).optional(),
    // Optional share link. Only http(s), so a "javascript:" link can never reach
    // the reviewer's screen. An empty field from the form counts as no link.
    logUrl: z.preprocess(
        (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
        z
            .url({ protocol: /^https?$/, message: "The link must be an http:// or https:// URL" })
            .max(2048)
            .optional(),
    ),
});

const sponsorBody = z.object({
    name: z.string().trim().min(1).max(120),
    logoUrl: z.url().max(2048).optional(),
    description: optionalText(2000),
    isActive: z.boolean().optional(),
});

const questionBody = z.object({
    prompt: z.string().trim().min(1).max(500),
    kind: z.enum(SURVEY_QUESTION_KINDS),
    options: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
});

const taskBody = z.object({
    type: z.enum(EARN_TASK_TYPES),
    title: z.string().trim().min(1).max(200),
    description: optionalText(2000),
    points: z.number().int().positive(),
    questions: z.array(questionBody).max(50).default([]),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    isActive: z.boolean().optional(),
});

// Type, points and questions are fixed once created: changing them would
// change what earlier submissions meant.
const taskPatch = z.object({
    title: z.string().trim().min(1).max(200).optional(),
    description: optionalText(2000),
    startsAt: z.coerce.date().nullable().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    isActive: z.boolean().optional(),
});

const codesBody = z.array(z.string().trim().min(1).max(200)).min(1).max(1000);

const voucherBody = z.object({
    sponsor: objectId,
    title: z.string().trim().min(1).max(200),
    description: optionalText(2000),
    costPoints: z.number().int().positive(),
    codes: codesBody,
    expiresAt: z.coerce.date().optional(),
    isActive: z.boolean().optional(),
});

const voucherPatch = z.object({
    title: z.string().trim().min(1).max(200).optional(),
    description: optionalText(2000),
    costPoints: z.number().int().positive().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
    isActive: z.boolean().optional(),
});

const submissionQuery = pageQuery.extend({
    status: z.enum([...TASK_SUBMISSION_STATUSES, "all"]).default("pending"),
    type: z.enum(EARN_TASK_TYPES).optional(),
    /** Part of a student's name or ID, or of a task's title. */
    search: z.string().trim().max(100).optional(),
});

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const reviewBody = z.object({
    decision: z.enum(["approve", "reject"]),
    note: optionalText(1000),
});

// ---------------------------------------------------------------- presenters

function presentSponsor(sponsor: SponsorDocument) {
    return {
        id: sponsor._id,
        name: sponsor.name,
        logoUrl: sponsor.logoUrl ?? null,
        description: sponsor.description ?? null,
        isActive: sponsor.isActive,
    };
}

function presentTask(task: EarnTaskDocument) {
    return {
        id: task._id,
        type: task.type,
        title: task.title,
        description: task.description ?? null,
        points: task.points,
        questions: task.questions.map((question) => ({
            id: question._id,
            prompt: question.prompt,
            kind: question.kind,
            options: question.options,
        })),
        startsAt: task.startsAt ?? null,
        endsAt: task.endsAt ?? null,
        isActive: task.isActive,
        form: task.formId ? { id: task.formId, publicId: task.formPublicId } : null,
    };
}

// Codes are never included: students only see a code after redeeming it.
function presentVoucher(voucher: VoucherDocument) {
    return {
        id: voucher._id,
        sponsor: voucher.sponsor,
        title: voucher.title,
        description: voucher.description ?? null,
        costPoints: voucher.costPoints,
        stock: voucher.stock,
        expiresAt: voucher.expiresAt ?? null,
        isActive: voucher.isActive,
    };
}

function presentSubmission(submission: TaskSubmissionDocument) {
    return {
        id: submission._id,
        task: submission.task,
        status: submission.status,
        pointsAwarded: submission.pointsAwarded,
        reviewNote: submission.reviewNote ?? null,
        attempt: submission.attempt ?? 1,
        submittedAt: submission.submittedAt ?? submission.createdAt,
    };
}

async function sponsorNames(ids: mongoose.Types.ObjectId[]) {
    const sponsors = await Sponsor.find({ _id: { $in: ids } }).select("name logoUrl");
    return new Map(
        sponsors.map((sponsor) => [
            String(sponsor._id),
            { id: sponsor._id, name: sponsor.name, logoUrl: sponsor.logoUrl ?? null },
        ]),
    );
}

function pagination(page: number, pageSize: number, total: number) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { page: Math.min(page, totalPages), pageSize, total, totalPages };
}

// ================================================================ student

/**
 * Open tasks, plus any the student has already submitted: those stay listed after
 * they close, so the student can still see the decision and the reviewer's note.
 * Only a task with `isOpen` can be submitted.
 */
rewardsRouter.get(
    "/tasks",
    ...studentOnly,
    route(async (req, res) => {
        const now = new Date();
        const submissions = await TaskSubmission.find({ student: req.user!._id });
        const tasks = await EarnTask.find({
            $or: [openTaskFilter(now), { _id: { $in: submissions.map((entry) => entry.task) } }],
        }).sort({ endsAt: 1, _id: -1 });
        const mine = new Map(submissions.map((entry) => [String(entry.task), entry]));
        const available = [];
        for (const task of tasks) {
            const submission = mine.get(String(task._id));
            let open = isTaskOpen(task, now);
            if (task.formId) {
                const form = await Form.findById(task.formId);
                open =
                    open &&
                    !!form &&
                    form.status === "Published" &&
                    !isClosed(form, now) &&
                    (await isInAudience(form, req.user!));
            }
            if (!open && !submission) continue;
            available.push({
                ...presentTask(task),
                isOpen: open,
                mySubmission: submission ? presentSubmission(submission) : null,
            });
        }

        res.json({
            tasks: available,
        });
    }),
);

rewardsRouter.post(
    "/tasks/:id/submissions",
    ...studentOnly,
    validate({ params: idParams, body: submitBody }),
    route(async (req, res) => {
        const submission = await submitTask(req.user!._id, pathParam(req.params, "id"), req.body);
        res.status(201).json({
            submission: presentSubmission(submission),
            balance: await getPointsBalance(req.user!._id),
        });
    }),
);

const pointsQuery = pageQuery.extend({
    /** Only points gained, or only points spent. */
    kind: z.enum(["earned", "spent"]).optional(),
    /** Part of what the change was for, such as a task or voucher title. */
    search: z.string().trim().max(100).optional(),
});

/** Balance and ledger history, newest first. */
rewardsRouter.get(
    "/points",
    ...studentOnly,
    validate({ query: pointsQuery }),
    route(async (req, res) => {
        const { page, pageSize, kind, search } = req.query as unknown as z.infer<
            typeof pointsQuery
        >;
        const filter = {
            student: req.user!._id,
            ...(kind ? { delta: kind === "earned" ? { $gt: 0 } : { $lt: 0 } } : {}),
            ...(search ? { reason: new RegExp(escapeRegex(search), "i") } : {}),
        };
        const total = await PointsLedger.countDocuments(filter);
        const pages = pagination(page, pageSize, total);
        const entries = await PointsLedger.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((pages.page - 1) * pageSize)
            .limit(pageSize);

        res.json({
            balance: await getPointsBalance(req.user!._id),
            entries: entries.map((entry) => ({
                id: entry._id,
                delta: entry.delta,
                reason: entry.reason,
                refType: entry.refType,
                // A redemption's id, so the history can show its code on the row.
                refId: entry.refId ?? null,
                date: entry.createdAt,
            })),
            pagination: pages,
        });
    }),
);

rewardsRouter.get(
    "/vouchers",
    ...studentOnly,
    route(async (_req, res) => {
        const vouchers = await Voucher.find(await availableVoucherFilter()).sort({
            costPoints: 1,
            _id: 1,
        });
        const sponsors = await sponsorNames(vouchers.map((voucher) => voucher.sponsor));

        res.json({
            vouchers: vouchers.map((voucher) => ({
                ...presentVoucher(voucher),
                sponsor: sponsors.get(String(voucher.sponsor)) ?? null,
            })),
        });
    }),
);

rewardsRouter.post(
    "/vouchers/:id/redeem",
    ...studentOnly,
    validate({ params: idParams }),
    route(async (req, res) => {
        const { redemption, balance } = await redeemVoucher(
            req.user!._id,
            pathParam(req.params, "id"),
        );
        res.status(201).json({
            redemption: {
                id: redemption._id,
                voucher: redemption.voucher,
                voucherTitle: redemption.voucherTitle,
                code: redemption.code,
                costPoints: redemption.costPoints,
                redeemedAt: redemption.createdAt,
            },
            balance,
        });
    }),
);

/** The student's redeemed vouchers, with their codes. */
rewardsRouter.get(
    "/redemptions",
    ...studentOnly,
    route(async (req, res) => {
        const redemptions = await Redemption.find({ student: req.user!._id }).sort({
            createdAt: -1,
            _id: -1,
        });
        const sponsors = await sponsorNames(redemptions.map((entry) => entry.sponsor));

        res.json({
            redemptions: redemptions.map((entry) => ({
                id: entry._id,
                voucher: entry.voucher,
                sponsor: sponsors.get(String(entry.sponsor)) ?? null,
                voucherTitle: entry.voucherTitle,
                code: entry.code,
                costPoints: entry.costPoints,
                redeemedAt: entry.createdAt,
            })),
        });
    }),
);

// ================================================================ administrator

async function requireSponsor(id: string) {
    if (!(await Sponsor.exists({ _id: id }))) throw new RewardsError(400, "Sponsor not found");
}

rewardsRouter.get(
    "/admin/sponsors",
    ...adminOnly,
    route(async (_req, res) => {
        const sponsors = await Sponsor.find().sort({ name: 1 });
        res.json({ sponsors: sponsors.map(presentSponsor) });
    }),
);

rewardsRouter.post(
    "/admin/sponsors",
    ...adminOnly,
    validate({ body: sponsorBody }),
    route(async (req, res) => {
        const sponsor = await Sponsor.create(req.body);
        res.status(201).json({ sponsor: presentSponsor(sponsor) });
    }),
);

rewardsRouter.patch(
    "/admin/sponsors/:id",
    ...adminOnly,
    validate({ params: idParams, body: sponsorBody.partial() }),
    route(async (req, res) => {
        const sponsor = await Sponsor.findById(pathParam(req.params, "id"));
        if (!sponsor) throw new RewardsError(404, "Sponsor not found");
        sponsor.set(req.body);
        await sponsor.save();
        res.json({ sponsor: presentSponsor(sponsor) });
    }),
);

rewardsRouter.get(
    "/admin/tasks",
    ...adminOnly,
    route(async (_req, res) => {
        const tasks = await EarnTask.find().sort({ createdAt: -1, _id: -1 });
        res.json({ tasks: tasks.map(presentTask) });
    }),
);

rewardsRouter.post(
    "/admin/tasks",
    ...adminOnly,
    validate({ body: taskBody }),
    route(async (req, res) => {
        const task = await EarnTask.create(req.body);
        res.status(201).json({ task: presentTask(task) });
    }),
);

rewardsRouter.patch(
    "/admin/tasks/:id",
    ...adminOnly,
    validate({ params: idParams, body: taskPatch }),
    route(async (req, res) => {
        const task = await EarnTask.findById(pathParam(req.params, "id"));
        if (!task) throw new RewardsError(404, "Task not found");
        if (task.formId) throw new RewardsError(409, "Manage this survey in Forms.");
        // save() reruns the model hooks (e.g. endsAt after startsAt); null clears a date.
        task.set(req.body);
        await task.save();
        res.json({ task: presentTask(task) });
    }),
);

rewardsRouter.get(
    "/admin/vouchers",
    ...adminOnly,
    route(async (_req, res) => {
        const vouchers = await Voucher.find().sort({ createdAt: -1, _id: -1 });
        res.json({ vouchers: vouchers.map(presentVoucher) });
    }),
);

rewardsRouter.post(
    "/admin/vouchers",
    ...adminOnly,
    validate({ body: voucherBody }),
    route(async (req, res) => {
        const { codes, ...fields } = req.body as z.infer<typeof voucherBody>;
        await requireSponsor(fields.sponsor);
        if (new Set(codes).size !== codes.length) {
            throw new RewardsError(400, "The codes contain duplicates");
        }
        // Stock always starts equal to the number of codes.
        const voucher = await Voucher.create({ ...fields, codes, stock: codes.length });
        res.status(201).json({ voucher: presentVoucher(voucher) });
    }),
);

rewardsRouter.patch(
    "/admin/vouchers/:id",
    ...adminOnly,
    validate({ params: idParams, body: voucherPatch }),
    route(async (req, res) => {
        const voucher = await Voucher.findById(pathParam(req.params, "id"));
        if (!voucher) throw new RewardsError(404, "Voucher not found");
        voucher.set(req.body);
        await voucher.save();
        res.json({ voucher: presentVoucher(voucher) });
    }),
);

rewardsRouter.post(
    "/admin/vouchers/:id/codes",
    ...adminOnly,
    validate({ params: idParams, body: z.object({ codes: codesBody }) }),
    route(async (req, res) => {
        const voucher = await addVoucherCodes(pathParam(req.params, "id"), req.body.codes);
        res.json({ voucher: presentVoucher(voucher) });
    }),
);

/**
 * Submissions by status (default: pending, the review queue; "all" for every
 * status), oldest first. Optionally only one task type, or matching a search.
 */
rewardsRouter.get(
    "/admin/submissions",
    ...adminOnly,
    validate({ query: submissionQuery }),
    route(async (req, res) => {
        const { page, pageSize, status, type, search } = req.query as unknown as z.infer<
            typeof submissionQuery
        >;
        const filter: Record<string, unknown> = {};
        if (status !== "all") filter.status = status;
        if (type) {
            filter.task = { $in: await EarnTask.find({ type }).distinct("_id") };
        }
        if (search) {
            const pattern = new RegExp(escapeRegex(search), "i");
            const [students, tasks] = await Promise.all([
                User.find({
                    $or: [{ fullName: pattern }, { "student.studentId": pattern }],
                }).distinct("_id"),
                EarnTask.find({ title: pattern }).distinct("_id"),
            ]);
            filter.$or = [{ student: { $in: students } }, { task: { $in: tasks } }];
        }
        const total = await TaskSubmission.countDocuments(filter);
        const pages = pagination(page, pageSize, total);
        const submissions = await TaskSubmission.find(filter)
            .sort({ submittedAt: 1, _id: 1 })
            .skip((pages.page - 1) * pageSize)
            .limit(pageSize)
            .populate<{ student: { fullName: string; student?: { studentId?: string } } | null }>(
                "student",
                "fullName student.studentId",
            )
            .populate<{
                task: {
                    title: string;
                    type: string;
                    points: number;
                    formId?: mongoose.Types.ObjectId;
                } | null;
            }>("task", "title type points formId");

        res.json({
            submissions: submissions.map((entry) => ({
                id: entry._id,
                student: entry.student
                    ? {
                          fullName: entry.student.fullName,
                          studentId: entry.student.student?.studentId ?? null,
                      }
                    : null,
                task: entry.task,
                status: entry.status,
                answers: entry.answers,
                logText: entry.logText ?? null,
                logUrl: entry.logUrl ?? null,
                pointsAwarded: entry.pointsAwarded,
                reviewNote: entry.reviewNote ?? null,
                attempt: entry.attempt ?? 1,
                submittedAt: entry.submittedAt ?? entry.createdAt,
            })),
            pagination: pages,
        });
    }),
);

rewardsRouter.post(
    "/admin/submissions/:id/review",
    ...adminOnly,
    validate({ params: idParams, body: reviewBody }),
    route(async (req, res) => {
        const { decision, note } = req.body as z.infer<typeof reviewBody>;
        const submission = await reviewSubmission(
            req.user!._id,
            pathParam(req.params, "id"),
            decision,
            note,
        );
        res.json({ submission: presentSubmission(submission) });
    }),
);
