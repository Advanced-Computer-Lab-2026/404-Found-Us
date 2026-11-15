import { Router } from "express";
import mongoose from "mongoose";
import { TermSchema } from "../../../../shared/src/schemas/term.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { sendAdvisingDeadlineEmails } from "../notifications/notification.route.js";
import { AcademicTerm } from "./AcademicTerm.js";

export const termRouter = Router();

// Req 121: a new or moved advising deadline may already be within the reminder
// window, so check right away instead of waiting for the 12-hour check. Runs in
// the background so the Admin's save is not slowed down by sending emails.
function checkDeadlineEmailsNow(): void {
    void sendAdvisingDeadlineEmails().catch((error) =>
        console.error("[reminders] Advising deadline check failed", error),
    );
}

function zodMessage(error: { issues: { message: string }[] }): string {
    return error.issues.map((issue) => issue.message).join(". ") || "Invalid term data";
}
// Returns true if the error was handled and a response was sent
function handleSaveError(error: unknown, res: any): boolean {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
        res.status(409).json({ error: "Another term is already active" });
        return true;
    }
    if (error instanceof mongoose.Error.ValidationError) {
        res.status(400).json({ error: error.message });
        return true;
    }
    return false;
}


// GET /academicterm - List terms, or get the active one with ?active=true
termRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (req.query.active === "true") {
            res.json(await AcademicTerm.findOne({ isActive: true }));
            return;
        }
        res.json(await AcademicTerm.find().sort({ termStart: -1 }));
    } catch (error) {
        next(error);
    }
});

// GET /academicterm/:termId - Get a specific term by ID
termRouter.get("/:termId", requireAuth, async (req, res, next) => {
    try {
        const termId = String(req.params.termId);
        if (!mongoose.isValidObjectId(termId)) {
            res.status(404).json({ error: "Invalid Term ID" });
            return;
        }
        const term = await AcademicTerm.findById(termId);
        if (!term) {
            res.status(404).json({ error: "Term not found" });
            return;
        }
        res.json(term);
    } catch (error) {
        next(error);
    }
});

// POST /academicterm - Create a new term
termRouter.post("/", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const parsed = TermSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: zodMessage(parsed.error) });
            return;
        }

        const term = new AcademicTerm(parsed.data);
        await term.save();
        checkDeadlineEmailsNow();
        res.status(201).json(term);
    } catch (error) {
        if (!handleSaveError(error, res)) next(error);
    }
});

// PUT /academicterm/:termId - Update a term
termRouter.put("/:termId", requireAuth, requireRole("Administrator"), async (req, res, next) => {
    try {
        const termId = String(req.params.termId);
        if (!mongoose.isValidObjectId(termId)) {
            res.status(404).json({ error: "Invalid Term ID" });
            return;
        }

        const term = await AcademicTerm.findById(termId);
        if (!term) {
            res.status(404).json({ error: "Term not found" });
            return;
        }

        const parsed = TermSchema.safeParse({ ...term.toObject(), ...req.body });
        if (!parsed.success) {
            res.status(400).json({ error: zodMessage(parsed.error) });
            return;
        }

        term.set(parsed.data);
        await term.save();
        checkDeadlineEmailsNow();
        res.json(term);
    } catch (error) {
        if (!handleSaveError(error, res)) next(error);
    }
});

export default termRouter;
