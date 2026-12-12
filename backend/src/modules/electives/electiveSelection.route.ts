import { Router, type Response } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam } from "../../middleware/validate.js";
import { User, type UserDocument } from "../users/User.js";
import { ElectiveSelection } from "./ElectiveSelection.js";
import { ElectiveRefusal, loadElectiveContext } from "./electiveEligibility.js";
import { findResponse } from "./electives.service.js";
import { listElectiveStudents } from "./electiveStudents.js";
import { autoAssignElectives } from "./electiveAutoAssign.js";
import { electiveDashboard } from "./electiveDashboard.js";
import {
    MAX_ALTERNATIVES,
    assertMayReview,
    changeElectiveChoices,
    presentSelection,
    readChoiceIds,
    readDecisions,
    reviewElectiveChoices,
    submitElectiveChoices,
    withdrawElectiveChoices,
} from "./electiveSelection.service.js";

/**
 * Req 136-137: ranking, submitting, changing and withdrawing elective choices.
 * Mounted at /api/electives/selection, before the elective router, whose
 * GET /:courseCode would otherwise answer GET /selection.
 */
export const electiveSelectionRouter = Router();

function respondRefusal(error: unknown, res: Response): boolean {
    if (!(error instanceof ElectiveRefusal)) return false;
    res.status(error.status).json({ error: error.message });
    return true;
}

/**
 * GET /api/electives/selection
 *
 * The signed-in student's elective selection for the active term: the window,
 * how many electives to choose, the electives they may take (Req 132), and
 * their submitted choices if any (Req 136-137).
 */
electiveSelectionRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        const user = req.user!;
        const context = await loadElectiveContext(user);
        const [selection, survey] = await Promise.all([
            ElectiveSelection.findOne({ student: user._id, term: context.term._id }),
            findResponse(user._id, context.term._id),
        ]);
        res.json({
            term: {
                id: context.term._id.toString(),
                name: context.term.name,
                season: context.term.season,
            },
            window: {
                state: context.windowState,
                opensAt: context.opensAt,
                closesAt: context.closesAt,
            },
            electiveCount: context.electiveCount,
            maxAlternatives: MAX_ALTERNATIVES,
            seasonMatches: context.seasonMatches,
            studentType: user.role === "Advising Student" ? "Advising" : "Normal",
            electives: context.electives,
            // Req 137: the furthest step the student has reached.
            status:
                selection?.status ??
                (survey?.status === "submitted" ? "Survey Completed" : "Not Started"),
            selection: selection ? presentSelection(selection) : null,
        });
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * POST /api/electives/selection  { choices: [offeringId, ...] }
 *
 * Req 136: submits the ranked choices, the required electives first and then
 * up to three alternatives. Everything is checked again before it is saved.
 */
electiveSelectionRouter.post("/", requireAuth, async (req, res, next) => {
    try {
        const choiceIds = readChoiceIds(req.body);
        const selection = await submitElectiveChoices(req.user!, choiceIds);
        res.status(201).json(presentSelection(selection));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * PUT /api/electives/selection  { choices: [offeringId, ...] }
 *
 * Req 137: changes the ranked choices while the window is open. Seats the
 * student keeps are kept, seats they no longer need are given back.
 */
electiveSelectionRouter.put("/", requireAuth, async (req, res, next) => {
    try {
        const choiceIds = readChoiceIds(req.body);
        const selection = await changeElectiveChoices(req.user!, choiceIds);
        res.json(presentSelection(selection));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * GET /api/electives/selection/students?search=&studentType=&major=&semester=&advisor=&survey=&status=&elective=
 *
 * Req 140-141 (Coordinator): every 9th- and 10th-semester student and where
 * they are in elective selection, searched and filtered.
 */
electiveSelectionRouter.get("/students", requireAuth, requireRole("Coordinator"), async (req, res, next) => {
    try {
        const text = (key: string) => (typeof req.query[key] === "string" ? (req.query[key] as string).slice(0, 100) : undefined);
        res.json(
            await listElectiveStudents({
                search: text("search"),
                studentType: text("studentType"),
                major: text("major"),
                semester: text("semester"),
                advisor: text("advisor"),
                survey: text("survey"),
                status: text("status"),
                elective: text("elective"),
            }),
        );
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * GET /api/electives/selection/dashboard?major=&priority=
 *
 * Req 142 (Coordinator): enrollment per elective offering this term.
 */
electiveSelectionRouter.get("/dashboard", requireAuth, requireRole("Coordinator"), async (req, res, next) => {
    try {
        const text = (key: string) => (typeof req.query[key] === "string" ? (req.query[key] as string).slice(0, 50) : undefined);
        res.json(await electiveDashboard({ major: text("major"), priority: text("priority") }));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * POST /api/electives/selection/auto-assign
 *
 * Req 143 (Coordinator): after the window closes, assigns electives to Normal
 * Students who did not submit, and lists who needs manual handling.
 */
electiveSelectionRouter.post("/auto-assign", requireAuth, requireRole("Coordinator"), async (req, res, next) => {
    try {
        res.json(await autoAssignElectives(req.user!));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});

/**
 * The student whose electives this reviewer may open, by GUC student id, or a
 * 404: an Advisor opens Advising Students; a Coordinator also Normal Students,
 * whose choices only a Coordinator decides on (Req 139).
 */
async function findReviewedStudent(studentId: string, reviewer: UserDocument) {
    const roles: ("Advising Student" | "Normal Student")[] = reviewer.role === "Coordinator" ? ["Advising Student", "Normal Student"] : ["Advising Student"];
    const student = await User.findOne({ role: { $in: roles }, "student.studentId": studentId });
    if (!student) throw new ElectiveRefusal(404, "Student not found.");
    return student;
}

/**
 * GET /api/electives/selection/students/:studentId
 *
 * Req 138-139 (Advisor / Coordinator): a student's ranked choices (an Advising
 * Student's, or for a Coordinator also a Normal Student's), each with the seats
 * left and whether the student may still take it, the credit-hour check, the
 * history and whether this reviewer may decide.
 */
electiveSelectionRouter.get(
    "/students/:studentId",
    requireAuth,
    requireRole("Advisor", "Coordinator"),
    async (req, res, next) => {
        try {
            const student = await findReviewedStudent(pathParam(req.params, "studentId"), req.user!);
            const context = await loadElectiveContext(student);
            const selection = await ElectiveSelection.findOne({ student: student._id, term: context.term._id });
            // Who did each step, by name.
            const names = new Map(
                (await User.find({ _id: { $in: selection?.history.map((entry) => entry.by) ?? [] } }).select("fullName")).map(
                    (user) => [user._id.toString(), user.fullName],
                ),
            );
            const eligible = new Map(context.electives.map((e) => [e.offeringId, e]));
            let mayReview = true;
            try {
                assertMayReview(req.user!, student);
            } catch {
                mayReview = false;
            }
            res.json({
                studentType: student.role === "Advising Student" ? "Advising" : "Normal",
                window: { state: context.windowState, closesAt: context.closesAt },
                electiveCount: context.electiveCount,
                mayReview,
                selection: selection
                    ? {
                          ...presentSelection(selection),
                          choices: presentSelection(selection).choices.map((choice) => ({
                              ...choice,
                              eligible: eligible.has(choice.offeringId),
                              seatsLeft: eligible.get(choice.offeringId)?.seatsLeft ?? null,
                          })),
                          history: selection.history.map((entry) => ({
                              status: entry.status,
                              at: entry.at,
                              note: entry.note ?? null,
                              by: names.get(entry.by.toString()) ?? null,
                          })),
                      }
                    : null,
            });
        } catch (error) {
            if (respondRefusal(error, res)) return;
            next(error);
        }
    },
);

/**
 * POST /api/electives/selection/students/:studentId/review
 *   { decisions: [{ offeringId, decision: "approve" | "reject" }], note? }
 *
 * Req 139: the student's Advisor or a Coordinator approves or rejects an
 * Advising Student's choices; a Coordinator a Normal Student's.
 */
electiveSelectionRouter.post(
    "/students/:studentId/review",
    requireAuth,
    requireRole("Advisor", "Coordinator"),
    async (req, res, next) => {
        try {
            const { decisions, note } = readDecisions(req.body);
            const student = await findReviewedStudent(pathParam(req.params, "studentId"), req.user!);
            const selection = await reviewElectiveChoices(req.user!, student, decisions, note);
            res.json(presentSelection(selection));
        } catch (error) {
            if (respondRefusal(error, res)) return;
            next(error);
        }
    },
);

/**
 * POST /api/electives/selection/withdraw
 *
 * Req 137: withdraws all the choices while the window is open, giving back
 * every seat held. The student may submit again afterwards.
 */
electiveSelectionRouter.post("/withdraw", requireAuth, async (req, res, next) => {
    try {
        const selection = await withdrawElectiveChoices(req.user!);
        res.json(presentSelection(selection));
    } catch (error) {
        if (respondRefusal(error, res)) return;
        next(error);
    }
});
