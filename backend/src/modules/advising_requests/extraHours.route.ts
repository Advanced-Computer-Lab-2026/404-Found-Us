import { extraHoursOptions, submitExtraHours, extraHoursDraftStatus } from "./extraHours.submit.js";
import { extraHoursContext, ExtraHoursError, quoteExtraHours } from "./extraHours.service.js";

import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import ExtraHoursRequest from "./ExtraHoursRequest.js";
import { reverseExtraHours } from "../payments/paymentReversal.js";
import { PaymentRecord, DeferredCharge } from "../payments/PaymentRecord.js";
import { PaymentError } from "../payments/payment.service.js";
import { notify } from "../notifications/notify.js";
import {
    EXTRA_HOURS_EVENTS,
    historyEntry,
    historyFromRequest,
    type ExtraHoursEvent,
} from "./extraHoursHistory.js";
import { validateNormalBachelorRequest } from "../scheduleTemplates/normalBachelor.js";

export const extraHoursRouter = Router();
extraHoursRouter.post("/:id/withdraw", requireAuth, async (req, res, next) => {
    try {
        if (req.user!.role !== "Advisor")
            throw new PaymentError(
                403,
                "Only an advisor can withdraw an extra-hours request",
            );
        const id = String(req.params.id);
        if (!mongoose.isValidObjectId(id)) throw new PaymentError(400, "Invalid request ID");
        await mongoose.connection.transaction(async (session) => {
            const request = await ExtraHoursRequest.findById(id).session(session);
            if (!request) throw new PaymentError(404, "Extra-hours request not found");
            const student = await User.findById(request.student)
                .select("student.assignedAdvisorId")
                .session(session);
            // The advisor who made the request, or the student's assigned advisor.
            const me = String(req.user!._id);
            if (String(request.advisor) !== me && String(student?.student?.assignedAdvisorId) !== me)
                throw new PaymentError(
                    403,
                    "Only the requesting advisor or the student's assigned advisor may withdraw this request",
                );
            if (
                request.status !== "Pending" ||
                request.paymentId ||
                request.activatedAt ||
                request.settlementStatus ||
                (await PaymentRecord.exists({ request: request._id }).session(session)) ||
                (await DeferredCharge.exists({ request: request._id }).session(session))
            )
                throw new PaymentError(
                    409,
                    "Only a pending request with no settlement can be withdrawn. Approved requests use cancellation or refund; rejected requests cannot be withdrawn.",
                );
            const updated = await ExtraHoursRequest.findOneAndUpdate(
                {
                    _id: request._id,
                    status: "Pending",
                    paymentId: null,
                    activatedAt: null,
                    settlementStatus: { $in: [null, ""] },
                },
                {
                    $set: {
                        status: "Withdrawn",
                        withdrawnAt: new Date(),
                        withdrawnBy: req.user!._id,
                    },
                },
                { session, returnDocument: "after" },
            );
            if (!updated)
                throw new PaymentError(
                    409,
                    "The request was decided before withdrawal. Refresh its status.",
                );
        });
        res.json({
            message:
                "Extra-hours request withdrawn. Draft courses and wallet balance are unchanged.",
        });
    } catch (error) {
        next(error);
    }
});
extraHoursRouter.post("/:id/reversal", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators and administrators can reverse charges",
            });
            return;
        }
        const { reason, confirm } = req.body ?? {};
        if (
            confirm !== true ||
            typeof reason !== "string" ||
            !reason.trim() ||
            reason.length > 1000
        ) {
            res.status(400).json({
                error: "Confirm cancellation and provide a reason (maximum 1000 characters)",
            });
            return;
        }
        res.json(
            await reverseExtraHours(String(req.params.id), String(req.user!._id), reason.trim()),
        );
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/extra-hours/history?studentId=&requestId=
 *
 * Req 95: the status and decision history of extra-hours requests.
 * - A student sees their own requests (the query is ignored).
 * - An Advisor sees the requests of their assigned students and the requests
 *   they submitted themselves; `studentId` or `requestId` is required.
 * - A Coordinator sees any student's requests; `studentId` or `requestId` is
 *   required.
 * Each request lists every step with its time, who did it and a note: the
 * Coordinator decision and the settlement states (Awaiting Payment Choice,
 * Paid, Deferred to Next Installment, Failed, Cancelled, Refunded).
 */
/** The history entries Req 95 lists; an older request without any gets them rebuilt. */
function shownHistory(request: {
    history: {
        at: Date;
        event: string;
        note?: string | null;
        byUserId?: { fullName: string; role: string } | null;
    }[];
    status: string;
    decidedAt?: Date | null;
    responseNote?: string | null;
    settlementStatus?: string | null;
    updatedAt?: Date;
}) {
    const recorded = request.history.filter((entry) =>
        (EXTRA_HOURS_EVENTS as readonly string[]).includes(entry.event),
    );
    if (recorded.length > 0) {
        return recorded.map((entry) => ({
            at: entry.at,
            event: entry.event as ExtraHoursEvent,
            note: entry.note ?? null,
            by: entry.byUserId
                ? { fullName: entry.byUserId.fullName, role: entry.byUserId.role }
                : null,
        }));
    }
    return historyFromRequest(request).map((entry) => ({
        at: entry.at,
        event: entry.event,
        note: entry.note ?? null,
        by: null,
    }));
}

extraHoursRouter.get("/history", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        const isStudent = viewer.role === "Advising Student" || viewer.role === "Normal Student";
        const isAdvisor = viewer.role === "Advisor";
        const isCoordinator = viewer.role === "Coordinator" || viewer.role === "Administrator";
        if (!isStudent && !isAdvisor && !isCoordinator) {
            res.status(403).json({ error: "You cannot view extra-hours requests" });
            return;
        }

        const filter: Record<string, unknown> = {};
        if (isStudent) {
            filter.student = viewer._id;
        } else {
            const studentId = String(req.query.studentId ?? "").trim();
            const requestId = String(req.query.requestId ?? "").trim();
            if (!studentId && !requestId) {
                res.status(400).json({ error: "A student ID or request ID is required" });
                return;
            }
            if (requestId) {
                if (!mongoose.isValidObjectId(requestId)) {
                    res.status(400).json({ error: "Invalid request ID" });
                    return;
                }
                filter._id = requestId;
            }
            if (studentId) {
                const student = await User.findOne({
                    "student.studentId": studentId,
                    role: { $in: ["Advising Student", "Normal Student"] },
                }).select("_id");
                if (!student) {
                    res.status(404).json({ error: "Student not found" });
                    return;
                }
                filter.student = student._id;
            }
        }

        const requests = await ExtraHoursRequest.find(filter)
            .populate<{ student: { fullName: string; student?: { studentId?: string } } | null }>(
                "student",
                "fullName student.studentId",
            )
            .populate<{ advisor: { fullName: string } | null }>("advisor", "fullName")
            .populate<{ term: { name: string } | null }>("term", "name")
            .populate<{
                courses: {
                    course: { courseCode: string; courseName: string } | null;
                    hours: number;
                    pricePerHour: number;
                    subtotal: number;
                }[];
            }>("courses.course", "courseCode courseName")
            .populate<{
                history: {
                    at: Date;
                    event: string;
                    note?: string;
                    byUserId?: { fullName: string; role: string } | null;
                }[];
            }>("history.byUserId", "fullName role")
            .sort({ createdAt: -1 });

        res.json({
            requests: requests.map((request) => ({
                id: request._id,
                student: {
                    fullName: request.student?.fullName ?? "Unknown student",
                    studentId: request.student?.student?.studentId ?? null,
                },
                requestedBy: request.advisor?.fullName ?? null,
                term: request.term?.name ?? null,
                purpose: request.purpose,
                totalHours: request.totalHours,
                totalCost: request.totalCost,
                courses: request.courses.map((line) => ({
                    courseCode: line.course?.courseCode ?? "Unavailable course",
                    courseName: line.course?.courseName ?? "",
                    hours: line.hours,
                    // The line's own price, so the student sees hours × price = subtotal.
                    pricePerHour: line.pricePerHour,
                    subtotal: line.subtotal,
                })),
                status: request.status,
                settlementStatus: request.settlementStatus || null,
                responseNote: request.responseNote || null,
                submittedAt: request.createdAt,
                decidedAt: request.decidedAt ?? null,
                history: shownHistory(request),
            })),
        });
    } catch (error) {
        next(error);
    }
});

// Req 84, Req 85, and Req 86:
// Coordinator views, searches, and filters extra-hours requests.
extraHoursRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators can view extra-hours requests",
            });
            return;
        }

        const studentId = String(req.query.studentId ?? "").trim();
        const advisorId = String(req.query.advisorId ?? "").trim();
        const status = String(req.query.status ?? "").trim();
        const settlementOption = String(req.query.settlementOption ?? "").trim();
        const settlementStatus = String(req.query.settlementStatus ?? "").trim();

        const studentFilter: Record<string, unknown> = {
            role: { $in: ["Advising Student", "Normal Student"] },
        };

        // Req 85: search by university student ID, and also by the student's name.
        if (studentId) {
            const pattern = {
                $regex: studentId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
            studentFilter.$or = [{ "student.studentId": pattern }, { fullName: pattern }];
        }

        const students = await User.find(studentFilter).select("_id");
        const studentIds = students.map((student) => student._id);

        // Build the request filters.
        const requestFilter: Record<string, unknown> = {
            student: { $in: studentIds },
        };

        // Req 86: Filter by requesting Advisor.
        if (advisorId) {
            if (!mongoose.isValidObjectId(advisorId)) {
                res.status(400).json({
                    error: "Invalid advisor ID",
                });
                return;
            }

            requestFilter.advisor = advisorId;
        }

        // Req 86: Filter by Coordinator decision.
        if (status) {
            const allowedStatuses = ["Pending", "Approved", "Rejected", "Withdrawn", "Cancelled"];

            if (!allowedStatuses.includes(status)) {
                res.status(400).json({
                    error: "Invalid request status",
                });
                return;
            }

            requestFilter.status = status;
        }

        // Req 86: Filter by settlement option.
        if (settlementOption) {
            requestFilter.settlementOption =
                settlementOption === "__empty__" ? { $in: [null, ""] } : settlementOption;
        }

        // Req 86: Filter by settlement status.
        if (settlementStatus) {
            requestFilter.settlementStatus =
                settlementStatus === "__empty__" ? { $in: [null, ""] } : settlementStatus;
        }

        const requests = await ExtraHoursRequest.find(requestFilter)
            .populate("student", "fullName email student.studentId")
            .populate("advisor", "fullName email")
            .populate("term", "name season academicYear")
            .populate("courses.course", "courseCode courseName creditHours")
            .sort({ createdAt: -1 });

        res.json({ requests });
    } catch (error) {
        next(error);
    }
});

// Req 84:
// Coordinator views the complete details of one extra-hours request.
extraHoursRouter.get("/:id", requireAuth, async (req, res, next) => {
    try {
        if (!["Coordinator", "Administrator"].includes(req.user!.role)) {
            res.status(403).json({
                error: "Only coordinators can view extra-hours requests",
            });
            return;
        }

        const id = String(req.params.id);

        if (!mongoose.isValidObjectId(id)) {
            res.status(400).json({
                error: "Invalid request ID",
            });
            return;
        }

        const request = await ExtraHoursRequest.findById(id)
            .populate(
                "student",
                "fullName email student.studentId student.major student.currentSemester",
            )
            .populate("advisor", "fullName email")
            .populate("term", "name season academicYear")
            .populate("courses.course", "courseCode courseName creditHours");

        if (!request) {
            res.status(404).json({
                error: "Extra-hours request not found",
            });
            return;
        }

        const payment = request.paymentId
            ? await PaymentRecord.findById(request.paymentId).select("reversal")
            : null;
        res.json({ request: { ...request.toObject(), reversal: payment?.reversal } });
    } catch (error) {
        next(error);
    }
});

// Req 87:
// Coordinator approves or rejects an extra-hours request.
extraHoursRouter.patch("/:id/decision", requireAuth, async (req, res, next) => {
    try {
        // Only Coordinators can make decisions.
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({
                error: "Only coordinators can decide on extra-hours requests",
            });
            return;
        }

        const id = String(req.params.id);
        const { decision, responseNote } = req.body ?? {};

        // Validate request ID.
        if (!mongoose.isValidObjectId(id)) {
            res.status(400).json({
                error: "Invalid request ID",
            });
            return;
        }

        // Validate decision.
        if (decision !== "Approved" && decision !== "Rejected") {
            res.status(400).json({
                error: "Decision must be Approved or Rejected",
            });
            return;
        }

        // A response note is required.
        if (typeof responseNote !== "string" || responseNote.trim().length === 0) {
            res.status(400).json({
                error: "A response note is required",
            });
            return;
        }

        // Find the request.
        const existingRequest = await ExtraHoursRequest.findById(id);

        if (!existingRequest) {
            res.status(404).json({
                error: "Extra-hours request not found",
            });
            return;
        }

        // Only Pending requests can be decided.
        if (existingRequest.status !== "Pending") {
            res.status(409).json({
                error: "This request has already been decided or withdrawn",
            });
            return;
        }

        // Before approval, verify eligibility and cost details.
        if (decision === "Approved") {
            try {
                const context = existingRequest.normalScheduleTemplate
                    ? null
                    : await extraHoursContext(
                          String(existingRequest.student),
                          String(existingRequest.term),
                          String(existingRequest.advisor),
                      );
                const quote = existingRequest.normalScheduleTemplate
                    ? (await validateNormalBachelorRequest(existingRequest)).quote
                    : quoteExtraHours(
                          context!,
                          existingRequest.courses.map((c) => String(c.course)),
                      );
                if (
                    quote.totalHours !== existingRequest.totalHours ||
                    quote.totalCost !== existingRequest.totalCost ||
                    quote.totalAfterRequest !== existingRequest.eligibilityChecks?.totalAfterRequest ||
                    quote.lines.length !== existingRequest.courses.length ||
                    quote.lines.some((line, index) => {
                        const saved = existingRequest.courses[index];
                        return (
                            !saved ||
                            String(saved.course) !== String(line.course) ||
                            saved.hours !== line.hours ||
                            saved.isRepeated !== line.isRepeated ||
                            saved.pricePerHour !== line.pricePerHour ||
                            saved.subtotal !== line.subtotal
                        );
                    })
                ) {
                    res.status(409).json({
                        error: "The draft or eligibility has changed. A fresh extra-hours request is required.",
                    });
                    return;
                }
            } catch (error) {
                if (error instanceof ExtraHoursError) {
                    res.status(error.status).json({ error: error.message });
                    return;
                }
                throw error;
            }
            if (existingRequest.eligibilityChecks?.passed !== true) {
                res.status(400).json({
                    error: "This request has not passed the eligibility checks",
                });
                return;
            }

            const courses = existingRequest.courses;

            const calculatedHours = courses.reduce((sum, course) => sum + course.hours, 0);

            const calculatedCost = courses.reduce((sum, course) => sum + course.subtotal, 0);

            const validCostDetails =
                courses.length > 0 &&
                courses.every(
                    (course) =>
                        Number.isFinite(course.hours) &&
                        course.hours > 0 &&
                        Number.isFinite(course.pricePerHour) &&
                        course.pricePerHour >= 0 &&
                        Number.isFinite(course.subtotal) &&
                        course.subtotal >= 0 &&
                        Math.abs(course.subtotal - course.hours * course.pricePerHour) < 0.01,
                ) &&
                calculatedHours === existingRequest.totalHours &&
                Math.abs(calculatedCost - existingRequest.totalCost) < 0.01;

            if (!validCostDetails) {
                res.status(400).json({
                    error: "The request's hours or itemized cost details are invalid",
                });
                return;
            }
        }

        // Update only if the request is still Pending.
        // This prevents two Coordinators from deciding simultaneously.
        const updatedRequest = await ExtraHoursRequest.findOneAndUpdate(
            {
                _id: id,
                status: "Pending",
            },
            {
                $set: {
                    status: decision,
                    ...(decision === "Approved"
                        ? { settlementStatus: "Awaiting Payment Choice" }
                        : {}),
                    responseNote: responseNote.trim(),
                    decidedAt: new Date(),
                },
                // Req 95: the decision, then the settlement state it leads to.
                $push: {
                    history: {
                        $each: [
                            historyEntry(decision, req.user._id, responseNote),
                            ...(decision === "Approved"
                                ? [historyEntry("Awaiting Payment Choice")]
                                : []),
                        ],
                    },
                },
            },
            {
                returnDocument: "after",
                runValidators: true,
            },
        );

        if (!updatedRequest) {
            res.status(409).json({
                error: "This request has already been decided",
            });
            return;
        }

        // Req 117: the student hears the Coordinator's decision.
        await notify(updatedRequest.student, {
            type: "REQUEST",
            title: `Extra-hours request ${decision.toLowerCase()}`,
            body:
                decision === "Approved"
                    ? `Your request for ${updatedRequest.totalHours} extra hours was approved. Choose how to settle it to activate the courses.`
                    : `Your request for ${updatedRequest.totalHours} extra hours was rejected. Coordinator's note: ${updatedRequest.responseNote}`,
            link: { kind: "extra-hours-request", id: updatedRequest._id.toString() },
            event: `extra-hours-decision:${updatedRequest._id.toString()}`,
        });

        res.json({
            message: `Extra-hours request ${decision.toLowerCase()} successfully`,
            request: updatedRequest,
        });
    } catch (error) {
        next(error);
    }
});

extraHoursRouter.get("/options/:studentId", requireAuth, extraHoursOptions);
extraHoursRouter.get("/draft-status/:studentId", requireAuth, extraHoursDraftStatus);
extraHoursRouter.post("/", requireAuth, submitExtraHours);
