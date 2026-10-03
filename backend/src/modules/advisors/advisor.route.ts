import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";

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