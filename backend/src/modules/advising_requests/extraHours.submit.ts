import type { RequestHandler } from "express";
import ExtraHoursRequest from "./ExtraHoursRequest.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import mongoose from "mongoose";
import { extraHoursContext, ExtraHoursError, quoteExtraHours } from "./extraHours.service.js";
import { bachelorCategory } from "../advising_schedule/bachelorRules.js";
import { PaymentRecord, DeferredCharge } from "../payments/PaymentRecord.js";
import { notifyCoordinators } from "../notifications/notify.js";

export const extraHoursDraftStatus: RequestHandler = async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
            res.status(403).json({
                error: "Only advisors and coordinators can view draft requests",
            });
            return;
        }
        const student = await User.findOne({
            "student.studentId": String(req.params.studentId),
            role: "Advising Student",
        });
        if (!student) {
            res.status(404).json({ error: "Advising student not found" });
            return;
        }
        if (!mongoose.isValidObjectId(String(req.query.termId))) {
            res.status(400).json({ error: "A valid term is required" });
            return;
        }
        const request = await ExtraHoursRequest.findOne({
            student: student._id,
            term: String(req.query.termId),
            status: { $in: ["Pending", "Approved"] },
        }).sort({ createdAt: -1 });
        if (!request) {
            res.json({ request: null });
            return;
        }
        const courses = await Course.find({
            _id: { $in: request.courses.map((line) => line.course) },
        });
        res.json({
            request: {
                id: request._id,
                status: request.status,
                extraHours: request.totalHours,
                totalCost: request.totalCost,
                proposedTotal: request.eligibilityChecks?.totalAfterRequest ?? null,
                settlementStatus: request.settlementStatus ?? null,
                activated: Boolean(request.activatedAt),
                canWithdraw:
                    req.user!.role === "Advisor" &&
                    (String(request.advisor) === String(req.user!._id) ||
                        String(student.student?.assignedAdvisorId) === String(req.user!._id)) &&
                    request.status === "Pending" &&
                    !request.paymentId &&
                    !request.activatedAt &&
                    !request.settlementStatus &&
                    !(await PaymentRecord.exists({ request: request._id })) &&
                    !(await DeferredCharge.exists({ request: request._id })),
                courses: request.courses.map((line) => {
                    const course = courses.find((c) => String(c._id) === String(line.course));
                    return {
                        id: String(line.course),
                        category: course ? bachelorCategory(course) : null,
                        courseCode: course?.courseCode ?? "Unavailable course",
                        courseName: course?.courseName ?? "",
                        creditHours: course?.creditHours ?? null,
                        extraHours: line.hours,
                    };
                }),
            },
        });
    } catch (error) {
        next(error);
    }
};

export const extraHoursOptions: RequestHandler = async (req, res, next) => {
    try {
        if (!req.user || !["Advisor", "Coordinator"].includes(req.user.role))
            throw new ExtraHoursError(403, "Only advisors can request extra hours");
        const context = await extraHoursContext(
            String(req.params.studentId),
            String(req.query.termId),
            String(req.user._id),
        );
        res.json({
            studentId: String(context.student._id),
            selectedHours: context.selectedHours,
            allowance: context.allowance,
            maximum: context.maximum,
            bachelorProject: Boolean(context.draft.bachelorProject),
            graduatingWithinYear: context.graduatingWithinYear,
            courses: context.courses,
        });
    } catch (error) {
        if (error instanceof ExtraHoursError)
            res.status(error.status).json({ error: error.message });
        else next(error);
    }
};

export const submitExtraHours: RequestHandler = async (req, res, next) => {
    try {
        if (!req.user || !["Advisor", "Coordinator"].includes(req.user.role))
            throw new ExtraHoursError(403, "Only advisors can request extra hours");
        const { studentId, termId, courses } = req.body ?? {};
        if (!Array.isArray(courses) || !courses.every((c) => typeof c?.courseId === "string"))
            throw new ExtraHoursError(400, "Select courses for the request");
        const context = await extraHoursContext(
            String(studentId),
            String(termId),
            String(req.user._id),
        );
        const existing = await ExtraHoursRequest.exists({
            student: context.student._id,
            term: context.term._id,
            status: { $in: ["Pending", "Approved"] },
        });
        if (existing)
            throw new ExtraHoursError(409, "An extra-hours request already exists for this term");
        const quote = quoteExtraHours(
            context,
            courses.map((c: { courseId: string }) => c.courseId),
        );
        const request = await ExtraHoursRequest.create({
            student: context.student._id,
            advisor: req.user._id,
            term: context.term._id,
            courses: quote.lines,
            totalHours: quote.totalHours,
            purpose: context.draft.bachelorProject ? "Bachelor Accompanying Courses" : "Standard",
            totalCost: quote.totalCost,
            eligibilityChecks: {
                allowance: context.allowance,
                totalAfterRequest: quote.totalAfterRequest,
                graduatingWithinYear: context.graduatingWithinYear,
                passed: true,
            },
        });
        // Req 120: every Coordinator hears that a request needs a decision.
        await notifyCoordinators({
            type: "REQUEST",
            title: "Extra-hours request",
            body: `${req.user.fullName} requested ${quote.totalHours} extra hours for ${context.student.fullName} (${context.student.student?.studentId ?? "unknown"}). It is waiting for your decision.`,
            link: { kind: "extra-hours-request", id: request._id.toString() },
            event: `extra-hours-request:${request._id.toString()}`,
        });
        res.status(201).json({ request });
    } catch (error) {
        if (error instanceof ExtraHoursError)
            res.status(error.status).json({ error: error.message });
        else next(error);
    }
};
