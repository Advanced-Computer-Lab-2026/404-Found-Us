import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "./User.js";

export const studentDirectoryRouter = Router();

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

        if (search) {
            const searchRegex = new RegExp(search, "i");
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
                    workflowStatus: s?.workflow?.status,
                    blockingStep: s?.workflow?.blockingStep,
                    lastUpdated: s?.workflow?.updatedAt,
                };
            })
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

        res.json({
            id: user._id,
            studentId: s?.studentId,
            fullName: user.fullName,
            email: user.email,
            studentType: s?.studentType,
            major: s?.major,
            currentSemester: s?.currentSemester,
            academicStanding: s?.academicStanding,
            assignedAdvisor: advisor ? {
                id: advisor._id,
                fullName: advisor.fullName,
                email: advisor.email,
            } : null,
            workflowStatus: s?.workflow?.status,
            blockingStep: s?.workflow?.blockingStep,
            lastUpdated: s?.workflow?.updatedAt,
            advisingReasons: s?.advisingReasons || [],
            isActive: user.isActive,
            pendingRequestTypes: s?.workflow?.pendingRequestTypes ?? [],
            extraHours: extraHoursStatus(
                s?.workflow?.status,
                s?.workflow?.pendingRequestTypes ?? [],
            ),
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
