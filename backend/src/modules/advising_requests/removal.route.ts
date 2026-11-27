import { releaseSlot } from "../advising_schedule/advisingSlots.js";
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireCoordinator } from "../../middleware/requireCoordinator.js";
import MandatoryCourseRemovalRequest from "./MandatoryCourseRemoval.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { Course } from "../courses/Course.js";
import { User } from "../users/User.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { makeupRemovalError, restrictedPairRemovalError } from "./removalEligibility.js";

export const removalRouter = Router();
const REMOVAL_BLOCKING_STEP = "Awaiting Removal Decision";
// Req 65-67: list, search, filter
removalRouter.get("/", requireAuth, requireCoordinator, async (req, res, next) => {
    try {
        const { search, status, advisorId, from, to } = req.query as Record<string, string | undefined>;

        const query: any = {};
        if (status) query.status = status;
        if (advisorId) query.advisor = advisorId;
        if (from || to) {
            query.createdAt = {};
            if (from) query.createdAt.$gte = new Date(from);
            if (to) {
                const end = new Date(to);
                end.setUTCHours(23, 59, 59, 999);
                query.createdAt.$lte = end;
            }
        }

        let requests: any[] = await MandatoryCourseRemovalRequest.find(query)
            // The university ID is inside the user's student profile.
            .populate("student", "fullName email student.studentId")
            .populate("course", "courseCode")
            .populate("advisor", "fullName email")
            .sort({ createdAt: -1 });

        const term = search?.trim().toLowerCase();
        if (term) {
            requests = requests.filter((r) =>
                [
                    r.student?.student?.studentId,
                    r.student?.fullName,
                    r.student?.email,
                    r.course?.courseCode,
                    r.advisor?.fullName,
                    r.advisor?.email,
                ].some((v) => typeof v === "string" && v.toLowerCase().includes(term)),
            );
        }

        res.json(
            requests.map((r) => ({
                id: r._id,
                studentId: r.student?.student?.studentId,
                studentName: r.student?.fullName,
                studentEmail: r.student?.email,
                courseCode: r.course?.courseCode,
                advisorId: r.advisor?._id,
                advisor: r.advisor?.fullName,
                advisorEmail: r.advisor?.email,
                status: r.status,
                submissionDate: r.createdAt,
            })),
        );
    } catch (error) {
        next(error);
    }
});

// Req 68: one request's details
removalRouter.get("/:id", requireAuth, requireCoordinator, async (req, res, next) => {
    try {
        const id = String(req.params.id);
        if (!mongoose.isValidObjectId(id)) {
            res.status(404).json({ error: "Removal request not found" });
            return;
        }

        const r: any = await MandatoryCourseRemovalRequest.findById(id)
            .populate("student", "fullName email student.studentId")
            .populate("course")
            .populate("advisor", "fullName email");

        if (!r) {
            res.status(404).json({ error: "Removal request not found" });
            return;
        }

        res.json({
            request: {
                id: r._id,
                status: r.status,
                reason: r.reason,
                explanation: r.explanation ?? null,
                otherReason: r.otherReason ?? null,
                submissionDate: r.createdAt,
                responseNote: r.responseNote ?? null,
                respondedAt: r.respondedAt ?? null,
                student: r.student
                    ? {
                          fullName: r.student.fullName,
                          email: r.student.email,
                          studentId: r.student.student?.studentId ?? null,
                      }
                    : null,
                advisor: r.advisor
                    ? { id: r.advisor._id, fullName: r.advisor.fullName, email: r.advisor.email }
                    : null,
                course: r.course
                    ? {
                          // field names guessed until I see the Course model
                          code: r.course.courseCode ?? r.course.code,
                          name: r.course.courseName ?? r.course.name ?? r.course.title ?? null,
                      }
                    : null,
            },
        });
    } catch (error) {
        next(error);
    }
});

class RemovalRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

// Req 69: approve or reject a Pending request with an optional response note.
removalRouter.patch("/:id/:decision", requireAuth, requireCoordinator, async (req, res, next) => {
    const decision = String(req.params.decision);
    if (decision !== "approve" && decision !== "reject") {
        next();
        return;
    }

    try {
        const id = String(req.params.id);
        if (!mongoose.isValidObjectId(id)) {
            res.status(404).json({ error: "Removal request not found" });
            return;
        }

        const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
        if (message.length > 1000) {
            res.status(400).json({ error: "The response note must be 1000 characters or fewer" });
            return;
        }

        const session = await mongoose.startSession();
        let decided: any = null;
        try {
            await session.withTransaction(async () => {
                // Only a Pending request can be decided; this blocks double decisions.
                const updated: any = await MandatoryCourseRemovalRequest.findOneAndUpdate(
                    { _id: id, status: "Pending" },
                    {
                        $set: {
                            status: decision === "approve" ? "Approved" : "Rejected",
                            respondedBy: req.user!._id,
                            respondedAt: new Date(),
                            ...(message ? { responseNote: message } : {}),
                        },
                    },
                    { returnDocument: "after", session },
                );

                if (!updated) {
                    const existing: any = await MandatoryCourseRemovalRequest.findById(id)
                        .select("status")
                        .session(session);
                    if (!existing) throw new RemovalRefusal(404, "Removal request not found");
                    throw new RemovalRefusal(
                        409,
                        `This request is already ${String(existing.status).toLowerCase()}`,
                    );
                }
                if (decision === "approve") {
                    const records = await AcademicRecord.find({ student: updated.student })
                        .select("course status")
                        .session(session);
                    const makeupError = makeupRemovalError(updated.reason, String(updated.course), records);
                    if (makeupError) throw new RemovalRefusal(409, makeupError);
                    if (updated.reason === "RESTRICTED_COURSE_PAIR") {
                        const pairError = await restrictedPairRemovalError(updated.student, updated.course, session);
                        if (pairError) throw new RemovalRefusal(409, pairError);
                    }
                }
                const stillPending = await MandatoryCourseRemovalRequest.exists({
    student: updated.student,
    status: "Pending",
}).session(session);

if (!stillPending) {
    await User.updateOne(
        { _id: updated.student },
        {
            $pull: { "student.workflow.pendingRequestTypes": "Mandatory Course Removal" },
            $set: { "student.workflow.updatedAt": new Date() },
        },
        { session },
    );

    // Only clear the blocking step if it is the removal one.
    await User.updateOne(
        { _id: updated.student, "student.workflow.blockingStep": REMOVAL_BLOCKING_STEP },
        { $unset: { "student.workflow.blockingStep": 1 } },
        { session },
    );
}
                // Approval also removes the course from unprocessed draft schedules.
                if (decision === "approve") {
                    const affectedDrafts = await AdvisingSchedule.find({
                        studentId:updated.student,status:{$in:["draft","ready_for_review"]},
                        "mandatoryCourses.course":updated.course,
                    }).session(session);
                    for(const draft of affectedDrafts) {
                        for(const slot of draft.selectedSlots.filter(slot=>String(slot.course)===String(updated.course)))
                            await releaseSlot(slot.offering,slot.slotId,session);
                    }
                    await AdvisingSchedule.updateMany(
                        {
                            studentId: updated.student,
                            status: { $in: ["draft", "ready_for_review"] },
                            "mandatoryCourses.course": updated.course,
                        },
                        {
                            $pull: {
                                mandatoryCourses: { course: updated.course },
                                selectedSlots: { course: updated.course },
                            },
                            // Query updates skip the model's pre-validate hook, so do it here.
                            $unset: { mandatoryConfirmedAt: 1 },
                            $set: { status: "draft" },
                            $inc: { __v: 1 },
                        },
                        { session },
                    );
                    const course = await Course.findById(updated.course)
                        .select("courseCode").session(session);
                    if (course) {
                        await StudentSchedule.updateMany(
                            {
                                studentId: updated.student,
                                kind: "advising",
                                status: { $in: ["draft", "ready_for_review"] },
                                $or: [
                                    { "registeredCourses.courseCode": course.courseCode },
                                    { "requiredSessions.courseCode": course.courseCode },
                                    { "meetings.courseCode": course.courseCode },
                                ],
                            },
                            {
                                $pull: {
                                    registeredCourses: { courseCode: course.courseCode },
                                    requiredSessions: { courseCode: course.courseCode },
                                    meetings: { courseCode: course.courseCode },
                                },
                                $set: { status: "draft" },
                                $inc: { __v: 1 },
                            },
                            { session },
                        );
                    }
                }

                decided = updated;
            });
        } finally {
            await session.endSession();
        }

        res.json({
            request: {
                id: decided._id,
                status: decided.status,
                responseNote: decided.responseNote ?? null,
                respondedAt: decided.respondedAt,
            },
        });
    } catch (error) {
        if (error instanceof RemovalRefusal) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        next(error);
    }
});
