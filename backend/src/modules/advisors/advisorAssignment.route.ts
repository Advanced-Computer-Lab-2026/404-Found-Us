import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { notify } from "../notifications/notify.js";
import { User } from "../users/User.js";

export const advisorAssignmentRouter = Router();

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Req 14: advisors who can currently be assigned to students
advisorAssignmentRouter.get("/in-system", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const advisors = await User.find({
            role: "Advisor",
            "advisor.inAdvisingSystem": true,
        }).sort({ fullName: 1 });

        const advisingStudents = await User.find(
            { role: "Advising Student", "student.assignedAdvisorId": { $ne: null } },
            "student.assignedAdvisorId",
        );
        const caseloadByAdvisor = new Map<string, number>();
        for (const student of advisingStudents) {
            const advisorId = student.student?.assignedAdvisorId?.toString();
            if (!advisorId) continue;
            caseloadByAdvisor.set(advisorId, (caseloadByAdvisor.get(advisorId) ?? 0) + 1);
        }

        res.json(
            advisors.map((a) => ({
                id: a._id,
                fullName: a.fullName,
                email: a.email,
                caseload: caseloadByAdvisor.get(a._id.toString()) ?? 0,
            })),
        );
    } catch (error) {
        next(error);
    }
});

// Req 14: advising students with their current advisor
advisorAssignmentRouter.get("/assignments", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const filter: any = { role: "Advising Student" };

        if (search) {
            const pattern = escapeRegex(search);

            filter.$or = [
                { "student.studentId": { $regex: pattern, $options: "i" } },
                { fullName: { $regex: pattern, $options: "i" } },
                { email: { $regex: pattern, $options: "i" } },
            ];
        }

        const students = await User.find(filter).sort({ fullName: 1 });

        const advisorIds = students
            .map((s) => s.student?.assignedAdvisorId)
            .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

        const advisors = await User.find(
            { _id: { $in: advisorIds } },
            "fullName email",
        );
        const advisorById = new Map(
            advisors.map((a) => [a._id.toString(), a] as const),
        );

        res.json(
            students.map((s) => {
                const id = s.student?.assignedAdvisorId;
                const advisor = id ? advisorById.get(id.toString()) : undefined;

                return {
                    studentId: s.student?.studentId,
                    fullName: s.fullName,
                    email: s.email,
                    assignedAdvisor: advisor
                        ? {
                              id: advisor._id,
                              fullName: advisor.fullName,
                              email: advisor.email,
                          }
                        : null,
                };
            }),
        );
    } catch (error) {
        next(error);
    }
});

// Req 14: assign or reassign an advisor to an advising student.
// Only the advisor link changes; the student's schedule, requests and plans
// are untouched, and every assignment is kept in advisorHistory.
advisorAssignmentRouter.post("/assign", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const staffId = req.user._id;
        const { studentId, advisorId } = req.body ?? {};

        if (typeof studentId !== "string" || !studentId.trim()) {
            res.status(400).json({ error: "A student ID is required" });
            return;
        }

        if (typeof advisorId !== "string" || !mongoose.isValidObjectId(advisorId)) {
            res.status(400).json({ error: "A valid advisor is required" });
            return;
        }

        const student = await User.findOne({
            role: "Advising Student",
            "student.studentId": studentId.trim(),
        });

        if (!student || !student.student) {
            res.status(404).json({ error: "Advising student not found" });
            return;
        }

        const advisor = await User.findOne({ _id: advisorId, role: "Advisor" });

        if (!advisor) {
            res.status(404).json({ error: "Advisor not found" });
            return;
        }

        if (!advisor.advisor?.inAdvisingSystem) {
            res.status(400).json({ error: "Advisor is not in the advising system" });
            return;
        }

        const profile = student.student;

        if (profile.assignedAdvisorId?.equals(advisor._id)) {
            res.status(409).json({
                error: "Student is already assigned to this advisor",
            });
            return;
        }

        const now = new Date();
        const reassigned = Boolean(profile.assignedAdvisorId);

        // Close the previous assignment and open the new one
        const history = profile.advisorHistory ?? [];
        const openEntry = history.find((entry) => !entry.unassignedAt);

        if (openEntry) {
            openEntry.unassignedAt = now;
        }

        history.push({
            advisorId: advisor._id,
            assignedBy: staffId,
            assignedAt: now,
        });

        profile.advisorHistory = history;
        profile.assignedAdvisorId = advisor._id;

        student.markModified("student");
        await student.save();

        // Req 119: the Advisor hears about every student assigned to them.
        await notify(advisor._id, {
            type: "SYSTEM",
            title: "New advising student assigned",
            body: `${student.fullName} (${profile.studentId}) was assigned to you as an advising student.`,
            link: { kind: "advising-student", id: profile.studentId },
            event: `advisor-assigned:${student._id.toString()}:${now.getTime()}`,
        });

        res.json({
            studentId: profile.studentId,
            fullName: student.fullName,
            reassigned,
            assignedAdvisor: {
                id: advisor._id,
                fullName: advisor.fullName,
                email: advisor.email,
            },
        });
    } catch (error) {
        next(error);
    }
});