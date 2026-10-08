import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
export const advisorRouter = Router();

// Escape user input before using it inside a $regex
function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Reqs 58 and 61 are available to Advisors and Coordinators;
// every other advisor route is Advisor-only.
function isAdvisorOrCoordinator(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator";
}

advisorRouter.get("/advising-students", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();
        const advisor = req.query.advisor?.toString().trim();
        const major = req.query.major?.toString().trim();
        const advisingReason = req.query.advisingReason?.toString().trim();
        const scheduleStatus = req.query.scheduleStatus?.toString().trim();
        const pendingRequestType = req.query.pendingRequestType?.toString().trim();
        const filter: any = {
            role: "Advising Student",
        };

        // Req 51: Search by student ID, name, or email
        if (search) {
            const pattern = escapeRegex(search);

            filter.$or = [
                { "student.studentId": { $regex: pattern, $options: "i" } },
                { fullName: { $regex: pattern, $options: "i" } },
                { email: { $regex: pattern, $options: "i" } },
            ];
        }

        // Req 52: Filter by advisor
        if (advisor) {
            // An id that cannot match anything returns an empty list
            // instead of a 500 from Mongoose
            if (!mongoose.isValidObjectId(advisor)) {
                res.json([]);
                return;
            }

            filter["student.assignedAdvisorId"] = advisor;
        }

        // Req 52: Filter by major
        if (major) {
            filter["student.major"] = major;
        }

        // Req 52: Filter by advising reason
        if (advisingReason) {
            filter["student.advisingReasons"] = advisingReason;
        }

        // Req 52: Filter by schedule status
        if (scheduleStatus) {
            filter["student.workflow.status"] = scheduleStatus;
        }
                // Req 52: Filter by pending-request type
        if (pendingRequestType) {
            filter["student.workflow.pendingRequestTypes"] = pendingRequestType;
        }
        const students = await User.find(filter).populate(
            "student.assignedAdvisorId",
            "fullName email",
        );

        res.json(
            students.map((student) => ({
                studentId: student.student?.studentId,
                fullName: student.fullName,
                email: student.email,
                assignedAdvisor: student.student?.assignedAdvisorId,
                workflowStatus: student.student?.workflow.status,
                blockingStep: student.student?.workflow.blockingStep,
                lastUpdated: student.student?.workflow.updatedAt,
            })),
        );
    } catch (error) {
        next(error);
    }
});
advisorRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const advisors = await User.find(
            { role: "Advisor" },
            "fullName email",
        );

        res.json(
            advisors.map((advisor) => ({
                id: advisor._id,
                fullName: advisor.fullName,
                email: advisor.email,
            })),
        );
    } catch (error) {
        next(error);
    }
});
// Req 53: Open an advising student's details
advisorRouter.get(
    "/advising-students/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            if (req.user?.role !== "Advisor") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).populate(
                "student.assignedAdvisorId",
                "fullName email",
            );

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            res.json({
                studentId: student.student?.studentId,
                fullName: student.fullName,
                email: student.email,
                major: student.student?.major,
                currentSemester: student.student?.currentSemester,
                academicStanding: student.student?.academicStanding,
                assignedAdvisor: student.student?.assignedAdvisorId,
                advisingReasons: student.student?.advisingReasons,
                workflowStatus: student.student?.workflow.status,
                blockingStep: student.student?.workflow.blockingStep,
                lastUpdated: student.student?.workflow.updatedAt,
            });
        } catch (error) {
            next(error);
        }
    },
    
);


// Req 58 (Advisor or Coordinator): latest submitted scheduling preferences for an advising student
advisorRouter.get(
    "/advising-students/:studentId/preferences",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isAdvisorOrCoordinator(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const preferences = await SchedulingPreference.findOne({
                student: student._id,
            }).sort({ updatedAt: -1 });

            // A student with no preferences is a normal case, not an error
            if (!preferences) {
                res.json(null);
                return;
            }

            res.json({
                preferredDays: preferences.preferredDays,
                avoidedDays: preferences.avoidedDays,
                preferredTimeRanges: preferences.preferredTimeRanges,
                avoidedTimeRanges: preferences.avoidedTimeRanges,
                preferredGroups: preferences.preferredGroups,
                desiredDaysOff: preferences.desiredDaysOff,
                priorityOrder: preferences.priorityOrder,
                notes: preferences.notes,
                updatedAt: preferences.updatedAt,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 61 (Advisor or Coordinator): failed and unattended courses as
// mandatory-course candidates
advisorRouter.get(
    "/advising-students/:studentId/mandatory-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isAdvisorOrCoordinator(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const records = await AcademicRecord.find({
                student: student._id,
            });
            const approvedRemovals = await MandatoryCourseRemovalRequest.find({
            student: student._id,
            status: "Approved",
        }).select("course");

            const removedCourseIds = new Set(
                approvedRemovals.map((request) => request.course.toString())
            );
            // A course the student later passed (or is taking now) is no
            // longer a candidate.
            const resolvedCourseIds = new Set(
                records
                    .filter(
                        (record) =>
                            record.status === "completed" ||
                            record.status === "current",
                    )
                    .map((record) => record.course.toString()),
            );

            const candidates = new Map<string, "failed" | "unattended">();

            for (const record of records) {
                if (
                    record.status !== "failed" &&
                    record.status !== "unattended"
                ) {
                    continue;
                }

                const courseId = record.course.toString();

                if (resolvedCourseIds.has(courseId)||
    removedCourseIds.has(courseId)) {
                    continue;
                }

                // "failed" wins if the course has both kinds of records
                if (record.status === "failed" || !candidates.has(courseId)) {
                    candidates.set(courseId, record.status);
                }
            }

            const courses = await Course.find({
                _id: { $in: [...candidates.keys()] },
            }).sort({ courseCode: 1 });

            // Approved removals (Sprint 2) will be filtered out here later
            res.json(
                courses.map((course) => ({
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                    status: candidates.get(course._id.toString()),
                })),
            );
        } catch (error) {
            next(error);
        }
    },
);