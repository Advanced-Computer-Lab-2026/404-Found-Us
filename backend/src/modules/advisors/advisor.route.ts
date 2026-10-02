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

        const filter: any = {
            role: "Advising Student",
        };

        if (search) {
            filter.$or = [
                { "student.studentId": { $regex: search, $options: "i" } },
                { fullName: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
            ];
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