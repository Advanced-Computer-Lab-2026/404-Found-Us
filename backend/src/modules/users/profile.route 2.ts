import type { Types } from "mongoose";
import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { isStudentRole, type UserRole, User } from "./User.js";

export const profileRouter = Router();

export interface ProfileResponse {
    id: Types.ObjectId;
    fullName: string;
    email: string;
    role: UserRole;
    isActive: boolean;
    studentId?: string;
    studentType?: "Normal" | "Advising";
    major?: "CS" | "DMET";
    currentSemester?: number;
    academicStanding?: "Good Academic Standing" | "Probation";
    scheduleStatus?: string;
    advisingReasons?: string[];
    assignedAdvisor?: { id: Types.ObjectId; fullName: string; email: string } | null;
}

profileRouter.get("/me", requireAuth, async (req, res) => {
    const user = req.user!;

    const profile: ProfileResponse = {
        id: user._id as Types.ObjectId,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
    };

    if (isStudentRole(user.role) && user.student) {
        profile.studentId = user.student.studentId;
        profile.studentType = user.student.studentType;
        profile.major = user.student.major;
        profile.currentSemester = user.student.currentSemester;
        profile.academicStanding = user.student.academicStanding;
        profile.scheduleStatus = user.student.workflow.status;
        profile.advisingReasons = user.student.advisingReasons;

        if (user.student.studentType === "Advising" && user.student.assignedAdvisorId) {
            const advisor = await User.findById(user.student.assignedAdvisorId).select("fullName email");
            profile.assignedAdvisor = advisor
                ? { id: advisor._id as Types.ObjectId, fullName: advisor.fullName, email: advisor.email }
                : null;
        } else if (user.student.studentType === "Advising") {
            profile.assignedAdvisor = null;
        }
    }

    res.json(profile);
});
