import { Router, type Response } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { ElectiveSelection } from "./ElectiveSelection.js";
import { ElectiveRefusal, loadElectiveContext } from "./electiveEligibility.js";
import { findResponse } from "./electives.service.js";
import {
    MAX_ALTERNATIVES,
    changeElectiveChoices,
    presentSelection,
    readChoiceIds,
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
