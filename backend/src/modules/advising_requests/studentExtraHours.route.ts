import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { pathParam, validate } from "../../middleware/validate.js";
import ExtraHoursRequest from "./ExtraHoursRequest.js";

// Student-facing reads for Req 88/95. Kept apart from extraHours.route.ts, which is
// Coordinator/Advisor only, and mounted at its own path to avoid clashing with it.
export const studentExtraHoursRouter = Router();

interface PopulatedRequest {
    _id: mongoose.Types.ObjectId;
    status: string;
    courses: {
        course: { _id: mongoose.Types.ObjectId; courseCode: string; courseName: string } | null;
        hours: number;
        isRepeated: boolean;
        pricePerHour: number;
        subtotal: number;
    }[];
    advisor: { fullName: string } | null;
    totalHours: number;
    totalCost: number;
    responseNote?: string | null;
    decidedAt?: Date | null;
    settlementOption?: string | null;
    settlementStatus?: string | null;
    createdAt: Date;
}

// The model has no "awaiting payment choice" status: an approved request with no
// settlement yet is the one the student still has to settle (Req 90).
function displayStatus(request: PopulatedRequest): string {
    if (request.status === "Approved") {
        return request.settlementStatus ? request.settlementStatus : "Awaiting Payment Choice";
    }
    return request.status;
}

function present(request: PopulatedRequest) {
    const status = displayStatus(request);
    return {
        id: request._id,
        status,
        decision: request.status,
        payable: status === "Awaiting Payment Choice",
        advisorName: request.advisor?.fullName ?? null,
        courses: request.courses.map((line) => ({
            courseId: line.course?._id ?? null,
            courseCode: line.course?.courseCode ?? "—",
            courseName: line.course?.courseName ?? "Unknown course",
            hours: line.hours,
            isRepeated: line.isRepeated,
            pricePerHour: line.pricePerHour,
            subtotal: line.subtotal,
        })),
        totalHours: request.totalHours,
        totalCost: request.totalCost,
        currency: "EGP",
        responseNote: request.responseNote ?? null,
        decidedAt: request.decidedAt ?? null,
        settlementOption: request.settlementOption ?? null,
        submittedAt: request.createdAt,
    };
}

function ownRequests(studentId: mongoose.Types.ObjectId) {
    return ExtraHoursRequest.find({ student: studentId })
        .populate("courses.course", "courseCode courseName")
        .populate("advisor", "fullName");
}

studentExtraHoursRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can view their extra-hours requests" });
            return;
        }
        const requests = (await ownRequests(viewer._id).sort({
            createdAt: -1,
            _id: -1,
        })) as unknown as PopulatedRequest[];
        res.json({ requests: requests.map(present) });
    } catch (error) {
        next(error);
    }
});

const idParams = z.object({ id: z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id") });

studentExtraHoursRouter.get("/:id", requireAuth, validate({ params: idParams }), async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (viewer.role !== "Advising Student") {
            res.status(403).json({ error: "Only advising students can view their extra-hours requests" });
            return;
        }
        // Filtering by the viewer's own id means someone else's request looks like a 404.
        const request = (await ownRequests(viewer._id).findOne({
            _id: pathParam(req.params, "id"),
        })) as unknown as PopulatedRequest | null;
        if (!request) {
            res.status(404).json({ error: "Extra-hours request not found" });
            return;
        }
        res.json(present(request));
    } catch (error) {
        next(error);
    }
});
