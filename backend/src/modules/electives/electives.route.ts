import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { validate, pathParam } from "../../middleware/validate.js";
import { User } from "../users/User.js";
import { ElectiveSurveyResponse } from "./ElectiveSurveyResponse.js";
import {
    ElectiveError,
    activeQuestions,
    currentWindow,
    findResponse,
    isElectiveStudent,
    presentSurvey,
    requireWindow,
    studentElectives,
    validateAnswers,
    type CurrentWindow,
    type ElectiveView,
} from "./electives.service.js";

export const electiveRouter = Router();

const NOT_ELIGIBLE = "Elective selection is only for students in their 9th or 10th semester.";

/** Req 129-135 are for 9th- and 10th-semester students only. */
function requireElectiveStudent(req: Request, res: Response, next: NextFunction) {
    if (!req.user || !isElectiveStudent(req.user)) {
        res.status(403).json({ error: NOT_ELIGIBLE });
        return;
    }
    next();
}

function presentWindow(current: CurrentWindow | null) {
    return {
        status: current?.status ?? "not_configured",
        termName: current?.term.name ?? null,
        opensAt: current?.window?.opensAt ?? null,
        closesAt: current?.window?.closesAt ?? null,
        electivesRequired: current?.window?.electivesRequired ?? null,
    };
}

function requireOpen(current: CurrentWindow) {
    if (current.status === "upcoming") {
        throw new ElectiveError(409, "Elective selection has not opened yet.");
    }
    if (current.status === "closed") {
        throw new ElectiveError(409, "Elective selection has closed for this term.");
    }
}

/** Errors from the service carry their status; everything else is the error handler's. */
function fail(error: unknown, res: Response, next: NextFunction) {
    if (error instanceof ElectiveError) {
        res.status(error.status).json({ error: error.message });
        return;
    }
    next(error);
}

// Req 129: whether to prompt the student, from their home page.
electiveRouter.get("/window", requireAuth, async (req, res, next) => {
    try {
        const user = req.user!;
        if (!isElectiveStudent(user)) {
            res.json({ eligible: false, ...presentWindow(null), survey: null });
            return;
        }
        const current = await currentWindow();
        const response = current ? await findResponse(user._id, current.term._id) : null;
        res.json({
            eligible: true,
            ...presentWindow(current),
            survey: {
                status: response?.status ?? "not_started",
                submittedAt: response?.submittedAt ?? null,
            },
        });
    } catch (error) {
        next(error);
    }
});

// Req 130-131: the survey with the student's answers so far.
electiveRouter.get("/survey", requireAuth, requireElectiveStudent, async (req, res, next) => {
    try {
        const current = await requireWindow();
        const [questions, response] = await Promise.all([
            activeQuestions(),
            findResponse(req.user!._id, current.term._id),
        ]);
        res.json({
            window: presentWindow(current),
            editable: current.status === "open",
            ...presentSurvey(questions, response),
        });
    } catch (error) {
        fail(error, res, next);
    }
});

const saveSurveySchema = z.object({
    answers: z
        .array(
            z.object({
                questionKey: z.string().min(1),
                values: z.array(z.string().min(1)).max(20),
            }),
        )
        .max(50),
    submit: z.boolean().default(false),
});

// Req 130: save a draft or submit. Req 131: update submitted answers while the window is open.
electiveRouter.put(
    "/survey",
    requireAuth,
    requireElectiveStudent,
    validate({ body: saveSurveySchema }),
    async (req, res, next) => {
        try {
            const current = await requireWindow();
            requireOpen(current);
            const { answers, submit } = req.body as z.infer<typeof saveSurveySchema>;
            const user = req.user!;
            const existing = await findResponse(user._id, current.term._id);
            if (existing?.status === "submitted" && !submit) {
                throw new ElectiveError(
                    409,
                    "Your survey is already submitted. Submit your changes to update it.",
                );
            }
            const questions = await activeQuestions();
            const cleaned = validateAnswers(questions, answers, submit);
            const now = new Date();
            const response = await ElectiveSurveyResponse.findOneAndUpdate(
                { student: user._id, term: current.term._id },
                {
                    $set: {
                        answers: cleaned,
                        status: submit ? "submitted" : "draft",
                        ...(submit ? { submittedAt: now } : {}),
                    },
                    $unset: { skippedAt: "" },
                },
                { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
            );
            res.json({
                window: presentWindow(current),
                editable: true,
                ...presentSurvey(questions, response),
            });
        } catch (error) {
            fail(error, res, next);
        }
    },
);

// Req 129: skip the survey for now; recommendations still use the other two aspects.
electiveRouter.post("/survey/skip", requireAuth, requireElectiveStudent, async (req, res, next) => {
    try {
        const current = await requireWindow();
        requireOpen(current);
        const user = req.user!;
        const existing = await findResponse(user._id, current.term._id);
        if (existing?.status === "submitted") {
            throw new ElectiveError(409, "Your survey is already submitted.");
        }
        await ElectiveSurveyResponse.findOneAndUpdate(
            { student: user._id, term: current.term._id },
            { $set: { status: "skipped", skippedAt: new Date() } },
            { upsert: true, setDefaultsOnInsert: true },
        );
        res.status(204).end();
    } catch (error) {
        fail(error, res, next);
    }
});

// Req 138 (Advisor / Coordinator): an advising student's survey answers and recommendations.
// Req 139: a Coordinator also opens a Normal Student's, as they decide on their choices.
electiveRouter.get(
    "/students/:studentId",
    requireAuth,
    requireRole("Advisor", "Coordinator"),
    async (req, res, next) => {
        try {
            const roles: ("Advising Student" | "Normal Student")[] =
                req.user!.role === "Coordinator"
                    ? ["Advising Student", "Normal Student"]
                    : ["Advising Student"];
            const student = await User.findOne({
                role: { $in: roles },
                "student.studentId": pathParam(req.params, "studentId"),
            });
            if (!student) throw new ElectiveError(404, "Advising student not found");
            if (!isElectiveStudent(student)) throw new ElectiveError(409, NOT_ELIGIBLE);
            const current = await requireWindow();
            const [questions, response, { electives, surveyUsed }] = await Promise.all([
                activeQuestions(),
                findResponse(student._id, current.term._id),
                studentElectives(student, current),
            ]);
            const survey = presentSurvey(questions, response);
            res.json({
                window: presentWindow(current),
                survey: {
                    ...survey,
                    // Staff read the answers in words, not as option values.
                    questions: survey.questions.map((question) => ({
                        ...question,
                        answerLabels: question.answer.map(
                            (value) =>
                                question.options.find((option) => option.value === value)?.label ??
                                value,
                        ),
                    })),
                },
                surveyUsed,
                electives,
            });
        } catch (error) {
            fail(error, res, next);
        }
    },
);

const listQuerySchema = z.object({
    search: z.string().trim().max(100).optional(),
    topic: z.string().trim().max(60).optional(),
    teaching: z.string().trim().max(40).optional(),
    assessment: z.string().trim().max(40).optional(),
    workload: z.string().trim().max(20).optional(),
    recommended: z
        .enum(["true", "false"])
        .optional()
        .transform((value) => value === "true"),
});

/** Req 134: search and filters keep the recommended order. */
function filterElectives(electives: ElectiveView[], query: z.infer<typeof listQuerySchema>) {
    const search = query.search?.toLowerCase();
    return electives.filter(
        (elective) =>
            (!search ||
                elective.courseCode.toLowerCase().includes(search) ||
                elective.courseName.toLowerCase().includes(search)) &&
            (!query.topic || elective.topicAreas.includes(query.topic)) &&
            (!query.teaching || elective.teachingStyle === query.teaching) &&
            (!query.assessment || elective.assessmentStyle === query.assessment) &&
            (!query.workload || elective.workload === query.workload) &&
            (!query.recommended || elective.recommended),
    );
}

// Req 132-134: the eligible electives, ranked, with search and filters.
electiveRouter.get(
    "/",
    requireAuth,
    requireElectiveStudent,
    validate({ query: listQuerySchema }),
    async (req, res, next) => {
        try {
            const current = await requireWindow();
            const { electives, surveyUsed } = await studentElectives(req.user!, current);
            const query = req.query as unknown as z.infer<typeof listQuerySchema>;
            res.json({
                window: presentWindow(current),
                surveyUsed,
                total: electives.length,
                // Every topic on offer, for the topic filter.
                topics: [...new Set(electives.flatMap((elective) => elective.topicAreas))].sort(),
                electives: filterElectives(electives, query),
            });
        } catch (error) {
            fail(error, res, next);
        }
    },
);

// Req 135: one elective in full.
electiveRouter.get("/:courseCode", requireAuth, requireElectiveStudent, async (req, res, next) => {
    try {
        const current = await requireWindow();
        const { electives, surveyUsed } = await studentElectives(req.user!, current);
        const code = pathParam(req.params, "courseCode").trim().toUpperCase();
        const elective = electives.find((entry) => entry.courseCode.toUpperCase() === code);
        if (!elective) {
            throw new ElectiveError(404, "This elective is not one you can take this term.");
        }
        res.json({ window: presentWindow(current), surveyUsed, elective });
    } catch (error) {
        fail(error, res, next);
    }
});
