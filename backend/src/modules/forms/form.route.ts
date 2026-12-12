import { Router, type Request, type Response } from "express";
import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { z } from "zod";
import {
    FORM_CREATOR_ROLES,
    audienceSchema,
    formInputSchema,
    publishOptionsSchema,
    type FormInput,
    type PublishOptions,
} from "@404-found-us/shared";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { User } from "../users/User.js";
import { Form, toQuestion, type IForm } from "./Form.js";
import { FormResponse } from "./FormResponse.js";
import { announceForm } from "./announce.js";
import { audienceUsers, summarizeAudience } from "./audience.js";
import { formResults, resultsCsv } from "./results.js";
import { syncFormRewardTask } from "./formRewards.js";
import { EarnTask } from "../rewards/rewards.models.js";

export const formRouter = Router();

formRouter.use(requireAuth, requireRole(...FORM_CREATOR_ROLES));

const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });

/** Administrators manage every form; other creators only their own. */
function visibleTo(req: Request) {
    return req.user!.role === "Administrator" ? {} : { ownerId: req.user!._id };
}

function findVisible(req: Request) {
    return Form.findOne({ _id: pathParam(req.params, "id"), ...visibleTo(req) });
}

function toFields({ closesAt, rewardPoints = 0, ...input }: FormInput) {
    return { ...input, rewardPoints, closesAt: closesAt ? new Date(closesAt) : undefined };
}

function serialize(form: IForm & { _id: unknown }) {
    return {
        id: String(form._id),
        publicId: form.publicId,
        title: form.title,
        description: form.description,
        questions: form.questions.map(toQuestion),
        status: form.status,
        // An audience saved in an older shape has to be chosen again.
        audience: audienceSchema.safeParse(form.audience).data ?? null,
        closesAt: form.closesAt?.toISOString() ?? null,
        allowEdit: form.allowEdit,
        allowMultiple: form.allowMultiple,
        rewardPoints: form.rewardPoints ?? 0,
        updatedAt: form.updatedAt.toISOString(),
    };
}

formRouter.get("/", async (req, res) => {
    const forms = await Form.find(visibleTo(req)).sort({ updatedAt: -1 });
    res.json({ forms: forms.map(serialize) });
});

formRouter.post("/", validate({ body: formInputSchema }), async (req, res) => {
    if (req.body.rewardPoints > 0 && req.user!.role !== "Administrator") {
        res.status(403).json({ error: "Only administrators can award reward points." });
        return;
    }
    const form = await mongoose.connection.transaction(async (session) => {
        const [created] = await Form.create([{ ...toFields(req.body), ownerId: req.user!._id }], {
            session,
        });
        await syncFormRewardTask(created!, session);
        return created!;
    });
    res.status(201).json({ form: serialize(form) });
});

formRouter.get("/:id", validate({ params: idParams }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    const [owner, responseCount] = await Promise.all([
        User.findById(form.ownerId),
        FormResponse.countDocuments({ formId: form._id }),
    ]);
    res.json({ form: { ...serialize(form), ownerRole: owner?.role, responseCount } });
});

formRouter.put("/:id", validate({ params: idParams, body: formInputSchema }), async (req, res) => {
    const session = await mongoose.startSession();
    try {
        const result = await session.withTransaction(async () => {
            const form = await findVisible(req).session(session);
            if (!form) return { status: 404, error: "Form not found" };
            if (form.status === "Closed") {
                return { status: 409, error: "Closed forms cannot be edited" };
            }
            const input: FormInput = {
                ...req.body,
                rewardPoints: req.body.rewardPoints ?? form.rewardPoints ?? 0,
            };
            if (
                input.rewardPoints !== (form.rewardPoints ?? 0) &&
                req.user!.role !== "Administrator"
            ) {
                return { status: 403, error: "Only administrators can change reward points." };
            }
            const responseCount = await FormResponse.countDocuments({ formId: form._id }).session(
                session,
            );
            const structureChanged = !isDeepStrictEqual(
                {
                    questions: form.questions.map(toQuestion),
                    audience: audienceSchema.safeParse(form.audience).data ?? null,
                    allowEdit: form.allowEdit,
                    allowMultiple: form.allowMultiple,
                    rewardPoints: form.rewardPoints ?? 0,
                },
                {
                    questions: input.questions.map(toQuestion),
                    audience: input.audience,
                    allowEdit: input.allowEdit,
                    allowMultiple: input.allowMultiple,
                    rewardPoints: input.rewardPoints,
                },
            );
            if (responseCount > 0 && structureChanged) {
                return {
                    status: 409,
                    code: "FORM_STRUCTURE_LOCKED",
                    error: "Responses have arrived. Only the title, description and closing date can now be edited.",
                };
            }
            form.set(toFields(input));
            if (form.status === "Published" && structureChanged) {
                if (form.questions.length === 0) {
                    return { status: 409, error: "A published form needs at least one question" };
                }
                const { problem } = await summarizeAudience(form);
                if (problem) return { status: 409, error: problem };
            }
            if (structureChanged) form.structureVersion += 1;
            // Submissions write this document too, so a first response and an
            // edit cannot both commit based on an obsolete response count.
            form.increment();
            await form.save({ session });
            await syncFormRewardTask(form, session);
            return { form: serialize(form), responseCount };
        });
        if (result.status !== undefined) {
            res.status(result.status).json({ error: result.error, code: result.code });
        } else {
            res.json({ form: { ...result.form, responseCount: result.responseCount } });
        }
    } finally {
        await session.endSession();
    }
});

formRouter.delete("/:id", validate({ params: idParams }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    if (form.status !== "Draft") {
        res.status(409).json({ error: "Only drafts can be deleted" });
        return;
    }
    await form.deleteOne();
    await EarnTask.deleteMany({ formId: form._id });
    res.status(204).end();
});

/** Who the saved audience reaches, and what stops the form being published. */
formRouter.get("/:id/audience", validate({ params: idParams }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    res.json(await summarizeAudience(form));
});

// A publish with no body announces nothing.
const publishBody = z.preprocess((body) => body ?? {}, publishOptionsSchema);

formRouter.post(
    "/:id/publish",
    validate({ params: idParams, body: publishBody }),
    async (req, res) => {
        const form = await findVisible(req);
        if (!form) {
            res.status(404).json({ error: "Form not found" });
            return;
        }
        if (form.status !== "Draft") {
            res.status(409).json({ error: "This form is already published" });
            return;
        }
        if (form.questions.length === 0) {
            res.status(409).json({ error: "Add at least one question first" });
            return;
        }
        if (form.closesAt && form.closesAt <= new Date()) {
            res.status(409).json({ error: "The closing date has already passed" });
            return;
        }
        const { problem } = await summarizeAudience(form);
        if (problem) {
            res.status(409).json({ error: problem });
            return;
        }
        form.status = "Published";
        await mongoose.connection.transaction(async (session) => {
            await form.save({ session });
            await syncFormRewardTask(form, session);
        });
        const options = req.body as PublishOptions;
        if (options.notify || options.email) {
            await announceForm(form, await audienceUsers(form), options);
        }
        res.json({ form: serialize(form) });
    },
);

formRouter.post("/:id/close", validate({ params: idParams }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    if (form.status !== "Published") {
        res.status(409).json({ error: "Only published forms can be closed" });
        return;
    }
    form.status = "Closed";
    await mongoose.connection.transaction(async (session) => {
        await form.save({ session });
        await syncFormRewardTask(form, session);
    });
    res.json({ form: serialize(form) });
});

/** The form whose results were asked for; null when the request has been answered. */
async function findAnswerable(req: Request, res: Response) {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return null;
    }
    if (form.status === "Draft") {
        res.status(409).json({ error: "A draft has no responses yet" });
        return null;
    }
    return form;
}

formRouter.get("/:id/results", validate({ params: idParams }), async (req, res) => {
    const form = await findAnswerable(req, res);
    if (form) res.json(await formResults(form));
});

formRouter.get("/:id/export.csv", validate({ params: idParams }), async (req, res) => {
    const form = await findAnswerable(req, res);
    if (!form) return;
    const csv = await resultsCsv(form);
    res.attachment(`${form.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "form"}.csv`);
    res.type("text/csv").send(csv);
});
