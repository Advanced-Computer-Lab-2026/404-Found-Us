import { Router, type Request, type Response } from "express";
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
import { announceForm } from "./announce.js";
import { audienceUsers, summarizeAudience } from "./audience.js";
import { formResults, resultsCsv } from "./results.js";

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

function toFields({ closesAt, ...input }: FormInput) {
    return { ...input, closesAt: closesAt ? new Date(closesAt) : undefined };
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
        updatedAt: form.updatedAt.toISOString(),
    };
}

formRouter.get("/", async (req, res) => {
    const forms = await Form.find(visibleTo(req)).sort({ updatedAt: -1 });
    res.json({ forms: forms.map(serialize) });
});

formRouter.post("/", validate({ body: formInputSchema }), async (req, res) => {
    const form = await Form.create({ ...toFields(req.body), ownerId: req.user!._id });
    res.status(201).json({ form: serialize(form) });
});

formRouter.get("/:id", validate({ params: idParams }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    const owner = await User.findById(form.ownerId);
    res.json({ form: { ...serialize(form), ownerRole: owner?.role } });
});

formRouter.put("/:id", validate({ params: idParams, body: formInputSchema }), async (req, res) => {
    const form = await findVisible(req);
    if (!form) {
        res.status(404).json({ error: "Form not found" });
        return;
    }
    if (form.status !== "Draft") {
        res.status(409).json({ error: "Only drafts can be edited" });
        return;
    }
    form.set(toFields(req.body));
    await form.save();
    res.json({ form: serialize(form) });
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
        await form.save();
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
    await form.save();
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
