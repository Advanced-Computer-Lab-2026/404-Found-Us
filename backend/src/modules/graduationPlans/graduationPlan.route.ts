import { Router, type Request, type Response } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { GraduationPlan, type GraduationPlanDocument } from "./GraduationPlan.js";
import { PlanningRefusal, loadPlanningContext, type PlanningContext } from "./graduationPlanData.js";
import { evaluatePlan, proposePlacements, type Placements } from "./graduationPlanner.js";

export const graduationPlanRouter = Router();

// Req 103: creating a graduation plan is an Advisor task.
function rejectUnlessAdvisor(req: Request, res: Response): boolean {
    if (req.user?.role === "Advisor") return false;
    res.status(403).json({ error: "Only advisors can create graduation plans" });
    return true;
}

/** Reads [{ courseCode, termKey }] from a request body; null when it is malformed. */
function readPlacements(body: unknown): Placements | null {
    const raw = (body as { placements?: unknown } | null)?.placements;
    if (!Array.isArray(raw)) return null;

    const placements: Placements = new Map();
    for (const item of raw) {
        const courseCode = (item as { courseCode?: unknown })?.courseCode;
        const termKey = (item as { termKey?: unknown })?.termKey;
        if (typeof courseCode !== "string" || !courseCode.trim()) return null;
        if (termKey !== null && typeof termKey !== "string") return null;
        placements.set(courseCode.trim(), termKey);
    }
    return placements;
}

/** Remaining courses missing from the placements count as unassigned. */
function withEveryRemainingCourse(context: PlanningContext, placements: Placements): Placements {
    const complete: Placements = new Map(
        context.input.remaining.map((course) => [course.courseCode, null]),
    );
    for (const [code, key] of placements) complete.set(code, key);
    return complete;
}

function savedPlacements(draft: GraduationPlanDocument): Placements {
    return new Map(draft.placements.map((item) => [item.courseCode, item.termKey]));
}

function presentStudent(context: PlanningContext) {
    const { student } = context;
    return {
        studentId: student.student!.studentId,
        fullName: student.fullName,
        major: student.student!.major,
        currentSemester: student.student!.currentSemester,
        gpa: student.student!.gpa ?? null,
        academicStanding: student.student!.academicStanding,
    };
}

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof PlanningRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

/**
 * GET /api/graduation-plans/students/:studentId
 *
 * The advisor's saved draft for this student, recomputed against live data.
 * Without a draft the regular semester courses are in place and every failed
 * course is unassigned, for the advisor to assign.
 */
graduationPlanRouter.get("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);

        const draft = await GraduationPlan.findOne({
            studentId: context.student._id,
            advisorId: req.user!._id,
        });

        const currentKeys = context.input.terms.map((term) => term.key);
        const notes = [...context.notes];
        let placements: Placements;
        if (draft) {
            placements = withEveryRemainingCourse(context, savedPlacements(draft));
            if (draft.termKeys.join("|") !== currentKeys.join("|")) {
                notes.push(
                    "This draft was made for earlier terms. Courses in terms that have passed are now unassigned.",
                );
                for (const [code, key] of placements) {
                    if (key !== null && !currentKeys.includes(key)) placements.set(code, null);
                }
            }
        } else {
            placements = withEveryRemainingCourse(context, new Map());
        }

        res.json({
            student: presentStudent(context),
            draft: draft ? { savedAt: draft.updatedAt } : null,
            plan: evaluatePlan(context.input, placements, notes),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * POST /api/graduation-plans/students/:studentId/preview  { placements? }
 *
 * Checks the advisor's edits without saving. Without placements it returns a
 * newly generated proposal.
 */
graduationPlanRouter.post("/students/:studentId/preview", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);

        const hasPlacements = (req.body as { placements?: unknown } | null)?.placements !== undefined;
        let placements: Placements;
        if (hasPlacements) {
            const read = readPlacements(req.body);
            if (!read) {
                res.status(400).json({ error: "placements must be a list of { courseCode, termKey }" });
                return;
            }
            placements = withEveryRemainingCourse(context, read);
        } else {
            placements = proposePlacements(context.input);
        }

        res.json({
            student: presentStudent(context),
            plan: evaluatePlan(context.input, placements, context.notes),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * PUT /api/graduation-plans/students/:studentId  { placements }
 *
 * Saves the advisor's private draft. Courses may still be unassigned while it
 * is a draft, but a placement that breaks an offering, prerequisite or
 * credit-hour rule is refused.
 */
graduationPlanRouter.put("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);

        const read = readPlacements(req.body);
        if (!read) {
            res.status(400).json({ error: "placements must be a list of { courseCode, termKey }" });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const plan = evaluatePlan(context.input, placements, context.notes);
        if (plan.violations.length > 0) {
            res.status(422).json({
                error: "Fix the highlighted problems before saving.",
                plan,
            });
            return;
        }

        const draft = await GraduationPlan.findOneAndUpdate(
            { studentId: context.student._id, advisorId: req.user!._id },
            {
                $set: {
                    status: "draft",
                    termKeys: context.input.terms.map((term) => term.key),
                    placements: [...placements].map(([courseCode, termKey]) => ({
                        courseCode,
                        termKey,
                    })),
                },
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );

        res.json({
            student: presentStudent(context),
            draft: { savedAt: draft!.updatedAt },
            plan,
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});
