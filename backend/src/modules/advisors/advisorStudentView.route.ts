import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";

export const advisorStudentViewRouter = Router();

// Req 15: an advising student views the name and GUC email of their advisor
advisorStudentViewRouter.get("/my-advisor", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advising Student") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const advisorId = req.user.student?.assignedAdvisorId;

        // A student without an advisor is a normal case, not an error
        if (!advisorId) {
            res.json({ assignedAdvisor: null });
            return;
        }

        const advisor = await User.findById(advisorId, "fullName email");

        res.json({
            assignedAdvisor: advisor
                ? {
                      id: advisor._id,
                      fullName: advisor.fullName,
                      email: advisor.email,
                  }
                : null,
        });
    } catch (error) {
        next(error);
    }
});