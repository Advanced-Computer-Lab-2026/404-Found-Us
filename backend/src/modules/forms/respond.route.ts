import { Router, type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { z } from "zod";
import {
    FILE_EXTENSIONS,
    MAX_FILE_BYTES,
    answerErrors,
    formSubmissionSchema,
    type AnswerValue,
} from "@404-found-us/shared";
import { requireAuth } from "../../middleware/requireAuth.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { STUDENT_ROLES, type UserDocument } from "../users/User.js";
import { EarnTask, TaskSubmission } from "../rewards/rewards.models.js";
import { awardFormReward } from "./formRewards.js";
import { Form, isClosed, toQuestion } from "./Form.js";
import { FormResponse } from "./FormResponse.js";
import { TeamMembership } from "./TeamMembership.js";
import { isInAudience } from "./audience.js";
import { findFile, findFiles, pruneUploads, readFile, saveFile } from "./files.js";
import {
    declineOtherInvites,
    notifyInvited,
    notifyRemoved,
    notifyReply,
    resolveTeammates,
    syncTeam,
    teamState,
} from "./team.js";

/** Answering a shared form: any signed-in user, limited to the form's audience. */
export const respondRouter = Router();

respondRouter.use(requireAuth);

const params = z.object({ publicId: z.uuid() });
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const responseParams = params.extend({ responseId: objectId });

function identity(user: UserDocument) {
    return {
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        studentId: user.student?.studentId,
        major: user.student?.major,
        semester: user.student?.currentSemester,
    };
}

/** Finds a published form this user may open, or answers the request and returns null. */
async function openForm(req: Request, res: Response) {
    const form = await Form.findOne({
        publicId: pathParam(req.params, "publicId"),
        status: { $ne: "Draft" },
    });
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return null;
    }
    const user = req.user!;
    const member = await isInAudience(form, user);
    // Creators can look at their own form without being part of its audience.
    const manages = user.role === "Administrator" || form.ownerId.equals(user._id);
    if (!member && !manages) {
        res.status(403).json({ error: "This form isn't open to your account" });
        return null;
    }
    return { form, preview: !member };
}

type OpenForm = NonNullable<Awaited<ReturnType<typeof openForm>>>;
type Answers = Record<string, AnswerValue>;

function reject(res: Response, status: number, error: string) {
    res.status(status).json({ error });
}

/** Whether this person may change anything on the form right now. */
function canAnswer(res: Response, { form, preview }: OpenForm) {
    if (preview) {
        reject(res, 403, "You are previewing this form and cannot answer it");
        return false;
    }
    if (isClosed(form)) {
        reject(res, 409, "This form is closed");
        return false;
    }
    return true;
}

function invalid(res: Response, issues: [string, string][]) {
    res.status(400).json({
        error: "Check your answers",
        issues: issues.map(([path, message]) => ({ path, message })),
    });
}

/** Checks the answers and finds the invited teammates; null when it has answered. */
async function checkAnswers(req: Request, res: Response, { form }: OpenForm) {
    const answers = req.body.answers as Answers;
    const errors = Object.entries(answerErrors(form.questions, answers));
    if (errors.length) {
        invalid(res, errors);
        return null;
    }
    let teammates: UserDocument[] = [];
    for (const question of form.questions) {
        const value = answers[question.id];
        if (value === undefined) continue;
        if (question.type === "file" && value !== "") {
            const file = await findFile(value as string);
            const own =
                file?.metadata?.formId.equals(form._id) &&
                file.metadata.userId.equals(req.user!._id) &&
                file.metadata.questionId === question.id;
            if (!own) {
                invalid(res, [[question.id, "Upload the file again"]]);
                return null;
            }
        }
        if (question.type === "team") {
            const found = await resolveTeammates(form, req.user!, value as string[]);
            if (found.problem) {
                invalid(res, [[question.id, found.problem]]);
                return null;
            }
            teammates = found.members;
        }
    }
    return { answers, teammates };
}

/**
 * Saves a response and, on a team form, its team in one transaction, so a person
 * can never end up with a response but a place in someone else's team.
 */
async function saveResponse(req: Request, res: Response, opened: OpenForm, responseId?: string) {
    const { form } = opened;
    if (
        req.body.structureVersion !== undefined &&
        req.body.structureVersion !== form.structureVersion
    ) {
        reject(
            res,
            409,
            "This form changed while you were answering. Reload it before submitting.",
        );
        return;
    }
    const user = req.user!;
    const hasTeam = form.questions.some((question) => question.type === "team");
    if (hasTeam && (await teamState(form, user._id)).joined) {
        reject(res, 409, "You are in someone else's team. Leave it to submit your own.");
        return;
    }
    const checked = await checkAnswers(req, res, opened);
    if (!checked) return;

    const session = await mongoose.startSession();
    try {
        const saved = await session.withTransaction(async () => {
            // Validate against the same structure that is committed with the
            // response. This also serializes first submissions with form edits.
            const unchanged = await Form.updateOne(
                {
                    _id: form._id,
                    status: "Published",
                    $and: [
                        {
                            $or: [
                                { structureVersion: form.structureVersion },
                                ...(form.structureVersion === 0
                                    ? [{ structureVersion: { $exists: false } }]
                                    : []),
                            ],
                        },
                        { $or: [{ closesAt: null }, { closesAt: { $gt: new Date() } }] },
                    ],
                },
                { $inc: { __v: 1 } },
                { session, timestamps: false },
            );
            if (unchanged.matchedCount === 0) return { changed: true } as const;
            let id: mongoose.Types.ObjectId;
            if (responseId) {
                const updated = await FormResponse.findOneAndUpdate(
                    { _id: responseId, formId: form._id, userId: user._id },
                    { $set: { answers: checked.answers } },
                    { session, returnDocument: "after" },
                );
                if (!updated) return null;
                id = updated._id;
            } else {
                const [created] = await FormResponse.create(
                    [
                        {
                            formId: form._id,
                            userId: user._id,
                            single: !form.allowMultiple,
                            answers: checked.answers,
                            respondent: identity(user),
                        },
                    ],
                    { session },
                );
                id = created!._id;
            }
            const team = hasTeam
                ? await syncTeam(session, form, id, user, checked.teammates)
                : { invited: [], removed: [] };
            const pointsAwarded = responseId ? 0 : await awardFormReward(form, user, session);
            return { id, pointsAwarded, ...team };
        });
        if (!saved) {
            reject(res, 404, "Response not found");
            return;
        }
        if ("changed" in saved) {
            reject(
                res,
                409,
                "This form changed or closed while you were answering. Reload it before submitting.",
            );
            return;
        }
        // Notifications go out only after the transaction has committed.
        if (hasTeam) {
            await declineOtherInvites(form, user._id);
            await notifyInvited(form, saved.invited);
            await notifyRemoved(form, saved.removed);
        }
        res.status(responseId ? 200 : 201).json({
            response: { id: String(saved.id) },
            pointsAwarded: saved.pointsAwarded,
        });
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        reject(res, 409, "You have already answered this form or joined a team");
    } finally {
        await session.endSession();
    }
}

respondRouter.get("/:publicId", validate({ params }), async (req, res) => {
    const opened = await openForm(req, res);
    if (!opened) return;
    const { form, preview } = opened;
    const userId = req.user!._id;
    const latest = await FormResponse.findOne({ formId: form._id, userId }).sort({
        createdAt: -1,
    });
    const files = await findFiles({ "metadata.formId": form._id, "metadata.userId": userId });
    const task = form.rewardPoints ? await EarnTask.findOne({ formId: form._id }) : null;
    const rewarded = task
        ? await TaskSubmission.findOne({ task: task._id, student: userId })
        : null;
    res.json({
        form: {
            title: form.title,
            description: form.description,
            questions: form.questions.map(toQuestion),
            closesAt: form.closesAt?.toISOString() ?? null,
            closed: isClosed(form),
            allowEdit: form.allowEdit,
            allowMultiple: form.allowMultiple,
            structureVersion: form.structureVersion,
            rewardPoints: form.rewardPoints ?? 0,
        },
        respondent: identity(req.user!),
        response: latest ? { id: String(latest._id), answers: latest.answers } : null,
        files: Object.fromEntries(files.map((file) => [String(file._id), file.filename])),
        team: await teamState(form, userId),
        preview,
        rewards: {
            eligible: !preview && STUDENT_ROLES.some((role) => role === req.user!.role),
            awardedPoints: rewarded?.pointsAwarded ?? 0,
        },
    });
});

respondRouter.post(
    "/:publicId",
    validate({ params, body: formSubmissionSchema }),
    async (req, res) => {
        const opened = await openForm(req, res);
        if (!opened || !canAnswer(res, opened)) return;
        await saveResponse(req, res, opened);
    },
);

respondRouter.put(
    "/:publicId/responses/:responseId",
    validate({ params: responseParams, body: formSubmissionSchema }),
    async (req, res) => {
        const opened = await openForm(req, res);
        if (!opened || !canAnswer(res, opened)) return;
        if (!opened.form.allowEdit) {
            reject(res, 409, "Responses to this form cannot be edited");
            return;
        }
        await saveResponse(req, res, opened, pathParam(req.params, "responseId"));
    },
);

// Accepting joins the team; declining also leaves one already joined.
respondRouter.post(
    "/:publicId/invitations/:invitationId",
    validate({
        params: params.extend({ invitationId: objectId }),
        body: z.object({ accept: z.boolean() }),
    }),
    async (req, res) => {
        const opened = await openForm(req, res);
        if (!opened || !canAnswer(res, opened)) return;
        const { form } = opened;
        const row = await TeamMembership.findOne({
            _id: pathParam(req.params, "invitationId"),
            formId: form._id,
            userId: req.user!._id,
            leaderId: { $ne: req.user!._id },
        });
        const accept = req.body.accept as boolean;
        if (!row || row.status === "Declined" || (accept && row.status === "Accepted")) {
            reject(res, 404, "This invitation is no longer open");
            return;
        }
        if (accept && (await FormResponse.exists({ formId: form._id, userId: req.user!._id }))) {
            reject(res, 409, "You have already submitted your own response");
            return;
        }
        row.status = accept ? "Accepted" : "Declined";
        try {
            await row.save();
        } catch (error) {
            if ((error as { code?: number }).code !== 11000) throw error;
            reject(res, 409, "You are already in a team");
            return;
        }
        await notifyReply(form, row);
        if (accept) await declineOtherInvites(form, req.user!._id);
        res.status(204).end();
    },
);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    // Keeps non-Latin file names readable.
    defParamCharset: "utf8",
}).single("file");

function receiveFile(req: Request, res: Response, next: NextFunction) {
    upload(req, res, (error: unknown) => {
        if (error instanceof multer.MulterError) {
            reject(
                res,
                400,
                error.code === "LIMIT_FILE_SIZE" ? "Files can be up to 5 MB" : error.message,
            );
            return;
        }
        next(error);
    });
}

respondRouter.post(
    "/:publicId/files/:questionId",
    validate({ params: params.extend({ questionId: z.uuid() }) }),
    receiveFile,
    async (req, res) => {
        const opened = await openForm(req, res);
        if (!opened || !canAnswer(res, opened)) return;
        const questionId = pathParam(req.params, "questionId");
        if (!opened.form.questions.some((q) => q.id === questionId && q.type === "file")) {
            reject(res, 404, "No such file question");
            return;
        }
        if (!req.file) {
            reject(res, 400, "Choose a file");
            return;
        }
        const name = req.file.originalname;
        const extension = name.split(".").pop()?.toLowerCase();
        if (!FILE_EXTENSIONS.some((allowed) => allowed === extension)) {
            reject(res, 400, `Allowed file types: ${FILE_EXTENSIONS.join(", ")}`);
            return;
        }
        const owner = { formId: opened.form._id, userId: req.user!._id, questionId };
        const id = await saveFile(name, req.file.buffer, owner);
        await pruneUploads(owner, id);
        res.status(201).json({ file: { id, name } });
    },
);

/** A respondent can fetch their own uploads; the form's managers can fetch any. */
respondRouter.get(
    "/:publicId/files/:fileId",
    validate({ params: params.extend({ fileId: objectId }) }),
    async (req, res, next) => {
        const opened = await openForm(req, res);
        if (!opened) return;
        const fileId = pathParam(req.params, "fileId");
        const file = await findFile(fileId);
        const user = req.user!;
        const manages = user.role === "Administrator" || opened.form.ownerId.equals(user._id);
        if (
            !file?.metadata?.formId.equals(opened.form._id) ||
            (!manages && !file.metadata.userId.equals(user._id))
        ) {
            reject(res, 404, "File not found");
            return;
        }
        // Always a download, never rendered in the app's own origin.
        res.attachment(file.filename).type("application/octet-stream");
        readFile(fileId).on("error", next).pipe(res);
    },
);
