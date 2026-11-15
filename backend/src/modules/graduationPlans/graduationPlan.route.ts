import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import {
    GraduationPlan,
    type GraduationPlanDocument,
    type GraduationPlanStatus,
} from "./GraduationPlan.js";
import {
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
const PENDING_REQUEST_TYPE = "Graduation Plan Approval";

interface PopulatedUser {
    _id: { toString(): string };
    fullName: string;
    email: string;
    student?: {
        studentId: string;
        major: string;
        currentSemester: number;
        gpa?: number;
        academicStanding: string;
    };
}

function rejectUnlessAdvisor(req: Request, res: Response): boolean {
    if (req.user?.role === "Advisor") return false;
    res.status(403).json({ error: "Only advisors can create graduation plans" });
    return true;
}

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

function presentSaved(plan: GraduationPlanDocument | null) {
    if (!plan) return null;
    return {
        id: plan._id.toString(),
        status: plan.status,
        savedAt: plan.updatedAt,
        submittedAt: plan.submittedAt ?? null,
        submissionCount: plan.submissionCount ?? 0,
        lastReview: plan.lastReviewDecision
            ? {
                  decision: plan.lastReviewDecision,
                  responseNote: plan.lastReviewNote ?? "",
                  decidedAt: plan.lastReviewedAt ?? null,
              }
            : null,
    };
}

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof PlanningRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

function findOwnPlan(context: PlanningContext, req: Request) {
    return GraduationPlan.findOne({ studentId: context.student._id, advisorId: req.user!._id });
}

async function exitExamContext(context: PlanningContext, plan: GraduationPlanDocument | null) {
    const eligibility = evaluateExitExamEligibility(context);
    const request = plan ? await latestExitExamRequest(plan._id) : null;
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

function parseDate(value: string | undefined, endOfDay: boolean): Date | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

function escapeRegex(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function listItem(plan: GraduationPlanDocument) {
    const student = plan.studentId as unknown as PopulatedUser;
    const advisor = plan.advisorId as unknown as PopulatedUser;
    const reviewer = plan.lastReviewedBy as unknown as PopulatedUser | undefined;
    return {
        id: plan._id.toString(),
        status: plan.status,
        student: {
            studentId: student.student?.studentId ?? "",
            fullName: student.fullName,
            major: student.student?.major ?? "",
        },
        advisor: {
            id: advisor._id.toString(),
            fullName: advisor.fullName,
            email: advisor.email,
        },
        submittedAt: plan.submittedAt ?? null,
        savedAt: plan.updatedAt,
        submissionCount: plan.submissionCount ?? 0,
        lastReview: plan.lastReviewDecision
            ? {
                  decision: plan.lastReviewDecision,
                  responseNote: plan.lastReviewNote ?? "",
                  decidedAt: plan.lastReviewedAt ?? null,
                  coordinator: reviewer
                      ? { id: reviewer._id.toString(), fullName: reviewer.fullName }
                      : null,
              }
            : null,
    };
}

/** Req 110-112: role-scoped listings, Coordinator filters and relationship search. */
graduationPlanRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        const query: Record<string, unknown> = {};
        if (req.user.role === "Advisor") {
            query.advisorId = req.user._id;
            const scope = req.query.scope?.toString() === "drafts" ? "drafts" : "submitted";
            query.status = scope === "drafts" ? "draft" : { $in: ["submitted", "accepted"] };
        } else {
            const status = req.query.status?.toString().trim();
            if (status && status !== "submitted" && status !== "accepted") {
                res.status(400).json({ error: "Status must be submitted or accepted." });
                return;
            }
            // Private drafts are excluded regardless of all other parameters.
            query.status = status || { $in: ["submitted", "accepted"] };

            const advisor = req.query.advisor?.toString().trim();
            if (advisor) {
                if (!mongoose.isValidObjectId(advisor)) {
                    res.json({ items: [], total: 0, page: 1, pageSize: 20, advisorOptions: [] });
                    return;
                }
                query.advisorId = advisor;
            }
            const submittedFromRaw = req.query.submittedFrom?.toString().trim();
            const submittedToRaw = req.query.submittedTo?.toString().trim();
            const submittedFrom = parseDate(submittedFromRaw, false);
            const submittedTo = parseDate(submittedToRaw, true);
            if ((submittedFromRaw && !submittedFrom) || (submittedToRaw && !submittedTo)) {
                res.status(400).json({ error: "Submission dates must use YYYY-MM-DD." });
                return;
            }
            if (submittedFrom || submittedTo) {
                query.submittedAt = {
                    ...(submittedFrom ? { $gte: submittedFrom } : {}),
                    ...(submittedTo ? { $lte: submittedTo } : {}),
                };
            }

            const search = req.query.search?.toString().trim().slice(0, 100);
            if (search) {
                const pattern = new RegExp(escapeRegex(search), "i");
                const [students, advisors] = await Promise.all([
                    User.find({ role: "Advising Student", "student.studentId": pattern }).select(
                        "_id",
                    ),
                    User.find({
                        role: "Advisor",
                        $or: [{ fullName: pattern }, { email: pattern }],
                    }).select("_id"),
                ]);
                query.$or = [
                    { studentId: { $in: students.map((student) => student._id) } },
                    { advisorId: { $in: advisors.map((item) => item._id) } },
                ];
            }
        }

        const page = Math.max(1, Number.parseInt(req.query.page?.toString() ?? "1", 10) || 1);
        const pageSize = Math.min(
            50,
            Math.max(1, Number.parseInt(req.query.pageSize?.toString() ?? "20", 10) || 20),
        );
        const [plans, total, advisors] = await Promise.all([
            GraduationPlan.find(query)
                .sort({ submittedAt: -1, updatedAt: -1 })
                .skip((page - 1) * pageSize)
                .limit(pageSize)
                .populate("studentId", "fullName email student.studentId student.major")
                .populate("advisorId", "fullName email")
                .populate("lastReviewedBy", "fullName email"),
            GraduationPlan.countDocuments(query),
            req.user.role === "Coordinator"
                ? User.find({ role: "Advisor" }, "fullName email").sort({ fullName: 1 })
                : Promise.resolve([]),
        ]);

        res.json({
            items: plans.map(listItem),
            total,
            page,
            pageSize,
            advisorOptions: advisors.map((advisor) => ({
                id: advisor._id.toString(),
                fullName: advisor.fullName,
                email: advisor.email,
            })),
        });
    } catch (error) {
        next(error);
    }
});

/** Req 110 and 113: full plan detail with backend visibility checks. */
graduationPlanRouter.get("/:planId", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.planId)) {
            res.status(404).json({ error: "Graduation plan not found." });
            return;
        }
        const plan = await GraduationPlan.findById(req.params.planId);
        if (!plan) {
            res.status(404).json({ error: "Graduation plan not found." });
            return;
        }
        if (req.user.role === "Advisor" && !plan.advisorId.equals(req.user._id)) {
            res.status(403).json({ error: "You can only view your own graduation plans." });
            return;
        }
        if (req.user.role === "Coordinator" && plan.status === "draft") {
            res.status(404).json({ error: "Graduation plan not found." });
            return;
        }

        const [student, advisor, reviewers] = await Promise.all([
            User.findById(plan.studentId),
            User.findById(plan.advisorId).select("fullName email"),
            User.find({
                _id: { $in: plan.reviewHistory.map((review) => review.coordinatorId) },
            }).select("fullName email"),
        ]);
        if (!student?.student || !advisor) {
            res.status(409).json({ error: "The plan's student or advisor no longer exists." });
            return;
        }

        let rendered = plan.submittedPlan;
        if (plan.status === "draft") {
            const context = await loadPlanningContext(student.student.studentId, req.user._id);
            rendered = await applyApprovedExitExam(
                evaluatePlan(
                    context.input,
                    withEveryRemainingCourse(context, savedPlacements(plan)),
                    context.notes,
                ),
                plan,
            );
        }
        const reviewerMap = new Map(
            reviewers.map((reviewer) => [reviewer._id.toString(), reviewer]),
        );
        res.json({
            id: plan._id.toString(),
            status: plan.status,
            student: {
                studentId: student.student.studentId,
                fullName: student.fullName,
                major: student.student.major,
                currentSemester: student.student.currentSemester,
                gpa: student.student.gpa ?? null,
                academicStanding: student.student.academicStanding,
            },
            advisor: {
                id: advisor._id.toString(),
                fullName: advisor.fullName,
                email: advisor.email,
            },
            submittedAt: plan.submittedAt ?? null,
            submissionCount: plan.submissionCount ?? 0,
            plan: rendered,
            reviewHistory: plan.reviewHistory.map((review) => {
                const coordinator = reviewerMap.get(review.coordinatorId.toString());
                return {
                    decision: review.decision,
                    responseNote: review.responseNote,
                    decidedAt: review.decidedAt,
                    submissionNumber: review.submissionNumber,
                    coordinator: coordinator
                        ? {
                              id: coordinator._id.toString(),
                              fullName: coordinator.fullName,
                              email: coordinator.email,
                          }
                        : null,
                };
            }),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/** Req 113: atomic decision, append-only history, rejection back to private draft. */
graduationPlanRouter.post("/:planId/decision", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Only coordinators can decide graduation plans." });
            return;
        }
        const body = req.body as { decision?: unknown; responseNote?: unknown };
        if (body?.decision !== "accepted" && body?.decision !== "rejected") {
            res.status(400).json({ error: "Decision must be accepted or rejected." });
            return;
        }
        const responseNote = typeof body.responseNote === "string" ? body.responseNote.trim() : "";
        if (responseNote.length < 5 || responseNote.length > 2000) {
            res.status(400).json({ error: "Provide a response note of at least 5 characters." });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.planId)) {
            res.status(404).json({ error: "Graduation plan not found." });
            return;
        }

        const current = await GraduationPlan.findOne({
            _id: req.params.planId,
            status: "submitted",
        });
        if (!current) {
            const exists = await GraduationPlan.exists({ _id: req.params.planId });
            res.status(exists ? 409 : 404).json({
                error: exists
                    ? "This graduation plan is no longer awaiting a decision."
                    : "Graduation plan not found.",
            });
            return;
        }

        const decidedAt = new Date();
        const nextStatus: GraduationPlanStatus =
            body.decision === "accepted" ? "accepted" : "draft";
        const update: mongoose.UpdateQuery<GraduationPlanDocument> = {
            $set: {
                status: nextStatus,
                lastReviewDecision: body.decision,
                lastReviewNote: responseNote,
                lastReviewedBy: req.user._id,
                lastReviewedAt: decidedAt,
            },
            $push: {
                reviewHistory: {
                    decision: body.decision,
                    responseNote,
                    coordinatorId: req.user._id,
                    decidedAt,
                    submissionNumber: current.submissionCount || 1,
                },
            },
        };
        if (body.decision === "rejected") update.$unset = { submittedPlan: 1 };

        const updated = await GraduationPlan.findOneAndUpdate(
            { _id: current._id, status: "submitted" },
            update,
            { returnDocument: "after" },
        );
        if (!updated) {
            res.status(409).json({ error: "Another coordinator already decided this plan." });
            return;
        }
        await User.updateOne(
            { _id: updated.studentId },
            { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );
        res.json({
            id: updated._id.toString(),
            status: updated.status,
            decision: body.decision,
            responseNote,
            decidedAt,
        });
    } catch (error) {
        next(error);
    }
});

/** The advisor's current plan for one assigned 8th-semester student. */
graduationPlanRouter.get("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);
        const saved = await findOwnPlan(context, req);
        if (saved && saved.status !== "draft" && saved.submittedPlan) {
            res.json({
                student: presentStudent(context),
                saved: presentSaved(saved),
                plan: saved.submittedPlan,
                exitExam: await exitExamContext(context, saved),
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
        const rendered = await applyApprovedExitExam(
            evaluatePlan(context.input, placements, notes),
            saved,
        );
        res.json({
            student: presentStudent(context),
            saved: presentSaved(saved),
            plan: rendered,
            exitExam: await exitExamContext(context, saved),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

graduationPlanRouter.post("/students/:studentId/preview", requireAuth, async (req, res, next) => {
    try {
        if (rejectUnlessAdvisor(req, res)) return;
        const context = await loadPlanningContext(String(req.params.studentId), req.user!._id);
        const saved = await findOwnPlan(context, req);
        if (saved && saved.status !== "draft") {
            res.status(409).json({ error: "A read-only plan cannot be edited." });
            return;
        }

        const hasPlacements =
            (req.body as { placements?: unknown } | null)?.placements !== undefined;
        let placements: Placements;
        if (hasPlacements) {
            const read = readPlacements(req.body);
            if (!read) {
                res.status(400).json({
                    error: "placements must be a list of { courseCode, termKey }",
                });
                return;
            }
            placements = withEveryRemainingCourse(context, read);
        } else {
            placements = proposePlacements(context.input);
        }
        const rendered = await applyApprovedExitExam(
            evaluatePlan(context.input, placements, context.notes),
            saved,
        );
        res.json({
            student: presentStudent(context),
            saved: presentSaved(saved),
            plan: rendered,
            exitExam: await exitExamContext(context, saved),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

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
            res.status(409).json({
                error:
                    existing.status === "submitted"
                        ? "A submitted plan cannot be updated."
                        : "An accepted plan cannot be updated.",
            });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const checked = evaluatePlan(context.input, placements, context.notes);
        if (checked.violations.length > 0) {
            res.status(422).json({
                error: "Fix the highlighted problems before saving.",
                plan: checked,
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
        const rendered = await applyApprovedExitExam(checked, draft);
        res.json({
            student: presentStudent(context),
            saved: presentSaved(draft),
            plan: rendered,
            exitExam: await exitExamContext(context, draft),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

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
            res.status(409).json({
                error:
                    existing.status === "submitted"
                        ? "A submitted plan cannot be deleted."
                        : "An accepted plan cannot be deleted.",
            });
            return;
        }
        if (await latestExitExamRequest(existing._id)) {
            res.status(409).json({
                error: "A draft with exit-exam request history cannot be deleted.",
            });
            return;
        }
        await GraduationPlan.deleteOne({ _id: existing._id, status: "draft" });
        res.json({ deleted: true });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/** Req 107: validates again, recognizes only an approved exception, and freezes the plan. */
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
        if (existing?.status === "accepted") {
            res.status(409).json({ error: "An accepted plan cannot be resubmitted." });
            return;
        }

        const placements = withEveryRemainingCourse(context, read);
        const checked = evaluatePlan(context.input, placements, context.notes);
        const rendered = await applyApprovedExitExam(checked, existing);
        if (!rendered.complete) {
            res.status(422).json({
                error: "Assign every failed course to a valid term before submitting.",
                plan: rendered,
            });
            return;
        }

        const submittedAt = new Date();
        let submitted: GraduationPlanDocument | null;
        if (existing) {
            submitted = await GraduationPlan.findOneAndUpdate(
                { _id: existing._id, status: "draft" },
                {
                    $set: {
                        status: "submitted",
                        submittedAt,
                        submittedPlan: rendered,
                        termKeys: context.input.terms.map((term) => term.key),
                        placements: [...placements].map(([courseCode, termKey]) => ({
                            courseCode,
                            termKey,
                        })),
                    },
                    $inc: { submissionCount: 1 },
                },
                { returnDocument: "after" },
            );
        } else {
            submitted = await GraduationPlan.create({
                studentId: context.student._id,
                advisorId: req.user!._id,
                status: "submitted",
                submittedAt,
                submittedPlan: rendered,
                submissionCount: 1,
                termKeys: context.input.terms.map((term) => term.key),
                placements: [...placements].map(([courseCode, termKey]) => ({
                    courseCode,
                    termKey,
                })),
            });
        }
        if (!submitted) {
            res.status(409).json({
                error: "The plan changed before it could be submitted. Reload and try again.",
            });
            return;
        }
        await User.updateOne(
            { _id: context.student._id },
            { $addToSet: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );
        res.json({
            student: presentStudent(context),
            saved: presentSaved(submitted),
            plan: rendered,
            exitExam: await exitExamContext(context, submitted),
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});
