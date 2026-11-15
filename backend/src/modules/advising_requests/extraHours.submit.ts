
import type { RequestHandler } from "express";
import ExtraHoursRequest from "./ExtraHoursRequest.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import mongoose from "mongoose";
import {
    extraHoursContext,
    ExtraHoursError,
    quoteExtraHours,
    type ExtraHoursRequestType,
} from "./extraHours.service.js";

function parseRequestType(value: unknown): ExtraHoursRequestType {
    if (value === undefined || value === null || value === "") {
        return "regular";
    }

    if (
        value === "regular" ||
        value === "bachelor_project_companions"
    ) {
        return value;
    }

    throw new ExtraHoursError(400, "Invalid extra-hours request type");
}

export const extraHoursDraftStatus: RequestHandler = async (req, res, next) => {
    try {
        if (
            req.user?.role !== "Advisor" &&
            req.user?.role !== "Coordinator"
        ) {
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
                requestType: request.requestType,
                extraHours: request.totalHours,
                totalCost: request.totalCost,
                proposedTotal:
                    request.eligibilityChecks?.totalAfterRequest ?? null,
                settlementStatus: request.settlementStatus ?? null,
                activated: Boolean(request.activatedAt),
                courses: request.courses.map((line) => {
                    const course = courses.find(
                        (c) => String(c._id) === String(line.course),
                    );

                    return {
                        id: String(line.course),
                        courseCode:
                            course?.courseCode ?? "Unavailable course",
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
        if (req.user?.role !== "Advisor") {
            throw new ExtraHoursError(
                403,
                "Only advisors can request extra hours",
            );
        }

        const requestType = parseRequestType(req.query.requestType);

        const context = await extraHoursContext(
            String(req.params.studentId),
            String(req.query.termId),
            String(req.user._id),
            requestType,
        );

        res.json({
            studentId: String(context.student._id),
            requestType: context.requestType,
            selectedHours: context.selectedHours,
            allowance: context.allowance,
            maximum: context.maximum,
            graduatingWithinYear: context.graduatingWithinYear,
            courses: context.courses,
        });
    } catch (error) {
        if (error instanceof ExtraHoursError) {
            res.status(error.status).json({ error: error.message });
        } else {
            next(error);
        }
    }
};

export const submitExtraHours: RequestHandler = async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            throw new ExtraHoursError(
                403,
                "Only advisors can request extra hours",
            );
        }

        const { studentId, termId, courses } = req.body ?? {};
        const requestType = parseRequestType(req.body?.requestType);

        if (
            typeof studentId !== "string" ||
            !studentId.trim() ||
            typeof termId !== "string" ||
            !termId.trim()
        ) {
            throw new ExtraHoursError(
                400,
                "A student and academic term are required",
            );
        }

        if (
            !Array.isArray(courses) ||
            !courses.every(
                (c) =>
                    c &&
                    typeof c.courseId === "string" &&
                    mongoose.isValidObjectId(c.courseId),
            )
        ) {
            throw new ExtraHoursError(
                400,
                "Select valid courses for the request",
            );
        }

        const context = await extraHoursContext(
            studentId,
            termId,
            String(req.user._id),
            requestType,
        );

        const existing = await ExtraHoursRequest.exists({
            student: context.student._id,
            term: context.term._id,
            status: { $in: ["Pending", "Approved"] },
        });

        if (existing) {
            throw new ExtraHoursError(
                409,
                "An extra-hours request already exists for this term",
            );
        }

        const quote = quoteExtraHours(
            context,
            courses.map((c: { courseId: string }) => c.courseId),
            requestType,
        );

        const request = await ExtraHoursRequest.create({
            student: context.student._id,
            advisor: req.user._id,
            term: context.term._id,
            requestType,
            courses: quote.lines,
            totalHours: quote.totalHours,
            totalCost: quote.totalCost,
            eligibilityChecks: {
                allowance: context.allowance,
                totalAfterRequest: quote.totalAfterRequest,
                graduatingWithinYear: context.graduatingWithinYear,
                passed: true,
            },
        });

        res.status(201).json({ request });
    } catch (error) {
        if (error instanceof ExtraHoursError) {
            res.status(error.status).json({ error: error.message });
        } else {
            next(error);
        }
    }
};
