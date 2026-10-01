import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { isStudentRole } from "../models/User.js";

export const profileRouter = Router();

profileRouter.get("/me", requireAuth, async (req, res) => {
    const user = req.user;

    const profile = {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
    };

    if (isStudentRole(user.role)) {
        Object.assign(profile, {
            studentId: user.studentId,
            studentType: user.role === "Advising Student" ? "Advising" : "Normal",
            major: user.major,
            currentSemester: user.currentSemester,
            academicStanding: user.academicStanding,
            scheduleStatus: user.workflowStatus,
        });

        if (user.role === "Advising Student") {
            await user.populate("assignedAdvisor", "fullName email");
            profile.assignedAdvisor = user.assignedAdvisor
                ? {
                      id: user.assignedAdvisor._id,
                      fullName: user.assignedAdvisor.fullName,
                      email: user.assignedAdvisor.email,
                  }
                : null;
        }
    }

    res.json(profile);
});
