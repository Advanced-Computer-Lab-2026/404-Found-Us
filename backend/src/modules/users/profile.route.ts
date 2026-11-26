import type { Types } from "mongoose";
import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { isStudentRole, type UserRole, User } from "./User.js";
import { Notification } from "../notifications/Notification.js";
import { refreshedCompletedHours } from "../records/completedHours.js";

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
    inAdvisingSystem?: boolean;
}

/** A small, role-aware snapshot for the profile landing page. */
profileRouter.get("/summary", requireAuth, async (req, res) => {
    const user = req.user!;
    const [unreadNotifications, recentNotifications] = await Promise.all([
        Notification.countDocuments({ userId: user._id, isRead: false }),
        Notification.find({ userId: user._id })
            .sort({ createdAt: -1 })
            .limit(4)
            .select("title body type createdAt isRead"),
    ]);

    const summary: Record<string, unknown> = {
        unreadNotifications,
        recentNotifications: recentNotifications.map((notification) => ({
            id: notification._id,
            title: notification.title,
            body: notification.body,
            type: notification.type,
            createdAt: notification.createdAt,
            isRead: notification.isRead,
        })),
    };

    if (isStudentRole(user.role) && user.student) {
        summary.student = {
            gpa: user.student.gpa,
            completedHours: await refreshedCompletedHours(user._id as Types.ObjectId),
            walletBalance: user.student.walletBalance,
        };
    } else if (user.role === "Advisor") {
        const assignedStudents = await User.countDocuments({
            role: "Advising Student",
            "student.assignedAdvisorId": user._id,
        });
        summary.advisor = {
            assignedStudents,
            inAdvisingSystem: user.advisor?.inAdvisingSystem ?? false,
        };
    } else if (user.role === "Coordinator" || user.role === "Administrator") {
        const [activeAdvisors, advisingStudents, unassignedStudents] = await Promise.all([
            User.countDocuments({ role: "Advisor", "advisor.inAdvisingSystem": true }),
            User.countDocuments({ role: "Advising Student" }),
            User.countDocuments({
                role: "Advising Student",
                "student.assignedAdvisorId": { $exists: false },
            }),
        ]);
        summary.operations = { activeAdvisors, advisingStudents, unassignedStudents };
    }

    res.json(summary);
});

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
            const advisor = await User.findById(user.student.assignedAdvisorId).select(
                "fullName email",
            );
            profile.assignedAdvisor = advisor
                ? {
                      id: advisor._id as Types.ObjectId,
                      fullName: advisor.fullName,
                      email: advisor.email,
                  }
                : null;
        } else if (user.student.studentType === "Advising") {
            profile.assignedAdvisor = null;
        }
    }

    if (user.role === "Advisor" && user.advisor) {
        profile.inAdvisingSystem = user.advisor.inAdvisingSystem;
    }

    res.json(profile);
});
