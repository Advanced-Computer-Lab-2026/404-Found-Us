import { Router } from "express";
import { z } from "zod";
import { FORM_CREATOR_ROLES, formInputSchema, type FormInput } from "@404-found-us/shared";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { toQuestion } from "./Form.js";
import { FormTemplate, type IFormTemplate } from "./FormTemplate.js";

/** A creator's saved starting points. An audience and closing date are never kept. */
export const templateRouter = Router();

templateRouter.use(requireAuth, requireRole(...FORM_CREATOR_ROLES));

const idParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid id") });

function serialize(template: IFormTemplate & { _id: unknown }) {
    return {
        id: String(template._id),
        title: template.title,
        description: template.description,
        questions: template.questions.map(toQuestion),
        allowEdit: template.allowEdit,
        allowMultiple: template.allowMultiple,
    };
}

templateRouter.get("/", async (req, res) => {
    const templates = await FormTemplate.find({ ownerId: req.user!._id }).sort({ createdAt: -1 });
    res.json({ templates: templates.map(serialize) });
});

templateRouter.post("/", validate({ body: formInputSchema }), async (req, res) => {
    const { title, description, questions, allowEdit, allowMultiple } = req.body as FormInput;
    const template = await FormTemplate.create({
        ownerId: req.user!._id,
        title,
        description,
        questions,
        allowEdit,
        allowMultiple,
    });
    res.status(201).json({ template: serialize(template) });
});

templateRouter.delete("/:id", validate({ params: idParams }), async (req, res) => {
    const { deletedCount } = await FormTemplate.deleteOne({
        _id: pathParam(req.params, "id"),
        ownerId: req.user!._id,
    });
    if (!deletedCount) {
        res.status(404).json({ error: "Template not found" });
        return;
    }
    res.status(204).end();
});
