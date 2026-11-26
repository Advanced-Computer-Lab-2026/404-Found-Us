import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { notify, notifyCoordinators, studentLabel } from "../notifications/notify.js";
import { User, type UserDocument } from "../users/User.js";
import {
    GraduationPlan,
    SUBMITTED_PLAN_STATUSES,
    type GraduationPlanDocument,
    type IGraduationPlanReview,
    type PlanReviewOutcome,
} from "./GraduationPlan.js";
import {
    GRADUATION_PLAN_SEMESTER,
    PlanningRefusal,
    loadPlanningContext,
    type PlanningContext,
} from "./graduationPlanData.js";
import { evaluatePlan, proposePlacements, type Placements } from "./graduationPlanner.js";
import {
    applyApprovedExitExam,
    evaluateExitExamEligibility,
    latestExitExamRequest,
    presentExitExamRequestState,
} from "./exitExam.service.js";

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

/**
 * Remaining courses missing from the placements count as unassigned, except
 * regular courses (Req 103): they go back to their own semester's term, so a
 * draft saved before they could move, or a request that leaves one out or
 * unassigns it, keeps every regular course in the plan.
 */
function withEveryRemainingCourse(context: PlanningContext, placements: Placements): Placements {
    const complete: Placements = new Map(
        context.input.remaining.map((course) => [course.courseCode, course.defaultTermKey ?? null]),
    );
    for (const [code, key] of placements) {
        complete.set(code, key ?? defaultTermOf(context, code));
    }
    return complete;
}

function defaultTermOf(context: PlanningContext, code: string): string | null {
    return context.input.remaining.find((course) => course.courseCode === code)?.defaultTermKey ?? null;
}

function savedPlacements(plan: GraduationPlanDocument): Placements {
    return new Map(plan.placements.map((item) => [item.courseCode, item.termKey]));
}

/**
 * A draft's placements against today's terms (every failed course unassigned
 * when there is no draft). Courses in a term that has since passed go back to
 * unassigned, with a note saying so.
 */
function draftPlacements(
    context: PlanningContext,
    saved: GraduationPlanDocument | null,
): { placements: Placements; notes: string[] } {
    const currentKeys = context.input.terms.map((term) => term.key);
    const notes = [...context.notes];
    if (!saved) return { placements: withEveryRemainingCourse(context, new Map()), notes };

    const placements = withEveryRemainingCourse(context, savedPlacements(saved));
    if (saved.termKeys.join("|") !== currentKeys.join("|")) {
        notes.push(
            "This draft was made for earlier terms. Courses in terms that have passed are now unassigned.",
        );
        for (const [code, key] of placements) {
            if (key !== null && !currentKeys.includes(key)) {
                placements.set(code, defaultTermOf(context, code));
            }
        }
    }
    return { placements, notes };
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

function presentReview(review: IGraduationPlanReview | undefined) {
    if (!review) return null;
    return {
        outcome: review.outcome,
        note: review.note,
        reviewerName: review.reviewerName,
        reviewedAt: review.reviewedAt,
    };
}

/**
 * What the page needs to know about the stored plan, or null when there is
 * none. The latest review tells the Advisor why a plan came back (Req 113).
 */
function presentSaved(plan: GraduationPlanDocument | null) {
    if (!plan) return null;
    return {
        status: plan.status,
        savedAt: plan.updatedAt,
        submittedAt: plan.submittedAt ?? null,
        lastReview: presentReview(plan.reviews.at(-1)),
    };
}

/** "A submitted plan cannot be updated.", "An accepted plan cannot be deleted.", ... */
function lockedMessage(status: string, action: string): string {
    const article = /^[aeiou]/.test(status) ? "An" : "A";
    return `${article} ${status} plan cannot be ${action}.`;
}

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof PlanningRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

/**
 * evaluatePlan, then Req 107's exception: a failed course covered by an
 * approved exit exam (Req 109) no longer counts as unassigned.
 */
async function evaluateWithExitExam(
    context: PlanningContext,
    placements: Placements,
    notes: string[],
    req: Request,
) {
    return applyApprovedExitExam(
        evaluatePlan(context.input, placements, notes),
        context.student._id,
        req.user!._id,
    );
}

/** Req 108: whether an exit exam can be requested, and the latest request. */
async function exitExamState(context: PlanningContext, req: Request) {
    const eligibility = evaluateExitExamEligibility(context);
    const request = await latestExitExamRequest(context.student._id, req.user!._id);
    return {
        eligibility: {
            eligible: eligibility.eligible,
            reason: eligibility.reason,
            course: eligibility.course
                ? {
                      courseCode: eligibility.course.courseCode,
                      courseName: eligibility.course.courseName,
                      creditHours: eligibility.course.creditHours,
                  }
                : null,
        },
        request: presentExitExamRequestState(request),
    };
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

function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function queryText(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

class FilterError extends Error {}

/** A date from the query string, or null when absent; FilterError when unreadable. */
function queryDate(value: unknown, name: string): Date | null {
    const text = queryText(value);
    if (!text) return null;
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) throw new FilterError(`${name} must be a date`);
    return date;
}

/**
 * Req 111-112: narrows the visible plans by
 *   status     submitted | accepted
 *   advisor    the Advisor's user id
 *   from, to   submission date range, both ends included (ISO dates)
 *   search     a student ID, or an Advisor's name or GUC email
 * Drafts never match: the scope already leaves them out.
 */
async function submittedPlanFilters(query: Request["query"]): Promise<Record<string, unknown>[]> {
    const filters: Record<string, unknown>[] = [];

    const status = queryText(query.status);
    if (status) {
        if (!(SUBMITTED_PLAN_STATUSES as readonly string[]).includes(status)) {
            throw new FilterError(`status must be one of: ${SUBMITTED_PLAN_STATUSES.join(", ")}`);
        }
        filters.push({ status });
    }

    const advisor = queryText(query.advisor);
    if (advisor) {
        if (!mongoose.isValidObjectId(advisor)) throw new FilterError("advisor must be a user id");
        filters.push({ advisorId: new mongoose.Types.ObjectId(advisor) });
    }

    const from = queryDate(query.from, "from");
    const to = queryDate(query.to, "to");
    if (from || to) {
        filters.push({
            submittedAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) },
        });
    }

    const search = queryText(query.search);
    if (search) {
        const pattern = new RegExp(escapeRegex(search), "i");
        const [students, advisors] = await Promise.all([
            User.find({ "student.studentId": pattern }, "_id"),
            User.find({ role: "Advisor", $or: [{ fullName: pattern }, { email: pattern }] }, "_id"),
        ]);
        filters.push({
            $or: [
                { studentId: { $in: students.map((user) => user._id) } },
                { advisorId: { $in: advisors.map((user) => user._id) } },
            ],
        });
    }

    return filters;
}

/**
 * GET /api/graduation-plans/submitted?status=&advisor=&from=&to=&search=
 *
 * Req 110: submitted plans with their statuses, newest first. Req 111-112:
 * optionally filtered and searched.
 */
graduationPlanRouter.get("/submitted", requireAuth, async (req, res, next) => {
    try {
        const scope = rejectUnlessAllowedToSeeSubmitted(req, res);
        if (!scope) return;

        let filters: Record<string, unknown>[];
        try {
            filters = await submittedPlanFilters(req.query);
        } catch (error) {
            if (!(error instanceof FilterError)) throw error;
            res.status(400).json({ error: error.message });
            return;
        }

        const plans = await GraduationPlan.find({ $and: [scope, ...filters] })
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
                    lastReview: presentReview(plan.reviews.at(-1)),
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
                lastReview: presentReview(plan.reviews.at(-1)),
            },
            plan: plan.submittedPlan,
        });
    } catch (error) {
        next(error);
    }
});

/** Req 113: the response note a decision must come with. */
const MAX_NOTE_LENGTH = 1000;

function readNote(body: unknown): string | null {
    const note = (body as { note?: unknown } | null)?.note;
    if (typeof note !== "string") return null;
    const trimmed = note.trim();
    return trimmed && trimmed.length <= MAX_NOTE_LENGTH ? trimmed : null;
}

/**
 * POST /api/graduation-plans/submitted/:planId/accept   { note }
 * POST /api/graduation-plans/submitted/:planId/reject   { note }
 *
 * Req 113: the Coordinator decides on a plan that awaits a decision, with a
 * response note. Accepting confirms the student can complete the remaining
 * graduation requirements within one year; the plan stays read-only.
 * Rejecting returns it to its creating Advisor as a private draft, with the
 * same placements, to correct and resubmit.
 */
function decide(outcome: PlanReviewOutcome) {
    return async (req: Request, res: Response, next: (error?: unknown) => void) => {
        try {
            if (req.user?.role !== "Coordinator") {
                res.status(403).json({ error: "Only coordinators can accept or reject graduation plans" });
                return;
            }

            const note = readNote(req.body);
            if (!note) {
                res.status(400).json({
                    error: `A response note of up to ${MAX_NOTE_LENGTH} characters is required.`,
                });
                return;
            }

            const planId = String(req.params.planId);
            const existing = mongoose.isValidObjectId(planId)
                ? await GraduationPlan.findOne({ _id: planId, status: { $ne: "draft" } })
                : null;
            if (!existing) {
                res.status(404).json({ error: "Submitted graduation plan not found" });
                return;
            }
            if (existing.status !== "submitted") {
                res.status(409).json({ error: `This plan has already been ${existing.status}.` });
                return;
            }

            const review: IGraduationPlanReview = {
                outcome,
                note,
                reviewerId: req.user._id,
                reviewerName: req.user.fullName,
                reviewedAt: new Date(),
            };
            const change =
                outcome === "accepted"
                    ? { $set: { status: "accepted" }, $push: { reviews: review } }
                    : {
                          // Back to a private draft. The frozen copy goes: a
                          // draft is recomputed from live data when opened.
                          $set: { status: "draft" },
                          $unset: { submittedAt: "", submittedPlan: "" },
                          $push: { reviews: review },
                      };

            // Only while it still awaits a decision, so two decisions cannot race.
            const decided = await GraduationPlan.findOneAndUpdate(
                { _id: existing._id, status: "submitted" },
                change,
                { returnDocument: "after" },
            );
            if (!decided) {
                res.status(409).json({ error: "This plan has already been decided." });
                return;
            }

            // It no longer waits for the Coordinator.
            await User.updateOne(
                { _id: decided.studentId },
                { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
            );
            // The Advisor who made the plan hears the decision too, with the note,
            // since a rejected plan comes back to them as a draft to correct.
            await notify(decided.advisorId, {
                type: "REQUEST",
                title: outcome === "accepted" ? "Graduation plan accepted" : "Graduation plan returned",
                body:
                    outcome === "accepted"
                        ? `The graduation plan of ${await studentLabel(decided.studentId)} was accepted. Note: ${note}`
                        : `The graduation plan of ${await studentLabel(decided.studentId)} was returned to you as a draft. Note: ${note}`,
                link: { kind: "graduation-plan", id: decided._id.toString() },
                event: `graduation-plan-decision-advisor:${decided._id.toString()}:${review.reviewedAt.getTime()}`,
            });

            // Req 117: the student hears the decision. A rejection only says the
            // plan went back to the Advisor: the plan itself stays private until
            // it is accepted (Req 114).
            await notify(decided.studentId, {
                type: "REQUEST",
                title: outcome === "accepted" ? "Graduation plan accepted" : "Graduation plan returned",
                body:
                    outcome === "accepted"
                        ? `The Coordinator accepted your graduation plan. You can now view it. Coordinator's note: ${note}`
                        : "The Coordinator returned your graduation plan to your Advisor for changes. You will be able to view it once it is accepted.",
                link: { kind: "graduation-plan", id: decided._id.toString() },
                event: `graduation-plan-decision:${decided._id.toString()}:${review.reviewedAt.getTime()}`,
            });

            res.json({ id: decided._id.toString(), saved: presentSaved(decided) });
        } catch (error) {
            next(error);
        }
    };
}

graduationPlanRouter.post("/submitted/:planId/accept", requireAuth, decide("accepted"));
graduationPlanRouter.post("/submitted/:planId/reject", requireAuth, decide("rejected"));

/**
 * GET /api/graduation-plans/mine
 *
 * Req 114: an Advising Student views their own accepted graduation plan. The
 * plan is visible to the student only after the Coordinator accepted it: a
 * draft, a submitted plan awaiting a decision and a rejected plan (back to a
 * draft) all answer 404, exactly like a student with no plan, so the student
 * never sees work in progress. The plan is the frozen one the Coordinator
 * accepted, with the Coordinator's response note.
 */
graduationPlanRouter.get("/mine", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can view their graduation plan" });
            return;
        }

        const plan = await GraduationPlan.findOne({
            studentId: req.user._id,
            status: "accepted",
        })
            .sort({ updatedAt: -1 })
            .populate<PlanParties>([
                { path: "studentId", select: "fullName email student" },
                { path: "advisorId", select: "fullName email" },
            ]);
        if (!plan) {
            res.status(404).json({ error: "You have no accepted graduation plan yet" });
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
                lastReview: presentReview(plan.reviews.at(-1)),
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
 * GET /api/graduation-plans/progress
 *
 * What is left on each plan the Advisor still edits (no plan yet, or a
 * draft), worked out exactly as the plan page does. Separate from the list
 * because each one takes the full planning data, so the list can show first.
 * A plan that cannot be worked out is left out.
 */
graduationPlanRouter.get("/progress", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const advisorId = req.user!._id;

        const students = await User.find({
            role: "Advising Student",
            "student.assignedAdvisorId": advisorId,
            "student.currentSemester": GRADUATION_PLAN_SEMESTER,
        });
        const plans = await GraduationPlan.find({
            advisorId,
            studentId: { $in: students.map((student) => student._id) },
        });
        const planByStudent = new Map(plans.map((plan) => [plan.studentId.toString(), plan]));

        const results = await Promise.all(
            students.map(async (student) => {
                const plan = planByStudent.get(student._id.toString()) ?? null;
                if (plan && plan.status !== "draft") return null;
                const studentId = student.student!.studentId;
                try {
                    const context = await loadPlanningContext(studentId, advisorId);
                    const { placements, notes } = draftPlacements(context, plan);
                    const evaluated = await evaluateWithExitExam(context, placements, notes, req);
                    return {
                        studentId,
                        toPlace: evaluated.unassigned.length,
                        problems: evaluated.violations.length,
                        complete: evaluated.complete,
                    };
                } catch {
                    return null;
                }
            }),
        );
        res.json(results.filter((result) => result !== null));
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

        // Submitted or accepted: shown exactly as it was submitted.
        if (saved && saved.status !== "draft" && saved.submittedPlan) {
            res.json({
                student: presentStudent(context),
                saved: presentSaved(saved),
                plan: saved.submittedPlan,
                exitExam: await exitExamState(context, req),
            });
            return;
        }

        const { placements, notes } = draftPlacements(context, saved);

        res.json({
            student: presentStudent(context),
            saved: presentSaved(saved),
            plan: await evaluateWithExitExam(context, placements, notes, req),
            exitExam: await exitExamState(context, req),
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
            plan: await evaluateWithExitExam(context, placements, context.notes, req),
            exitExam: await exitExamState(context, req),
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
        if (existing && existing.status !== "draft") {
            res.status(409).json({ error: lockedMessage(existing.status, "updated") });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const plan = await evaluateWithExitExam(context, placements, context.notes, req);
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
            exitExam: await exitExamState(context, req),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * DELETE /api/graduation-plans/students/:studentId
 *
 * Req 105: deletes the advisor's draft. A submitted or accepted plan cannot be deleted.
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
        if (existing.status !== "draft") {
            res.status(409).json({ error: lockedMessage(existing.status, "deleted") });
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
 * every failed course is assigned and no rule is broken, or when the only
 * unassigned failed course has an approved exit-exam request (Req 108-109).
 * The submitted plan, with its exit exam, is stored as it is and becomes
 * read-only.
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
        if (existing && existing.status !== "draft") {
            res.status(409).json({ error: `This plan has already been ${existing.status}.` });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const plan = await evaluateWithExitExam(context, placements, context.notes, req);
        if (!plan.complete) {
            res.status(422).json({
                error: "Assign every failed course to a valid term (or get an approved exit exam for it) before submitting.",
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
        // Req 120: every Coordinator hears that a plan is waiting for a decision.
        await notifyCoordinators({
            type: "REQUEST",
            title: "Graduation plan submitted",
            body: `${req.user!.fullName} submitted a graduation plan for ${context.student.fullName} (${context.student.student?.studentId ?? "unknown"}). It is waiting for your decision.`,
            link: { kind: "graduation-plan", id: submitted._id.toString() },
            event: `graduation-plan-submitted:${submitted._id.toString()}:${submittedAt.getTime()}`,
        });

        res.json({
            student: presentStudent(context),
            saved: presentSaved(submitted),
            plan,
            exitExam: await exitExamState(context, req),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});
