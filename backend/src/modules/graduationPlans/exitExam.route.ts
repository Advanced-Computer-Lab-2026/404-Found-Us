import { Router, type Response } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { notify, notifyCoordinators, studentLabel } from "../notifications/notify.js";
import { User } from "../users/User.js";
import { ExitExamRequest, EXIT_EXAM_REQUEST_STATUSES } from "./ExitExamRequest.js";
import { GraduationPlan } from "./GraduationPlan.js";
import {
    GRADUATION_PLAN_SEMESTER,
    PlanningRefusal,
    loadPlanningContext,
} from "./graduationPlanData.js";
import {
    courseIdFor,
    evaluateExitExamEligibility,
    latestExitExamRequest,
} from "./exitExam.service.js";

export const exitExamRouter = Router();
const PENDING_REQUEST_TYPE = "Exit Exam";

interface PopulatedUser {
    _id: { toString(): string };
    fullName: string;
    email: string;
    student?: { studentId: string; major: string; currentSemester: number; gpa?: number };
}

interface PopulatedCourse {
    _id: { toString(): string };
    courseCode: string;
    courseName: string;
    creditHours: number;
}

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof PlanningRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

function readNote(value: unknown, minimum: number): string | null {
    if (typeof value !== "string") return null;
    const note = value.trim();
    return note.length >= minimum && note.length <= 2000 ? note : null;
}

function present(request: Awaited<ReturnType<typeof populatedRequest>>) {
    if (!request) return null;
    const student = request.studentId as unknown as PopulatedUser;
    const advisor = request.advisorId as unknown as PopulatedUser;
    const course = request.courseId as unknown as PopulatedCourse;
    const coordinator = request.decidedBy as unknown as PopulatedUser | undefined;
    return {
        id: request._id.toString(),
        status: request.status,
        student: {
            id: student._id.toString(),
            studentId: student.student?.studentId ?? "",
            fullName: student.fullName,
            major: student.student?.major ?? "",
            currentSemester: student.student?.currentSemester ?? null,
            gpa: student.student?.gpa ?? null,
        },
        advisor: {
            id: advisor._id.toString(),
            fullName: advisor.fullName,
            email: advisor.email,
        },
        course: {
            id: course._id.toString(),
            courseCode: request.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        },
        graduationPlanId: request.graduationPlanId.toString(),
        justification: request.justification,
        eligibilityReason: request.eligibilityReason,
        responseNote: request.responseNote ?? null,
        decidedBy: coordinator
            ? {
                  id: coordinator._id.toString(),
                  fullName: coordinator.fullName,
                  email: coordinator.email,
              }
            : null,
        createdAt: request.createdAt,
        decidedAt: request.decidedAt ?? null,
        withdrawnAt: request.withdrawnAt ?? null,
        updatedAt: request.updatedAt,
    };
}

/**
 * Whether a pending request is still needed: the reason it was made was true
 * when it was made, but offerings change. Worked out again from today's data;
 * null when it cannot be (the student moved on, or the request is decided).
 */
async function currentCheck(request: NonNullable<Awaited<ReturnType<typeof populatedRequest>>>) {
    if (request.status !== "pending") return null;
    const student = await User.findById(request.studentId._id).select(
        "student.studentId student.assignedAdvisorId",
    );
    const studentId = student?.student?.studentId;
    const advisorId = student?.student?.assignedAdvisorId;
    if (!studentId || !advisorId) return null;
    try {
        const eligibility = evaluateExitExamEligibility(
            await loadPlanningContext(studentId, advisorId),
        );
        const sameCourse = eligibility.course?.courseCode === request.courseCode;
        return {
            stillNeeded: eligibility.eligible && sameCourse,
            reason: eligibility.reason,
        };
    } catch {
        return null;
    }
}

/** The plan the request belongs to (one per student and advisor), for a link to it. */
async function planOf(request: NonNullable<Awaited<ReturnType<typeof populatedRequest>>>) {
    const plan = await GraduationPlan.findOne({
        studentId: request.studentId._id,
        advisorId: request.advisorId._id,
    }).select("status");
    return plan ? { id: plan._id.toString(), status: plan.status } : null;
}

function populatedRequest(id: mongoose.Types.ObjectId | string) {
    return ExitExamRequest.findById(id)
        .populate(
            "studentId",
            "fullName email student.studentId student.major student.currentSemester student.gpa",
        )
        .populate("advisorId", "fullName email")
        .populate("courseId", "courseCode courseName creditHours")
        .populate("decidedBy", "fullName email");
}

/** Req 108: create a request from server-verified academic data. */
exitExamRouter.post("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Only advisors can request an exit exam." });
            return;
        }
        const justification = readNote(
            (req.body as { justification?: unknown })?.justification,
            10,
        );
        if (!justification) {
            res.status(400).json({ error: "Provide a justification of at least 10 characters." });
            return;
        }

        const context = await loadPlanningContext(String(req.params.studentId), req.user._id);
        const eligibility = evaluateExitExamEligibility(context);
        if (!eligibility.eligible || !eligibility.course) {
            res.status(422).json({ error: eligibility.reason, eligibility });
            return;
        }

        const existingPlan = await GraduationPlan.findOne({
            studentId: context.student._id,
            advisorId: req.user._id,
        });
        if (existingPlan && existingPlan.status !== "draft") {
            res.status(409).json({ error: "Exit exams cannot be requested for a read-only plan." });
            return;
        }

        // Requesting the exception also persists the current, valid planning
        // context as a private draft, so the request always has a real plan.
        const plan = await GraduationPlan.findOneAndUpdate(
            {
                studentId: context.student._id,
                advisorId: req.user._id,
                status: "draft",
            },
            {
                $set: {
                    termKeys: context.input.terms.map((term) => term.key),
                    placements: [{ courseCode: eligibility.course.courseCode, termKey: null }],
                },
            },
            { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
        );

        // Matched on student and advisor, like the approval itself, so a
        // deleted and recreated draft cannot get a second request.
        const existingRequest = await ExitExamRequest.findOne({
            studentId: context.student._id,
            advisorId: req.user._id,
            courseCode: eligibility.course.courseCode,
            status: { $in: ["pending", "approved"] },
        });
        if (existingRequest) {
            res.status(409).json({
                error:
                    existingRequest.status === "pending"
                        ? "An exit-exam request is already pending for this course and plan."
                        : "This course already has an approved exit-exam request.",
            });
            return;
        }

        const courseId = await courseIdFor(eligibility.course.courseCode);
        if (!courseId) {
            res.status(409).json({
                error: "The eligible course no longer exists in the catalogue.",
            });
            return;
        }

        let created;
        try {
            created = await ExitExamRequest.create({
                studentId: context.student._id,
                advisorId: req.user._id,
                courseId,
                courseCode: eligibility.course.courseCode,
                graduationPlanId: plan._id,
                justification,
                eligibilityReason: eligibility.reason,
                status: "pending",
            });
        } catch (error) {
            if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
                res.status(409).json({
                    error: "An exit-exam request is already pending for this course and plan.",
                });
                return;
            }
            throw error;
        }

        await User.updateOne(
            { _id: context.student._id },
            { $addToSet: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );
        // Req 120: every Coordinator hears that an exit-exam request needs a decision.
        await notifyCoordinators({
            type: "REQUEST",
            title: "Exit-exam request",
            body: `${req.user.fullName} requested an exit exam in ${created.courseCode} for ${await studentLabel(created.studentId)}. It is waiting for your decision.`,
            link: { kind: "exit-exam-request", id: created._id.toString() },
            event: `exit-exam-request:${created._id.toString()}`,
        });

        res.status(201).json(present(await populatedRequest(created._id)));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/** Req 108-110: role-scoped request listing. */
exitExamRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        const filter: Record<string, unknown> =
            req.user.role === "Advisor" ? { advisorId: req.user._id } : {};
        const status = req.query.status?.toString().trim();
        if (status) {
            if (
                !EXIT_EXAM_REQUEST_STATUSES.includes(
                    status as (typeof EXIT_EXAM_REQUEST_STATUSES)[number],
                )
            ) {
                res.status(400).json({ error: "Invalid exit-exam request status." });
                return;
            }
            filter.status = status;
        }

        const requests = await ExitExamRequest.find(filter).sort({ createdAt: -1 });
        const items = await Promise.all(
            requests.map(async (item) => present(await populatedRequest(item._id))),
        );
        res.json({ items });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/exit-exam-requests/eligibility
 *
 * Req 108: the Advisor's 8th-semester students and whether each one can get an
 * exit exam now, with the reason when not: it is only for exactly one
 * remaining failed course that cannot be placed in the next Winter, Spring or
 * Summer term, and not while a request is pending or approved.
 */
exitExamRouter.get("/eligibility", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Only advisors can request an exit exam." });
            return;
        }
        const advisorId = req.user._id;
        const students = await User.find({
            role: "Advising Student",
            "student.assignedAdvisorId": advisorId,
            "student.currentSemester": GRADUATION_PLAN_SEMESTER,
        }).sort({ fullName: 1 });

        const items = [];
        for (const student of students) {
            const context = await loadPlanningContext(student.student!.studentId, advisorId);
            const eligibility = evaluateExitExamEligibility(context);
            const latest = await latestExitExamRequest(student._id, advisorId);
            const blocking = latest && (latest.status === "pending" || latest.status === "approved");
            items.push({
                studentId: student.student!.studentId,
                fullName: student.fullName,
                failedCourses: context.input.remaining.length,
                canRequest: eligibility.eligible && !blocking,
                reason: blocking
                    ? latest.status === "pending"
                        ? `A request for ${latest.courseCode} is already awaiting the coordinator.`
                        : `${latest.courseCode} already has an approved exit exam.`
                    : eligibility.reason,
                course: eligibility.course
                    ? {
                          courseCode: eligibility.course.courseCode,
                          courseName: eligibility.course.courseName,
                          creditHours: eligibility.course.creditHours,
                      }
                    : null,
                request: latest
                    ? { id: latest._id.toString(), status: latest.status, courseCode: latest.courseCode }
                    : null,
            });
        }
        res.json({ items });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * GET /api/exit-exam-requests/mine
 *
 * Req 115: an Advising Student sees the status and the Coordinator's response
 * for the exit-exam requests submitted for them, newest first. Only what the
 * requirement lists is returned (the course, the status and the Coordinator's
 * response); the Advisor's justification stays with the Advisor and the
 * Coordinator. Another student's requests are never matched.
 */
exitExamRouter.get("/mine", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can view their exit-exam requests." });
            return;
        }

        const requests = await ExitExamRequest.find({ studentId: req.user._id }).sort({ createdAt: -1 });
        const items = await Promise.all(
            requests.map(async (item) => {
                const full = present(await populatedRequest(item._id))!;
                return {
                    id: full.id,
                    status: full.status,
                    course: full.course,
                    advisor: { fullName: full.advisor.fullName },
                    submittedAt: full.createdAt,
                    response: full.decidedAt
                        ? {
                              note: full.responseNote,
                              coordinatorName: full.decidedBy?.fullName ?? null,
                              decidedAt: full.decidedAt,
                          }
                        : null,
                };
            }),
        );
        res.json({ items });
    } catch (error) {
        next(error);
    }
});

exitExamRouter.get("/:requestId", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.requestId)) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }
        const request = await populatedRequest(String(req.params.requestId));
        if (!request) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }
        if (req.user.role === "Advisor" && !request.advisorId._id.equals(req.user._id)) {
            res.status(403).json({ error: "You can only view your own exit-exam requests." });
            return;
        }
        res.json({
            ...present(request),
            currentCheck: await currentCheck(request),
            plan: await planOf(request),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * The Advisor who made a pending request takes it back, for example when the
 * course can be placed in a term after all. The Coordinator no longer has to
 * decide it, and a new request can be made later.
 */
exitExamRouter.post("/:requestId/withdraw", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Only the advisor who made a request can withdraw it." });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.requestId)) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }
        const updated = await ExitExamRequest.findOneAndUpdate(
            { _id: req.params.requestId, advisorId: req.user._id, status: "pending" },
            { $set: { status: "withdrawn", withdrawnAt: new Date() } },
            { returnDocument: "after" },
        );
        if (!updated) {
            const existing = await ExitExamRequest.findById(req.params.requestId).select("advisorId");
            if (!existing) {
                res.status(404).json({ error: "Exit-exam request not found." });
            } else if (!existing.advisorId.equals(req.user._id)) {
                res.status(403).json({ error: "You can only withdraw your own exit-exam requests." });
            } else {
                res.status(409).json({ error: "Only a request awaiting a decision can be withdrawn." });
            }
            return;
        }

        await User.updateOne(
            { _id: updated.studentId },
            { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );
        await notifyCoordinators({
            type: "REQUEST",
            title: "Exit-exam request withdrawn",
            body: `The exit-exam request in ${updated.courseCode} for ${await studentLabel(updated.studentId)} was withdrawn by its advisor; no decision is needed.`,
            link: { kind: "exit-exam-request", id: updated._id.toString() },
            event: `exit-exam-withdrawn:${updated._id.toString()}`,
        });

        res.json(present(await populatedRequest(updated._id)));
    } catch (error) {
        next(error);
    }
});

/**
 * The requesting Advisor withdraws a pending request, for example after the
 * course became placeable after all. Decided requests stay as they are.
 */
exitExamRouter.delete("/:requestId", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Only advisors can withdraw an exit-exam request." });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.requestId)) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }
        const request = await ExitExamRequest.findById(req.params.requestId);
        if (!request) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }
        if (!request.advisorId.equals(req.user._id)) {
            res.status(403).json({ error: "You can only withdraw your own exit-exam requests." });
            return;
        }
        // Conditional, so a decision made meanwhile is never undone.
        const withdrawn = await ExitExamRequest.findOneAndDelete({
            _id: request._id,
            status: "pending",
        });
        if (!withdrawn) {
            res.status(409).json({ error: "This exit-exam request has already been decided." });
            return;
        }
        await User.updateOne(
            { _id: withdrawn.studentId },
            { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );
        res.status(204).end();
    } catch (error) {
        next(error);
    }
});

/** Req 109: a single, conditional decision prevents races and repeat decisions. */
exitExamRouter.post("/:requestId/decision", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Only coordinators can decide exit-exam requests." });
            return;
        }
        const body = req.body as { decision?: unknown; responseNote?: unknown };
        const decision = body?.decision;
        if (decision !== "approved" && decision !== "rejected") {
            res.status(400).json({ error: "Decision must be approved or rejected." });
            return;
        }
        const responseNote = readNote(body.responseNote, 5);
        if (!responseNote) {
            res.status(400).json({ error: "Provide a response note of at least 5 characters." });
            return;
        }
        if (!mongoose.isValidObjectId(req.params.requestId)) {
            res.status(404).json({ error: "Exit-exam request not found." });
            return;
        }

        const decidedAt = new Date();
        const updated = await ExitExamRequest.findOneAndUpdate(
            { _id: req.params.requestId, status: "pending" },
            {
                $set: {
                    status: decision,
                    responseNote,
                    decidedBy: req.user._id,
                    decidedAt,
                },
            },
            { returnDocument: "after" },
        );
        if (!updated) {
            const exists = await ExitExamRequest.exists({ _id: req.params.requestId });
            res.status(exists ? 409 : 404).json({
                error: exists
                    ? "This exit-exam request has already been decided."
                    : "Exit-exam request not found.",
            });
            return;
        }

        await User.updateOne(
            { _id: updated.studentId },
            { $pull: { "student.workflow.pendingRequestTypes": PENDING_REQUEST_TYPE } },
        );

        // Req 117: the student hears the Coordinator's decision and response.
        await notify(updated.studentId, {
            type: "REQUEST",
            title: `Exit-exam request ${decision}`,
            body: `Your exit-exam request for ${updated.courseCode} was ${decision}. Coordinator's note: ${responseNote}`,
            link: { kind: "exit-exam-request", id: updated._id.toString() },
            event: `exit-exam-decision:${updated._id.toString()}`,
        });

        // The Advisor who asked for it hears too: a rejection means they must
        // place the course in a valid term before submitting the plan (Req 109).
        await notify(updated.advisorId, {
            type: "REQUEST",
            title: decision === "approved" ? "Exit exam approved" : "Exit exam rejected",
            body:
                decision === "approved"
                    ? `The exit exam in ${updated.courseCode} for ${await studentLabel(updated.studentId)} was approved. Note: ${responseNote}`
                    : `The exit exam in ${updated.courseCode} for ${await studentLabel(updated.studentId)} was rejected; place the course in a valid term before submitting. Note: ${responseNote}`,
            link: { kind: "exit-exam-request", id: updated._id.toString() },
            event: `exit-exam-decision-advisor:${updated._id.toString()}`,
        });

        res.json(present(await populatedRequest(updated._id)));
    } catch (error) {
        next(error);
    }
});
