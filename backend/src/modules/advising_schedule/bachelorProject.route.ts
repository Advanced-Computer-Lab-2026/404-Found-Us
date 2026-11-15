
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { calculate } from "../advisors/Calculations.js";
import { hasUnsettledApproval } from "../payments/settledAllowance.js";
import {
    AdvisingSchedule,
    BACHELOR_PROJECT_SEASONS,
    type BachelorProjectSeason,
} from "./AdvisingSchedule.js";
import { checkBachelorCompanions } from "./bachelorProject.rules.js";

export const bachelorProjectRouter = Router();

class BachelorProjectError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

function isStaff(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator";
}

// Loads the student, the active term and the editable draft.
async function loadDraftContext(studentNumber: string, termKey: unknown) {
    if (
        typeof termKey !== "string" ||
        !mongoose.isObjectIdOrHexString(termKey)
    ) {
        throw new BachelorProjectError(400, "A valid termId is required");
    }

    const student = await User.findOne({
        role: "Advising Student",
        "student.studentId": studentNumber.trim(),
    });

    if (!student?.student) {
        throw new BachelorProjectError(404, "Advising student not found");
    }

    const term = await AcademicTerm.findById(termKey);

    if (!term) {
        throw new BachelorProjectError(404, "Academic term not found");
    }

    if (!term.isActive) {
        throw new BachelorProjectError(
            409,
            "Only schedules for the active term can be edited",
        );
    }

    const draft = await AdvisingSchedule.findOne({
        studentId: student._id,
        termId: term._id,
    });

    if (!draft) {
        throw new BachelorProjectError(404, "Create a draft schedule first");
    }

    if (draft.status !== "draft") {
        throw new BachelorProjectError(
            409,
            "Only draft schedules can be edited",
        );
    }

    if (await hasUnsettledApproval(student._id, term._id)) {
        throw new BachelorProjectError(
            409,
            "An approved request is awaiting settlement. Course selection is locked until settlement completes.",
        );
    }

    return { student, term, draft };
}

async function eligibilityOf(
    student: NonNullable<
        Awaited<ReturnType<typeof loadDraftContext>>["student"]
    >,
) {
    const profile = student.student!;

    const result = await calculate(student._id, {
        major: profile.major,
        majorDeclared: profile.majorDeclared,
        isTransferStudent: profile.isTransferStudent,
        currentSemester: profile.currentSemester,
        gpa: profile.gpa,
    });

    return result.bachelorProjectEligibility;
}

function sendError(
    error: unknown,
    res: import("express").Response,
    next: import("express").NextFunction,
) {
    if (error instanceof BachelorProjectError) {
        res.status(error.status).json({ error: error.message });
        return;
    }

    next(error);
}

// Req 60: options needed by an Advisor or Coordinator.
bachelorProjectRouter.get(
    "/:studentId/options",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isStaff(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { student, draft } = await loadDraftContext(
                String(req.params.studentId),
                req.query.termId,
            );

            const eligibility = await eligibilityOf(student);

            const projectCourses = await Course.find({
                courseType: "project",
            }).sort({
                courseCode: 1,
            });

            res.json({
                eligibility,
                seasons: [...BACHELOR_PROJECT_SEASONS],
                current: draft.bachelorProject ?? null,
                projectCourses: projectCourses.map((course) => ({
                    _id: course._id,
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                })),
            });
        } catch (error) {
            sendError(error, res, next);
        }
    },
);

// Req 60: add the Bachelor Project and choose Winter or Spring.
bachelorProjectRouter.post(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff || !isStaff(staff.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { termId, courseId, season } = req.body ?? {};

            if (
                typeof season !== "string" ||
                !(BACHELOR_PROJECT_SEASONS as readonly string[]).includes(
                    season,
                )
            ) {
                res.status(400).json({
                    error: "season must be Winter or Spring",
                });
                return;
            }

            if (
                typeof courseId !== "string" ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "A valid courseId is required",
                });
                return;
            }

            const { student, draft } = await loadDraftContext(
                String(req.params.studentId),
                termId,
            );

            // Only an eligible student may take the Bachelor Project.
            const eligibility = await eligibilityOf(student);

            if (!eligibility.eligible) {
                res.status(409).json({
                    error: `The student is not eligible for the Bachelor Project: ${eligibility.reason}`,
                });
                return;
            }

            const course = await Course.findById(courseId);

            if (!course) {
                res.status(404).json({ error: "Course not found" });
                return;
            }

            if (course.courseType !== "project") {
                res.status(400).json({
                    error: "That course is not a bachelor project",
                });
                return;
            }

            if (draft.bachelorProject) {
                res.status(409).json({
                    error: "This draft already has a Bachelor Project. Remove it first.",
                });
                return;
            }

            const alreadySelected = [
                ...draft.mandatoryCourses,
                ...draft.additionalCourses,
            ].some((entry) => entry.course.equals(course._id));

            if (alreadySelected) {
                res.status(409).json({
                    error: "The Bachelor Project cannot also be selected as a regular course",
                });
                return;
            }

            if (
                !Number.isFinite(course.creditHours) ||
                course.creditHours < 0
            ) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            // IMPORTANT:
            // Only explicitly selected Bachelor Project companions count here.
            // Mandatory and additional regular courses are NOT companions.
            const companionIds = (
                draft.bachelorProjectCompanions ?? []
            ).map((entry) => entry.course);

            const companions = await Course.find({
                _id: { $in: companionIds },
            });

            const problem = checkBachelorCompanions(companions);

            if (problem) {
                res.status(409).json({
                    error: `${problem}. Adjust the Bachelor Project companions first.`,
                });
                return;
            }

            // Match the version we checked to prevent concurrent edits
            // from bypassing the validation.
            const updated = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: draft._id,
                    status: "draft",
                    __v: draft.__v,
                    bachelorProject: null,
                },
                {
                    $set: {
                        bachelorProject: {
                            course: course._id,
                            courseCode: course.courseCode,
                            courseName: course.courseName,
                            creditHours: course.creditHours,
                            season: season as BachelorProjectSeason,
                            addedBy: staff._id,
                            addedAt: new Date(),
                        },
                        lastEditedBy: staff._id,
                    },
                    $inc: { __v: 1 },
                },
                {
                    new: true,
                    runValidators: true,
                },
            );

            if (!updated) {
                res.status(409).json({
                    error: "The schedule changed while adding the project. Refresh and try again.",
                });
                return;
            }

            res.json({
                message: "Bachelor Project added to draft",
                schedule: updated,
            });
        } catch (error) {
            sendError(error, res, next);
        }
    },
);

// Req 60: remove the Bachelor Project and its associated companions.
bachelorProjectRouter.delete(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff || !isStaff(staff.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { draft } = await loadDraftContext(
                String(req.params.studentId),
                req.query.termId,
            );

            if (!draft.bachelorProject) {
                res.status(404).json({
                    error: "This draft has no Bachelor Project",
                });
                return;
            }

            const projectId = draft.bachelorProject.course;

            // Companion courses belong to the Bachelor Project.
            // Remove their selected slots too, if they have any.
            const companionIds = (
                draft.bachelorProjectCompanions ?? []
            ).map((entry) => entry.course);

            const idsToRemove = [projectId, ...companionIds];

            const updated = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: draft._id,
                    status: "draft",
                    __v: draft.__v,
                },
                {
                    $set: {
                        bachelorProject: null,
                        bachelorProjectCompanions: [],
                        lastEditedBy: staff._id,
                    },
                    $pull: {
                        selectedSlots: {
                            course: { $in: idsToRemove },
                        },
                    },
                    $inc: { __v: 1 },
                },
                {
                    new: true,
                    runValidators: true,
                },
            );

            if (!updated) {
                res.status(409).json({
                    error: "The schedule changed while removing the project. Refresh and try again.",
                });
                return;
            }

            res.json({
                message: "Bachelor Project and its companions removed from draft",
                schedule: updated,
            });
        } catch (error) {
            sendError(error, res, next);
        }
    },
);
