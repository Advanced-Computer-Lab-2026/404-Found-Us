import type { Types } from "mongoose";
import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { isStudentRole, type IUser, type UserRole } from "../models/User.js";

export const profileRouter = Router();

interface ProfileResponse {
    id: Types.ObjectId;
    fullName: string;
    email: string;
    role: UserRole;
    studentId?: string;
    studentType?: "Normal" | "Advising";
    major?: "CS" | "DMET";
    currentSemester?: number;
    academicStanding?: "Good Academic Standing" | "Probation";
    scheduleStatus?: string;
    assignedAdvisor?: { id: Types.ObjectId; fullName: string; email: string } | null;
}

type PopulatedAdvisor = Pick<IUser, "fullName" | "email"> & { _id: Types.ObjectId };

profileRouter.get("/me", requireAuth, async (req, res) => {
    // requireAuth guarantees req.user is set before this handler runs.
    const user = req.user!;

    const profile: ProfileResponse = {
        id: user._id as Types.ObjectId,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
    };

    if (isStudentRole(user.role)) {
        profile.studentId = user.studentId;
        profile.studentType = user.role === "Advising Student" ? "Advising" : "Normal";
        profile.major = user.major;
        profile.currentSemester = user.currentSemester;
        profile.academicStanding = user.academicStanding;
        profile.scheduleStatus = user.workflowStatus;

        if (user.role === "Advising Student") {
            const populatedUser = await user.populate<{ assignedAdvisor?: PopulatedAdvisor }>(
                "assignedAdvisor",
                "fullName email",
            );
            const advisor = populatedUser.assignedAdvisor;
            profile.assignedAdvisor = advisor
                ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email }
                : null;
        }
    }

    res.json(profile);
});
