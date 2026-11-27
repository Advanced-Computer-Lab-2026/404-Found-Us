import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "./User.js";
import { studentOverview } from "../advisors/studentOverview.js";
import { ScheduleSwapRequest } from "../swaps/ScheduleSwapRequest.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isBeforeDeadline } from "../terms/term.utils.js";
import { refreshedCompletedHours } from "../records/completedHours.js";

export const studentDirectoryRouter = Router();

/**
 * The stored workflow status only changes when a swap is created, completed or
 * withdrawn, so a student whose open swap is past its term's swap deadline still
 * has "Swap Request Open". Returns those students' ids, so they are shown as
 * "Swap Expired", as the swap pages compute it.
 */
async function expiredSwapStudentIds(
    users: { _id: unknown; student?: { workflow?: { status?: string } } | null }[],
): Promise<Set<string>> {
    const ids = users
        .filter((user) => user.student?.workflow?.status === "Swap Request Open")
        .map((user) => user._id as mongoose.Types.ObjectId);
    const expired = new Set<string>();
    if (!ids.length) return expired;
    const open = await ScheduleSwapRequest.find({ studentId: { $in: ids }, status: "open" })
        .populate<{ termId: InstanceType<typeof AcademicTerm> | null }>("termId");
    for (const request of open) {
        const deadline = request.termId?.swapDeadline;
        if (deadline && !isBeforeDeadline(deadline)) expired.add(String(request.studentId));
    }
    return expired;
}

// Extra-hours approval and settlement, read from the advising workflow
// until extra-hours requests have their own model.
function extraHoursStatus(
    workflowStatus: string | undefined,
    pendingRequestTypes: string[],
): { approval: string; settlement: string } {
    if (pendingRequestTypes.includes("Extra Hours")) {
        return { approval: "Pending approval", settlement: "Not started" };
    }

    switch (workflowStatus) {
        case "Awaiting Payment Choice":
            return { approval: "Approved", settlement: "Awaiting payment choice" };
        case "Deferred to Next Installment":
            return { approval: "Approved", settlement: "Deferred to next installment" };
        case "Ready to Process":
            return { approval: "Approved", settlement: "Settled" };
        default:
            return { approval: "No request", settlement: "Not applicable" };
    }
}

studentDirectoryRouter.get("/advisor-options", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator" && req.user?.role !== "Administrator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const advisors = await User.find({ role: "Advisor" }).select("fullName email");
        res.json(advisors);
    } catch (error) {
        next(error);
    }
});

studentDirectoryRouter.get("/instructors", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Administrator" && req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const instructors = await User.find({
            role: { $in: ["Instructor", "Advisor"] },
        })
            .select("fullName email role isActive")
            .sort({ fullName: 1 });

        res.json(
            instructors.map((u) => ({
                id: u._id,
                fullName: u.fullName,
                email: u.email,
                role: u.role,
                isActive: u.isActive,
            }))
        );
    } catch (error) {
        next(error);
    }
});

studentDirectoryRouter.get("/",requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Administrator") {
            res.status(403).json({ error: "Forbidden: Administrator role required" });
            return;
        }

        const users = await User.find({ role: { $ne: "Instructor" } })
            .select("fullName email role isActive student.studentId")
            .sort({ role: 1, fullName: 1 });

        res.json(
            users.map((u) => ({
                id: u._id,
                fullName: u.fullName,
                email: u.email,
                role: u.role,
                isActive: u.isActive,
                // Students can be found by their ID too (User management search)
                studentId: u.student?.studentId ?? null,
            }))
        );
    } catch (error) {
        next(error);
    }
});
studentDirectoryRouter.get("/students", requireAuth, async (req, res, next) => {
    try {
        // Only Coordinator or Administrator can view the directory
        if (req.user?.role !== "Coordinator" && req.user?.role !== "Administrator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();

        const filter: any = {
            role: { $in: ["Normal Student", "Advising Student"] },
        };

        // Req 8: Filters
        if (req.query.studentType) {
            filter["student.studentType"] = req.query.studentType;
        }
        if (req.query.assignedAdvisor) {
            // An ID that is not an advisor's matches no one, rather than failing the request.
            if (!mongoose.isValidObjectId(String(req.query.assignedAdvisor))) {
                res.json([]);
                return;
            }
            filter["student.assignedAdvisorId"] = req.query.assignedAdvisor;
        }
        if (req.query.major) {
            filter["student.major"] = req.query.major;
        }
        if (req.query.currentSemester) {
            filter["student.currentSemester"] = Number(req.query.currentSemester);
        }
        if (req.query.academicStanding) {
            filter["student.academicStanding"] = req.query.academicStanding;
        }
        if (req.query.workflowStatus) {
            filter["student.workflow.status"] = req.query.workflowStatus;
        }
        if (req.query.blockingStep) {
            filter["student.workflow.blockingStep"] = req.query.blockingStep;
        }
        if (req.query.accountStatus) {
            filter["isActive"] = req.query.accountStatus === "active";
        }

        // Req 7: what was typed is searched as text, so "(" or "+" cannot break the query.
        if (search) {
            const searchRegex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            filter.$or = [
                { "student.studentId": searchRegex },
                { fullName: searchRegex },
                { email: searchRegex },
            ];
        }

        // Query students (both Normal and Advising)
        // We do NOT filter by isActive here because "all GUC students" are required
        const students = await User.find(filter).populate(
            "student.assignedAdvisorId",
            "fullName email"
        );
        const expiredSwaps = await expiredSwapStudentIds(students);

        res.json(
            students.map((user) => {
                const s = user.student;
                const advisor = s?.assignedAdvisorId as any;
                return {
                    id: user._id,
                    studentId: s?.studentId,
                    fullName: user.fullName,
                    email: user.email,
                    studentType: s?.studentType,
                    major: s?.major,
                    currentSemester: s?.currentSemester,
                    assignedAdvisor: advisor ? {
                        id: advisor._id,
                        fullName: advisor.fullName,
                        email: advisor.email,
                    } : null,
                    // workflowStatus: s?.workflow?.status,
                    workflowStatus: expiredSwaps.has(String(user._id)) ? "Swap Expired" : s?.workflow?.status,
                    blockingStep: s?.workflow?.blockingStep,
                    lastUpdated: s?.workflow?.updatedAt,
                };
            })
        );
    } catch (error) {
        next(error);
    }
});

// Req 8: the blocking steps students actually have, for the directory's filter.
// Declared before "/students/:studentId" so the path is not read as a student ID.
studentDirectoryRouter.get("/students/blocking-steps", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator" && req.user?.role !== "Administrator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        const steps = await User.distinct("student.workflow.blockingStep", {
            role: { $in: ["Normal Student", "Advising Student"] },
        });
        res.json(
            (steps as unknown[])
                .filter((step): step is string => typeof step === "string" && step.trim() !== "")
                .sort((a, b) => a.localeCompare(b)),
        );
    } catch (error) {
        next(error);
    }
});

studentDirectoryRouter.get("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        const role = req.user?.role;
        if (role !== "Coordinator" && role !== "Administrator" && role !== "Advisor") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const { studentId } = req.params;
        // Advisors only see advising students.
        const user = await User.findOne({
            "student.studentId": studentId,
            ...(role === "Advisor" ? { role: "Advising Student" } : {}),
        }).populate(
            "student.assignedAdvisorId",
            "fullName email"
        );

        if (!user) {
            res.status(404).json({ error: "Student not found" });
            return;
        }

        const s = user.student;
        const advisor = s?.assignedAdvisorId as any;
        const history = s?.advisorHistory || [];
        const advisorIds = history.map(h => h.advisorId);

        const [advisors, overview, expiredSwaps, completedHours] = await Promise.all([
            User.find({ _id: { $in: advisorIds } }, "fullName email"),
            user.role === "Advising Student" ? studentOverview(user) : {},
            expiredSwapStudentIds([user]),
            // The same up-to-date count the academic history shows (Req 54)
            refreshedCompletedHours(user._id),
        ]);

        const advisorMap = new Map(
            advisors.map(a => [a._id.toString(), { fullName: a.fullName, email: a.email }])
        );

        const advisorHistory = history.map(entry => {
            const info = advisorMap.get(entry.advisorId.toString());
            return {
                advisorId: entry.advisorId,
                fullName: info?.fullName || "Unknown",
                email: info?.email || "Unknown",
                assignedAt: entry.assignedAt,
                unassignedAt: entry.unassignedAt || null,
            };
        }).sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());

        res.json({
            id: user._id,
            studentId: s?.studentId,
            fullName: user.fullName,
            email: user.email,
            studentType: s?.studentType,
            major: s?.major,
            currentSemester: s?.currentSemester,
            gpa: s?.gpa ?? null,
            completedHours,
            academicStanding: s?.academicStanding,
            assignedAdvisor: advisor ? {
                id: advisor._id,
                fullName: advisor.fullName,
                email: advisor.email,
            } : null,
            // workflowStatus: s?.workflow?.status,
            workflowStatus: expiredSwaps.has(String(user._id)) ? "Swap Expired" : s?.workflow?.status,
            blockingStep: s?.workflow?.blockingStep,
            lastUpdated: s?.workflow?.updatedAt,
            advisingReasons: s?.advisingReasons || [],
            isActive: user.isActive,
            pendingRequestTypes: s?.workflow?.pendingRequestTypes ?? [],
            extraHours: extraHoursStatus(
                s?.workflow?.status,
                s?.workflow?.pendingRequestTypes ?? [],
            ),
            advisorHistory,
            ...overview,
        });
    } catch (error) {
        next(error);
    }
});

studentDirectoryRouter.patch("/:id/status", requireAuth, async (req, res, next) => {
    try {
        // Only Administrator can activate/deactivate accounts
        if (req.user?.role !== "Administrator") {
            res.status(403).json({ error: "Forbidden: Administrator role required" });
            return;
        }

        const { id } = req.params;
        const { isActive } = req.body;

        if (typeof isActive !== "boolean") {
            res.status(400).json({ error: "isActive must be a boolean" });
            return;
        }

        const user = await User.findById(id);
        if (!user) {
            res.status(404).json({ error: "User not found" });
            return;
        }
if (String(user._id) === String((req.user as any)?.id ?? (req.user as any)?._id)) {
    res.status(400).json({ error: "You cannot change your own account status" });
    return;
}
        user.isActive = isActive;
        await user.save();

        res.json({
            message: `User ${isActive ? "activated" : "deactivated"} successfully`,
            isActive: user.isActive,
        });
    } catch (error) {
        next(error);
    }
});
