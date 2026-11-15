import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, type UserDocument } from "../users/User.js";
import { GraduationPlan, type GraduationPlanDocument } from "./GraduationPlan.js";
import {
    GRADUATION_PLAN_SEMESTER,
    PlanningRefusal,
    loadPlanningContext,
    type PlanningContext,
} from "./graduationPlanData.js";
import { evaluatePlan, proposePlacements, type Placements } from "./graduationPlanner.js";

export const graduationPlanRouter = Router();

// The student's pending-request tag while a plan awaits the Coordinator.
const PENDING_REQUEST_TYPE = "Graduation Plan Approval";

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

function savedPlacements(plan: GraduationPlanDocument): Placements {
    return new Map(plan.placements.map((item) => [item.courseCode, item.termKey]));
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

/** What the page needs to know about the stored plan, or null when there is none. */
function presentSaved(plan: GraduationPlanDocument | null) {
    if (!plan) return null;
    return {
        status: plan.status,
        savedAt: plan.updatedAt,
        submittedAt: plan.submittedAt ?? null,
    };
}

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof PlanningRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

function findOwnPlan(context: PlanningContext, req: Request) {
    return GraduationPlan.findOne({
        studentId: context.student._id,
        advisorId: req.user!._id,
    });
}

/**
 * Req 110: which submitted plans the signed-in user may see. An Advisor sees
 * the plans they submitted (even for a student since reassigned), a
 * Coordinator sees every submitted plan. Drafts are never included: they stay
 * private to their creating Advisor (Req 106). Null for any other role.
 */
function submittedPlansVisibleTo(req: Request): Record<string, unknown> | null {
    const notDraft = { status: { $ne: "draft" } };
    if (req.user?.role === "Coordinator") return notDraft;
    if (req.user?.role === "Advisor") return { ...notDraft, advisorId: req.user._id };
    return null;
}

function rejectUnlessAllowedToSeeSubmitted(req: Request, res: Response): Record<string, unknown> | null {
    const scope = submittedPlansVisibleTo(req);
    if (!scope) {
        res.status(403).json({ error: "Only advisors and coordinators can view submitted graduation plans" });
    }
    return scope;
}

/** The plan's student and advisor, filled in from their user records. */
type PlanParties = { studentId: UserDocument | null; advisorId: UserDocument | null };

function presentPerson(user: UserDocument | null) {
    if (!user) return null;
    return { id: user._id.toString(), fullName: user.fullName, email: user.email };
}

function presentPlanStudent(user: UserDocument | null) {
    if (!user?.student) return null;
    return {
        studentId: user.student.studentId,
        fullName: user.fullName,
        email: user.email,
        major: user.student.major,
        currentSemester: user.student.currentSemester,
        gpa: user.student.gpa ?? null,
        academicStanding: user.student.academicStanding,
    };
}

/**
 * GET /api/graduation-plans/submitted
 *
 * Req 110: submitted plans with their statuses, newest first.
 */
graduationPlanRouter.get("/submitted", requireAuth, async (req, res, next) => {
    try {
        const scope = rejectUnlessAllowedToSeeSubmitted(req, res);
        if (!scope) return;

        const plans = await GraduationPlan.find(scope)
            .sort({ submittedAt: -1 })
            .populate<PlanParties>([
                { path: "studentId", select: "fullName email student" },
                { path: "advisorId", select: "fullName email" },
            ]);

        res.json(
            plans.map((plan) => {
                const submitted = plan.submittedPlan as
                    | { summary?: { remainingCourses: number; remainingCredits: number } }
                    | undefined;
                return {
                    id: plan._id.toString(),
                    status: plan.status,
                    submittedAt: plan.submittedAt ?? null,
                    student: presentPlanStudent(plan.studentId),
                    advisor: presentPerson(plan.advisorId),
                    failedCourses: submitted?.summary?.remainingCourses ?? null,
                    failedCredits: submitted?.summary?.remainingCredits ?? null,
                };
            }),
        );
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/graduation-plans/submitted/:planId
 *
 * Req 110: one submitted plan, exactly as it was submitted, read-only. A
 * draft answers 404 like a plan that does not exist, so it stays private.
 */
graduationPlanRouter.get("/submitted/:planId", requireAuth, async (req, res, next) => {
    try {
        const scope = rejectUnlessAllowedToSeeSubmitted(req, res);
        if (!scope) return;

        const planId = String(req.params.planId);
        const plan = mongoose.isValidObjectId(planId)
            ? await GraduationPlan.findOne({ ...scope, _id: planId }).populate<PlanParties>([
                  { path: "studentId", select: "fullName email student" },
                  { path: "advisorId", select: "fullName email" },
              ])
            : null;
        if (!plan) {
            res.status(404).json({ error: "Submitted graduation plan not found" });
            return;
        }

        res.json({
            id: plan._id.toString(),
            student: presentPlanStudent(plan.studentId),
            advisor: presentPerson(plan.advisorId),
            saved: {
                status: plan.status,
                savedAt: plan.updatedAt,
                submittedAt: plan.submittedAt ?? null,
            },
            plan: plan.submittedPlan,
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/graduation-plans/students
 *
 * The signed-in advisor's assigned advising students in their 8th semester
 * (the only ones a plan is made for), with the state of the advisor's plan:
 * none, draft or submitted.
 */
graduationPlanRouter.get("/students", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const advisorId = req.user!._id;

        const students = await User.find({
            role: "Advising Student",
            "student.assignedAdvisorId": advisorId,
            "student.currentSemester": GRADUATION_PLAN_SEMESTER,
        }).sort({ fullName: 1 });

        const plans = await GraduationPlan.find({
            advisorId,
            studentId: { $in: students.map((student) => student._id) },
        });
        const planByStudent = new Map(plans.map((plan) => [plan.studentId.toString(), plan]));

        res.json(
            students.map((student) => {
                const plan = planByStudent.get(student._id.toString()) ?? null;
                return {
                    studentId: student.student!.studentId,
                    fullName: student.fullName,
                    email: student.email,
                    major: student.student!.major,
                    currentSemester: student.student!.currentSemester,
                    saved: presentSaved(plan),
                };
            }),
        );
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/graduation-plans/students/:studentId
 *
 * The advisor's own plan for this student. A submitted plan is shown exactly
 * as it was submitted. A draft is recomputed against live data. Without a
 * plan the regular semester courses are in place and every failed course is
 * unassigned, for the advisor to assign.
 */
graduationPlanRouter.get("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);
        const saved = await findOwnPlan(context, req);

        if (saved?.status === "submitted" && saved.submittedPlan) {
            res.json({
                student: presentStudent(context),
                saved: presentSaved(saved),
                plan: saved.submittedPlan,
            });
            return;
        }

        const currentKeys = context.input.terms.map((term) => term.key);
        const notes = [...context.notes];
        let placements: Placements;
        if (saved) {
            placements = withEveryRemainingCourse(context, savedPlacements(saved));
            if (saved.termKeys.join("|") !== currentKeys.join("|")) {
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
            saved: presentSaved(saved),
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
 * Req 104 and 106: creates or updates the advisor's private draft. Failed
 * courses may still be unassigned, but a placement that breaks an offering,
 * prerequisite or credit-hour rule is refused. A submitted plan cannot be
 * updated.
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

        const existing = await findOwnPlan(context, req);
        if (existing?.status === "submitted") {
            res.status(409).json({ error: "A submitted plan cannot be updated." });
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
            { studentId: context.student._id, advisorId: req.user!._id, status: "draft" },
            {
                $set: {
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
            saved: presentSaved(draft),
            plan,
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * DELETE /api/graduation-plans/students/:studentId
 *
 * Req 105: deletes the advisor's draft. A submitted plan cannot be deleted.
 */
graduationPlanRouter.delete("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);

        const existing = await findOwnPlan(context, req);
        if (!existing) {
            res.status(404).json({ error: "There is no saved draft to delete." });
            return;
        }
        if (existing.status === "submitted") {
            res.status(409).json({ error: "A submitted plan cannot be deleted." });
            return;
        }

        await GraduationPlan.deleteOne({ _id: existing._id, status: "draft" });
        res.json({ deleted: true });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * POST /api/graduation-plans/students/:studentId/submit  { placements }
 *
 * Req 107: submits the plan for the Coordinator's decision. Allowed only when
 * every failed course is assigned and no rule is broken. (An approved
 * exit-exam request could also cover the one unassigned failed course, but
 * exit-exam requests do not exist yet, Req 108-109.) The submitted plan is
 * stored as it is and becomes read-only.
 */
graduationPlanRouter.post("/students/:studentId/submit", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);

        const read = readPlacements(req.body);
        if (!read) {
            res.status(400).json({ error: "placements must be a list of { courseCode, termKey }" });
            return;
        }

        const existing = await findOwnPlan(context, req);
        if (existing?.status === "submitted") {
            res.status(409).json({ error: "This plan has already been submitted." });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const plan = evaluatePlan(context.input, placements, context.notes);
        if (!plan.complete) {
            res.status(422).json({
                error: "Assign every failed course to a valid term before submitting.",
                plan,
            });
            return;
        }

        const submittedAt = new Date();
        const submitted = await GraduationPlan.findOneAndUpdate(
            { studentId: context.student._id, advisorId: req.user!._id, status: "draft" },
            {
                $set: {
                    status: "submitted",
                    submittedAt,
                    submittedPlan: plan,
                    termKeys: context.input.terms.map((term) => term.key),
                    placements: [...placements].map(([courseCode, termKey]) => ({
                        courseCode,
                        termKey,
                    })),
                },
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );

        // Shows up under the "Graduation Plan Approval" pending-request filter.
        await User.updateOne(
            { _id: context.student._id },
            { $addToSet: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );

        res.json({
            student: presentStudent(context),
            saved: presentSaved(submitted),
            plan,
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});
