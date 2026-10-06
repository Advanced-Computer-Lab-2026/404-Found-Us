import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";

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

        const advisor = await User.findOne({ email, role: "Advisor" });

        if (!advisor) {
            res.status(404).json({ error: "No advisor found with this email" });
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

// Req 11: add an advisor to the advising system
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

        const advisor = await User.findOne({ email, role: "Advisor" });

        if (!advisor) {
            res.status(404).json({ error: "No advisor found with this email" });
            return;
        }

        if (advisor.advisor?.inAdvisingSystem) {
            res.status(409).json({
                error: "Advisor is already in the advising system",
            });
            return;
        }

        // Each add creates a new membership entry, so earlier
        // add/remove periods stay in the history.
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