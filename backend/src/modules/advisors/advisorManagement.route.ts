
import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { sendAdvisorStatusEmail } from "../../utils/mailer.js";

export const advisorManagementRouter = Router();

// Advisors always have a @guc.edu.eg address (students use @student.guc.edu.eg)
const ADVISOR_EMAIL = /^[^@\s]+@guc\.edu\.eg$/i;

function parseAdvisorEmail(value: unknown): string | null {
    if (typeof value !== "string") {
        return null;
    }

    const email = value.trim().toLowerCase();
    return ADVISOR_EMAIL.test(email) ? email : null;
}

// Req 13: a failed email is logged but never blocks the add or remove
async function notifyAdvisor(
    advisor: { email: string; fullName: string },
    status: "added" | "removed",
): Promise<void> {
    try {
        await sendAdvisorStatusEmail(advisor.email, advisor.fullName, status);
    } catch (error) {
        console.error(`Failed to send advisor ${status} email`, error);
    }
}

// Req 11: show the advisor's full name once a valid email is entered
advisorManagementRouter.get("/lookup", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const email = parseAdvisorEmail(req.query.email);

        if (!email) {
            res.status(400).json({ error: "Enter a valid @guc.edu.eg email" });
            return;
        }

        const advisor = await User.findOne({
            email,
            role: { $in: ["Instructor", "Advisor"] },
        });

        if (!advisor) {
            res.status(404).json({
                error: "No instructor or advisor found with this email",
            });
            return;
        }

        res.json({
            id: advisor._id,
            fullName: advisor.fullName,
            email: advisor.email,
            inAdvisingSystem: advisor.advisor?.inAdvisingSystem ?? false,
        });
    } catch (error) {
        next(error);
    }
});

// Req 11 + 13: add an advisor to the advising system and email them
advisorManagementRouter.post("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const email = parseAdvisorEmail(req.body?.email);

        if (!email) {
            res.status(400).json({ error: "Enter a valid @guc.edu.eg email" });
            return;
        }

        const advisor = await User.findOne({ email });

        if (!advisor) {
            res.status(404).json({ error: "No instructor found with this email" });
            return;
        }

        // Allow existing Advisors and Instructors, but not other roles.
        if (advisor.role !== "Instructor" && advisor.role !== "Advisor") {
            res.status(404).json({ error: "No instructor found with this email" });
            return;
        }

        // Only reject if they are already in the advising system.
        if (advisor.advisor?.inAdvisingSystem) {
            res.status(409).json({
                error: "Advisor is already in the advising system",
            });
            return;
        }

        // Each add creates a new membership entry, so earlier
        // add/remove periods stay in the history.
        advisor.role = "Advisor";

        const profile = advisor.advisor ?? {
            inAdvisingSystem: false,
            membership: [],
        };

        profile.inAdvisingSystem = true;
        profile.membership.push({
            addedAt: new Date(),
            addedBy: req.user._id,
        });

        advisor.advisor = profile;
        await advisor.save();

        await notifyAdvisor(advisor, "added");

        res.status(201).json({
            id: advisor._id,
            fullName: advisor.fullName,
            email: advisor.email,
            inAdvisingSystem: true,
        });
    } catch (error) {
        next(error);
    }
});

// Req 12 + 13: remove an advisor from the advising system (soft removal)
// and email them. The user and all their past actions are kept; only the
// flag changes.
advisorManagementRouter.post("/remove", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const staffId = req.user._id;
        const email = parseAdvisorEmail(req.body?.email);

        if (!email) {
            res.status(400).json({ error: "Enter a valid @guc.edu.eg email" });
            return;
        }

        const advisor = await User.findOne({ email, role: "Advisor" });

        if (!advisor) {
            res.status(404).json({ error: "No advisor found with this email" });
            return;
        }

        const profile = advisor.advisor;

        if (!profile || !profile.inAdvisingSystem) {
            res.status(409).json({
                error: "Advisor is not in the advising system",
            });
            return;
        }

        const now = new Date();

        // Close the current membership period instead of deleting anything.
        profile.inAdvisingSystem = false;
        advisor.role = "Instructor";

        const openEntry = [...profile.membership]
            .reverse()
            .find((entry) => !entry.removedAt);

        if (openEntry) {
            openEntry.removedAt = now;
            openEntry.removedBy = staffId;
        }

        advisor.markModified("advisor");
        await advisor.save();

        // Students of a removed advisor become unassigned so the Coordinator
        // can reassign them. The advisor stays in their history.
        const students = await User.find({
            role: "Advising Student",
            "student.assignedAdvisorId": advisor._id,
        });

        for (const student of students) {
            const openHistory = student.student?.advisorHistory?.find(
                (entry) =>
                    entry.advisorId.equals(advisor._id) && !entry.unassignedAt,
            );

            if (openHistory) {
                openHistory.unassignedAt = now;
            }

            student.set("student.assignedAdvisorId", undefined);
            student.markModified("student");
            await student.save();
        }

        await notifyAdvisor(advisor, "removed");

        res.json({
            id: advisor._id,
            fullName: advisor.fullName,
            email: advisor.email,
            inAdvisingSystem: false,
            unassignedStudents: students.length,
        });
    } catch (error) {
        next(error);
    }
});
