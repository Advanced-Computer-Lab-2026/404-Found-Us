import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";

export const advisorRouter = Router();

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

        const filter: any = {
            role: "Advising Student",
        };

        // Req 51: Search by student ID, name, or email
        if (search) {
            filter.$or = [
                { "student.studentId": { $regex: search, $options: "i" } },
                { fullName: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
            ];
        }

        // Req 52: Filter by advisor
        if (advisor) {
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


// Req 58: latest submitted scheduling preferences for an advising student
advisorRouter.get(
    "/advising-students/:studentId/preferences",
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