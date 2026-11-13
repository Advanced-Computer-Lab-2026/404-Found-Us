import { Router, type Request } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, type UserDocument } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule, type AdvisingScheduleDocument } from "./AdvisingSchedule.js";
import { calculateCreditAllowance } from "./creditAllowance.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { Notification } from "../notifications/Notification.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import {
    AdvisingSlotError,
    assertNoClash,
    releaseSlot,
    requiredSlotTypes,
    requiredSlotCounts,
    reserveSlot,
    scheduleSlotCompleteness,
    selectedOfferingSlots,
    slotsOverlap,
} from "./advisingSlots.js";
export const advisingScheduleRouter = Router();

interface EligibilityStudent {
    major: string;
    currentSemester: number;
}

interface EligibilityCourse {
    _id: { toString(): string };
    recommendedSemester: number;
    offeringSeason: string;
    prerequisites: readonly string[];
}

interface EligibilityOffering {
    isPublished: boolean;
    eligibleGroups: readonly (readonly [string, number])[];
}

interface EligibilityContext {
    student: EligibilityStudent;
    termSeason: string;
    completedCourseCodes: ReadonlySet<string>;
    excludedCourseIds: ReadonlySet<string>;
}

export function isEligibleAdditionalCourse(
    course: EligibilityCourse,
    offering: EligibilityOffering,
    context: EligibilityContext,
): boolean {
    const { student, termSeason, completedCourseCodes, excludedCourseIds } = context;

    if (excludedCourseIds.has(course._id.toString())) {
        return false;
    }

    if (!offering.isPublished) {
        return false;
    }

    if (course.offeringSeason !== termSeason) {
        return false;
    }

    if (course.recommendedSemester % 2 !== student.currentSemester % 2) {
        return false;
    }

    const groupEligible = offering.eligibleGroups.some(
        ([major, semester]) => major === student.major && semester === student.currentSemester,
    );

    return groupEligible && course.prerequisites.every((code) => completedCourseCodes.has(code));
}

async function getAdditionalCourseOptions(
    studentId: mongoose.Types.ObjectId,
    profile: EligibilityStudent,
    termId: mongoose.Types.ObjectId,
    termSeason: string,
    selectedCourses: readonly {
        course: mongoose.Types.ObjectId;
    }[],
) {
    const [records, approvedRemovals, offerings] = await Promise.all([
        AcademicRecord.find({ student: studentId }).select("course status").lean(),

        MandatoryCourseRemovalRequest.find({
            student: studentId,
            status: "Approved",
        })
            .select("course")
            .lean(),

        CourseOffering.find({
            term: termId,
            isPublished: true,
        })
            .select("course isPublished eligibleGroups")
            .lean(),
    ]);

    const resolvedIds = new Set(
        records
            .filter((record) => record.status === "completed" || record.status === "current")
            .map((record) => record.course.toString()),
    );

    const approvedRemovalIds = new Set(approvedRemovals.map((entry) => entry.course.toString()));

    const mandatoryCandidateIds = new Set(
        records
            .filter(
                (record) =>
                    (record.status === "failed" || record.status === "unattended") &&
                    !resolvedIds.has(record.course.toString()) &&
                    !approvedRemovalIds.has(record.course.toString()),
            )
            .map((record) => record.course.toString()),
    );

    const completedCourses = await Course.find({
        _id: {
            $in: records
                .filter((record) => record.status === "completed")
                .map((record) => record.course),
        },
    })
        .select("courseCode")
        .lean();

    const selectedIds = new Set(selectedCourses.map((entry) => entry.course.toString()));

    const excludedCourseIds = new Set([
        ...resolvedIds,
        ...mandatoryCandidateIds,
        ...selectedIds,
        // An approved mandatory removal should not reappear
        // as an additional-course suggestion.
        ...approvedRemovalIds,
    ]);

    const courses = await Course.find({
        _id: { $in: offerings.map((offering) => offering.course) },
    })
        .sort({ recommendedSemester: 1, courseCode: 1 })
        .lean();

    const context: EligibilityContext = {
        student: profile,
        termSeason,
        completedCourseCodes: new Set(completedCourses.map((course) => course.courseCode)),
        excludedCourseIds,
    };

    const eligibleCourses = courses.filter((course) =>
        offerings.some(
            (offering) =>
                offering.course.toString() === course._id.toString() &&
                isEligibleAdditionalCourse(course, offering, context),
        ),
    );

    const unselectedMandatoryCourseIds = [...mandatoryCandidateIds].filter(
        (id) => !selectedIds.has(id),
    );

    return {
        eligibleCourses,
        unselectedMandatoryCourseIds,
    };
}

// Req 62: Create or open an advising student's draft schedule.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff) {
                res.status(401).json({ error: "Not authenticated" });
                return;
            }

            if (staff.role !== "Advisor" && staff.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            // This is the university student ID, not a MongoDB ObjectId.
            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;

            if (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId)) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findById(termId).select("_id isActive");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }
            if (!term.isActive) {
                res.status(400).json({
                    error: "Draft schedules can only be created or opened for the active term",
                });
                return;
            }

            const filter = {
                studentId: student._id,
                termId: term._id,
            };

            let schedule = await AdvisingSchedule.findOne(filter);
            let created = false;

            if (!schedule) {
                try {
                    schedule = await AdvisingSchedule.create({
                        ...filter,
                        status: "draft",
                        version: 1,
                        createdBy: staff._id,
                        lastEditedBy: staff._id,
                    });

                    created = true;
                } catch (error) {
                    // Another request may have created this student's
                    // schedule after our initial lookup.
                    const isDuplicateSchedule =
                        error instanceof mongoose.mongo.MongoServerError &&
                        error.code === 11000 &&
                        error.keyPattern?.studentId === 1 &&
                        error.keyPattern?.termId === 1;

                    if (!isDuplicateSchedule) {
                        throw error;
                    }

                    schedule = await AdvisingSchedule.findOne(filter);

                    if (!schedule) {
                        throw error;
                    }
                }
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "A schedule already exists for this term and is no longer a draft",
                });
                return;
            }

            res.status(created ? 201 : 200).json({
                message: created
                    ? "Draft schedule created successfully"
                    : "Existing draft schedule opened",
                schedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// View an existing schedule in any status, including past terms.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId = req.query.termId;

            if (
                termId !== undefined &&
                (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId))
            ) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id student.currentSemester student.gpa");

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findOne(
                termId === undefined ? { isActive: true } : { _id: termId },
            ).select("_id");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "No advising schedule exists for this student and term",
                });
                return;
            }

            const selectedHours = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].reduce((total, course) => total + course.creditHours, 0);

            const semester = student.student?.currentSemester;
            const gpa = student.student?.gpa;

            let creditAllowance = null;
            let creditAllowanceError: string | null = null;

            if (
                semester === undefined ||
                gpa === undefined ||
                !Number.isInteger(semester) ||
                semester < 3 ||
                semester > 10 ||
                !Number.isFinite(gpa) ||
                gpa < 0.7 ||
                gpa > 5
            ) {
                creditAllowanceError =
                    "A valid semester and GPA are required to calculate the credit allowance.";
            } else {
                creditAllowance = calculateCreditAllowance(semester, gpa);
            }

            res.json({
                schedule,
                creditSummary: {
                    selectedHours,
                    standardHours: creditAllowance?.standardHours ?? null,
                    baseAllowedHours: creditAllowance?.allowedHours ?? null,
                    isOnProbation: creditAllowance?.isOnProbation ?? null,
                },
                creditAllowanceError,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 63: Add a mandatory-course candidate to an existing draft.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/mandatory-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;
            const courseId: unknown = req.body?.courseId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                typeof courseId !== "string" ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "Valid termId and courseId are required",
                });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).select("_id student.currentSemester student.gpa");

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findById(termId).select("_id isActive");

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.isActive) {
                res.status(409).json({
                    error: "Only schedules for the active term can be edited",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "Create a draft schedule first",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only draft schedules can be edited",
                });
                return;
            }

            const course = await Course.findById(courseId);

            if (!course) {
                res.status(404).json({
                    error: "Course not found",
                });
                return;
            }

            const alreadySelected = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].some((entry) => entry.course.equals(course._id));

            if (alreadySelected) {
                res.status(409).json({
                    error: "This course is already selected",
                });
                return;
            }

            // Recheck mandatory eligibility on the server.
            // This follows your existing Req 61 candidate logic.
            const [records, approvedRemoval] = await Promise.all([
                AcademicRecord.find({
                    student: student._id,
                    course: course._id,
                }).select("status"),
                MandatoryCourseRemovalRequest.exists({
                    student: student._id,
                    course: course._id,
                    status: "Approved",
                }),
            ]);

            const resolved = records.some(
                (record) => record.status === "completed" || record.status === "current",
            );

            const mandatoryReason = records.some((record) => record.status === "failed")
                ? "failed"
                : records.some((record) => record.status === "unattended")
                  ? "unattended"
                  : null;

            if (resolved || approvedRemoval || !mandatoryReason) {
                res.status(400).json({
                    error: "Course is not a mandatory-course candidate",
                });
                return;
            }

            const { currentSemester, gpa } = student.student;

            if (
                gpa === undefined ||
                !Number.isFinite(gpa) ||
                gpa < 0.7 ||
                gpa > 5 ||
                !Number.isInteger(currentSemester) ||
                currentSemester < 3 ||
                currentSemester > 10
            ) {
                res.status(409).json({
                    error: "A valid semester and GPA are required to calculate the credit allowance",
                });
                return;
            }

            if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(currentSemester, gpa);

            const selectedHours = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].reduce((total, entry) => total + entry.creditHours, 0);

            const newSelectedHours = selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours: newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            // Match the course arrays we checked so concurrent
            // course edits cannot bypass the allowance or duplicate check.
            const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: schedule._id,
                    status: "draft",
                    __v: schedule.__v,
                    mandatoryCourses: schedule.toObject().mandatoryCourses,
                    additionalCourses: schedule.toObject().additionalCourses,
                },
                {
                    $push: {
                        mandatoryCourses: {
                            course: course._id,
                            courseCode: course.courseCode,
                            courseName: course.courseName,
                            creditHours: course.creditHours,
                            mandatoryReason,
                            addedBy: staff._id,
                            addedAt: new Date(),
                        },
                    },
                    $set: {
                        lastEditedBy: staff._id,
                    },
                    // Query updates don't run your document hook.
                    $unset: {
                        mandatoryConfirmedAt: 1,
                    },
                    $inc: {
                        __v: 1,
                    },
                },
                {
                    new: true,
                    runValidators: true,
                },
            );

            if (!updatedSchedule) {
                res.status(409).json({
                    error: "The schedule changed while adding the course. Refresh and try again.",
                });
                return;
            }

            res.status(200).json({
                message: "Mandatory course added to draft",
                schedule: updatedSchedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Supporting Req 69: List eligible additional courses.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId/eligible-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            if (req.user?.role !== "Advisor" && req.user?.role !== "Coordinator") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const termId = req.query.termId;

            if (typeof termId !== "string" || !mongoose.isObjectIdOrHexString(termId)) {
                res.status(400).json({
                    error: "A valid termId is required",
                });
                return;
            }

            const [student, term] = await Promise.all([
                User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select("_id student.major student.currentSemester"),

                AcademicTerm.findById(termId).select("_id season"),
            ]);

            if (!student?.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.season) {
                res.status(409).json({
                    error: "The selected term has no season configured",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            const options = await getAdditionalCourseOptions(
                student._id,
                student.student,
                term._id,
                term.season,
                schedule ? [...schedule.mandatoryCourses, ...schedule.additionalCourses] : [],
            );

            res.json({
                courses: options.eligibleCourses.map((course) => ({
                    _id: course._id,
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                    recommendedSemester: course.recommendedSemester,
                    prerequisites: course.prerequisites,
                })),
                unselectedMandatoryCourseIds: options.unselectedMandatoryCourseIds,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 71: Add an eligible non-mandatory course to the draft.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/additional-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            const staff = req.user;

            if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const termId: unknown = req.body?.termId;
            const courseId: unknown = req.body?.courseId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId) ||
                typeof courseId !== "string" ||
                !mongoose.isObjectIdOrHexString(courseId)
            ) {
                res.status(400).json({
                    error: "Valid termId and courseId are required",
                });
                return;
            }

            const [student, term] = await Promise.all([
                User.findOne({
                    role: "Advising Student",
                    "student.studentId": req.params.studentId.trim(),
                }).select("_id student.major student.currentSemester student.gpa"),

                AcademicTerm.findById(termId).select("_id season isActive"),
            ]);

            if (!student?.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            if (!term) {
                res.status(404).json({
                    error: "Academic term not found",
                });
                return;
            }

            if (!term.isActive) {
                res.status(409).json({
                    error: "Only schedules for the active term can be edited",
                });
                return;
            }

            if (!term.season) {
                res.status(409).json({
                    error: "The selected term has no season configured",
                });
                return;
            }

            const schedule = await AdvisingSchedule.findOne({
                studentId: student._id,
                termId: term._id,
            });

            if (!schedule) {
                res.status(404).json({
                    error: "Create a draft schedule first",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only draft schedules can be edited",
                });
                return;
            }

            const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses];

            if (selectedCourses.some((entry) => entry.course.toString() === courseId)) {
                res.status(409).json({
                    error: "This course is already selected",
                });
                return;
            }

            const options = await getAdditionalCourseOptions(
                student._id,
                student.student,
                term._id,
                term.season,
                selectedCourses,
            );

            const course = options.eligibleCourses.find(
                (entry) => entry._id.toString() === courseId,
            );

            if (!course) {
                res.status(400).json({
                    error: "Course is not eligible as an additional course for this student and term",
                });
                return;
            }

            if (options.unselectedMandatoryCourseIds.length > 0) {
                res.status(409).json({
                    error: "Select mandatory courses or obtain approved removals before adding additional courses",
                    unselectedMandatoryCourseIds: options.unselectedMandatoryCourseIds,
                });
                return;
            }

            const { currentSemester, gpa } = student.student;

            if (
                gpa === undefined ||
                !Number.isFinite(gpa) ||
                gpa < 0.7 ||
                gpa > 5 ||
                !Number.isInteger(currentSemester) ||
                currentSemester < 3 ||
                currentSemester > 10
            ) {
                res.status(409).json({
                    error: "A valid semester and GPA are required to calculate the credit allowance",
                });
                return;
            }

            if (!Number.isFinite(course.creditHours) || course.creditHours < 0) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(currentSemester, gpa);

            const selectedHours = selectedCourses.reduce(
                (total, entry) => total + entry.creditHours,
                0,
            );

            const newSelectedHours = selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours: newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            const snapshot = schedule.toObject();

            const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
                {
                    _id: schedule._id,
                    status: "draft",
                    __v: schedule.__v,
                    mandatoryCourses: snapshot.mandatoryCourses,
                    additionalCourses: snapshot.additionalCourses,
                },
                {
                    $push: {
                        additionalCourses: {
                            course: course._id,
                            courseCode: course.courseCode,
                            courseName: course.courseName,
                            creditHours: course.creditHours,
                            addedBy: staff._id,
                            addedAt: new Date(),
                        },
                    },
                    $set: {
                        lastEditedBy: staff._id,
                    },
                    $inc: {
                        __v: 1,
                    },
                },
                {
                    new: true,
                    runValidators: true,
                },
            );

            if (!updatedSchedule) {
                res.status(409).json({
                    error: "The schedule changed while adding the course. Refresh and try again.",
                });
                return;
            }

            res.json({
                message: "Additional course added to draft",
                schedule: updatedSchedule,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 72: Remove a non-mandatory course from an active-term draft.
advisingScheduleRouter.delete<{
    studentId: string;
    courseId: string;
}>("/:studentId/additional-courses/:courseId", requireAuth, async (req, res, next) => {
    try {
        const staff = req.user;

        if (!staff || (staff.role !== "Advisor" && staff.role !== "Coordinator")) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const { courseId } = req.params;
        const termId = req.query.termId;

        if (
            typeof termId !== "string" ||
            !mongoose.isObjectIdOrHexString(termId) ||
            !mongoose.isObjectIdOrHexString(courseId)
        ) {
            res.status(400).json({
                error: "Valid termId and courseId are required",
            });
            return;
        }

        const [student, term] = await Promise.all([
            User.findOne({
                role: "Advising Student",
                "student.studentId": req.params.studentId.trim(),
            }).select("_id"),

            AcademicTerm.findById(termId).select("_id isActive"),
        ]);

        if (!student) {
            res.status(404).json({
                error: "Advising student not found",
            });
            return;
        }

        if (!term) {
            res.status(404).json({
                error: "Academic term not found",
            });
            return;
        }

        if (!term.isActive) {
            res.status(409).json({
                error: "Only schedules for the active term can be edited",
            });
            return;
        }

        const schedule = await AdvisingSchedule.findOne({
            studentId: student._id,
            termId: term._id,
        });

        if (!schedule) {
            res.status(404).json({
                error: "No advising schedule exists for this student and term",
            });
            return;
        }

        if (schedule.status !== "draft") {
            res.status(409).json({
                error: "Only draft schedules can be edited",
            });
            return;
        }

        const courseObjectId = new mongoose.Types.ObjectId(courseId);

        const isMandatory = schedule.mandatoryCourses.some((entry) =>
            entry.course.equals(courseObjectId),
        );

        if (isMandatory) {
            res.status(400).json({
                error: "This endpoint only removes additional courses",
            });
            return;
        }

        const isSelected = schedule.additionalCourses.some((entry) =>
            entry.course.equals(courseObjectId),
        );

        if (!isSelected) {
            res.status(404).json({
                error: "Additional course is not selected in this draft",
            });
            return;
        }

        const snapshot = schedule.toObject();

        const updatedSchedule = await AdvisingSchedule.findOneAndUpdate(
            {
                _id: schedule._id,
                status: "draft",
                __v: schedule.__v,
                mandatoryCourses: snapshot.mandatoryCourses,
                additionalCourses: snapshot.additionalCourses,
                selectedSlots: snapshot.selectedSlots,
            },
            {
                $pull: {
                    additionalCourses: {
                        course: courseObjectId,
                    },
                    selectedSlots: {
                        course: courseObjectId,
                    },
                },
                $set: {
                    lastEditedBy: staff._id,
                },
                $inc: {
                    __v: 1,
                },
            },
            {
                new: true,
                runValidators: true,
            },
        );

        if (!updatedSchedule) {
            res.status(409).json({
                error: "The schedule changed while removing the course. Refresh and try again.",
            });
            return;
        }

        res.json({
            message: "Additional course removed from draft",
            schedule: updatedSchedule,
        });
    } catch (error) {
        next(error);
    }
});

function staffCanEdit(req: Request): boolean {
    return req.user?.role === "Advisor" || req.user?.role === "Coordinator";
}

async function loadDraftForSlotChange(
    studentNumber: string,
    termId: string,
    session?: mongoose.ClientSession,
) {
    const student = await User.findOne({
        role: "Advising Student",
        "student.studentId": studentNumber,
    }).session(session ?? null);
    if (!student) throw new AdvisingSlotError("Advising student not found", 404);
    const term = await AcademicTerm.findById(termId).session(session ?? null);
    if (!term) throw new AdvisingSlotError("Academic term not found", 404);
    if (!term.isActive)
        throw new AdvisingSlotError("Only schedules for the active term can be edited");
    const schedule = await AdvisingSchedule.findOne({
        studentId: student._id,
        termId: term._id,
    }).session(session ?? null);
    if (!schedule) throw new AdvisingSlotError("Create a draft schedule first", 404);
    if (schedule.status !== "draft")
        throw new AdvisingSlotError("Only draft schedules can be edited");
    return { student, term, schedule };
}

function requiredStringId(value: unknown, name: string): mongoose.Types.ObjectId {
    if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value))
        throw new AdvisingSlotError(`A valid ${name} is required`, 400);
    return new mongoose.Types.ObjectId(value);
}

type ValidationIssue = {
    code: string;
    message: string;
    severity: "blocking" | "warning";
    courseId?: string;
    slotId?: string;
};

async function getDraftValidationIssues(
    student: UserDocument,
    schedule: AdvisingScheduleDocument,
    term: { _id: mongoose.Types.ObjectId; season: string },
): Promise<ValidationIssue[]> {
    if (!student.student) throw new AdvisingSlotError("Advising student not found", 404);
    const issues: ValidationIssue[] = [];
    const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses];
    const options = await getAdditionalCourseOptions(
        student._id,
        student.student,
        term._id,
        term.season,
        selectedCourses,
    );
    for (const id of options.unselectedMandatoryCourseIds) {
        issues.push({
            code: "MISSING_MANDATORY_COURSE",
            message: "A failed or unattended mandatory course has not been selected.",
            severity: "blocking",
            courseId: id,
        });
    }
    for (const missing of await scheduleSlotCompleteness(schedule)) {
        issues.push({
            code: "MISSING_REQUIRED_SLOT",
            message: `${missing.course.courseCode} is missing a ${missing.type.toLowerCase()} assignment.`,
            severity: "blocking",
            courseId: String(missing.course._id),
        });
    }
    const courses = await Course.find({
        _id: { $in: selectedCourses.map((entry) => entry.course) },
    }).lean();
    const passed = await AcademicRecord.find({ student: student._id, status: "completed" })
        .populate("course", "courseCode")
        .lean();
    const passedCodes = new Set(
        passed.flatMap((record) => {
            const course = record.course as unknown;
            return course &&
                typeof course === "object" &&
                "courseCode" in course &&
                typeof course.courseCode === "string"
                ? [course.courseCode]
                : [];
        }),
    );
    const offerings = await CourseOffering.find({
        term: term._id,
        course: { $in: courses.map((course) => course._id) },
    }).lean();
    for (const course of courses) {
        if (!course.prerequisites.every((code) => passedCodes.has(code))) {
            issues.push({
                code: "UNMET_PREREQUISITES",
                message: `${course.courseCode} has unmet prerequisites.`,
                severity: "blocking",
                courseId: String(course._id),
            });
        }
        if (
            !offerings.some(
                (offering) => offering.course.equals(course._id) && offering.isPublished,
            )
        ) {
            issues.push({
                code: "UNPUBLISHED_OFFERING",
                message: `${course.courseCode} has no published offering for this term.`,
                severity: "blocking",
                courseId: String(course._id),
            });
        }
    }
    const assigned = await selectedOfferingSlots(schedule);
    assigned.forEach(({ selected, slot }, index) => {
        if (slot.assignedCount > slot.maxCapacity) {
            issues.push({
                code: "OVER_CAPACITY_SLOT",
                message: "An assigned slot is over capacity.",
                severity: "blocking",
                slotId: String(selected.slotId),
            });
        }
        if (assigned.slice(index + 1).some(({ slot: other }) => slotsOverlap(slot, other))) {
            issues.push({
                code: "TIMETABLE_OVERLAP",
                message: "Assigned slots overlap in the timetable.",
                severity: "blocking",
                slotId: String(selected.slotId),
            });
        }
    });
    try {
        const allowance = calculateCreditAllowance(
            student.student.currentSemester,
            student.student.gpa!,
        );
        const hours = selectedCourses.reduce((sum, course) => sum + course.creditHours, 0);
        if (hours > allowance.allowedHours) {
            issues.push({
                code: "CREDIT_ALLOWANCE_EXCEEDED",
                message: `Selected credit hours (${hours}) exceed the allowed ${allowance.allowedHours}.`,
                severity: "blocking",
            });
        }
    } catch {
        issues.push({
            code: "CREDIT_ALLOWANCE_UNAVAILABLE",
            message: "Student semester or GPA cannot be used to calculate the credit allowance.",
            severity: "blocking",
        });
    }
    return issues;
}

async function buildStudentScheduleSnapshot(
    schedule: AdvisingScheduleDocument,
    session?: mongoose.ClientSession,
) {
    const selectedCourses = [...schedule.mandatoryCourses, ...schedule.additionalCourses];
    const courses = await Course.find({
        _id: { $in: selectedCourses.map((entry) => entry.course) },
    })
        .session(session ?? null)
        .lean();
    const courseById = new Map(courses.map((course) => [String(course._id), course]));
    const offerings = await CourseOffering.find({
        _id: { $in: schedule.selectedSlots.map((entry) => entry.offering) },
    })
        .session(session ?? null)
        .lean();
    const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
    const meetings = schedule.selectedSlots.map((selected) => {
        const course = courseById.get(String(selected.course));
        const offering = offeringById.get(String(selected.offering));
        const slot = offering?.slots.find((candidate) => candidate.id.equals(selected.slotId));
        if (!course || !slot) {
            throw new AdvisingSlotError("An assigned slot can no longer be displayed", 409);
        }
        const groupNumber = Number(/(\d+)\s*$/.exec(slot.groupNumber)?.[1]);
        if (!Number.isInteger(groupNumber) || groupNumber < 1) {
            throw new AdvisingSlotError("An assigned slot has an invalid group number", 409);
        }
        return {
            courseCode: course.courseCode,
            courseName: course.courseName,
            sessionType: slot.type.toLowerCase() as "lecture" | "tutorial" | "lab",
            groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
        };
    });
    return {
        registeredCourses: selectedCourses.map((course) => ({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
        })),
        requiredSessions: courses.flatMap((course) =>
            Object.entries(requiredSlotCounts(course)).flatMap(([type, slotCount]) =>
                slotCount > 0
                    ? [
                          {
                              courseCode: course.courseCode,
                              courseName: course.courseName,
                              sessionType: type.toLowerCase() as "lecture" | "tutorial" | "lab",
                              slotCount,
                          },
                      ]
                    : [],
            ),
        ),
        meetings,
    };
}

// Req 75: retrieve the live offering slots, including capacity, for one selected course.
advisingScheduleRouter.get<{ studentId: string }>(
    "/:studentId/slots",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!staffCanEdit(req)) return void res.status(403).json({ error: "Forbidden" });
            const termId = requiredStringId(req.query.termId, "termId");
            const courseId = requiredStringId(req.query.courseId, "courseId");
            const { schedule } = await loadDraftForSlotChange(
                req.params.studentId.trim(),
                String(termId),
            );
            if (
                ![...schedule.mandatoryCourses, ...schedule.additionalCourses].some((entry) =>
                    entry.course.equals(courseId),
                )
            ) {
                return void res.status(409).json({ error: "Course is not selected in this draft" });
            }
            const [course, offering] = await Promise.all([
                Course.findById(courseId).lean(),
                CourseOffering.findOne({
                    course: courseId,
                    term: termId,
                    isPublished: true,
                }).lean(),
            ]);
            if (!course || !offering)
                return void res
                    .status(404)
                    .json({ error: "No published offering exists for this course and term" });
            res.json({
                course: {
                    _id: course._id,
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    requiredSessionTypes: requiredSlotTypes(course),
                    requiredSessionCounts: requiredSlotCounts(course),
                },
                offering: {
                    _id: offering._id,
                    slots: offering.slots.map((slot) => ({
                        ...slot,
                        remainingCapacity: slot.maxCapacity - slot.assignedCount,
                    })),
                },
            });
        } catch (error) {
            next(error);
        }
    },
);

async function mutateSlot(req: Request, mode: "assign" | "replace" | "remove") {
    if (!staffCanEdit(req)) throw new AdvisingSlotError("Forbidden", 403);
    const termId = requiredStringId(req.body?.termId ?? req.query.termId, "termId");
    const courseId = requiredStringId(req.body?.courseId ?? req.query.courseId, "courseId");
    const offeringId =
        mode === "remove" ? undefined : requiredStringId(req.body?.offeringId, "offeringId");
    const slotId =
        mode === "assign"
            ? requiredStringId(req.body?.slotId, "slotId")
            : requiredStringId(req.params.slotId, "slotId");
    const replacementSlotId =
        mode === "replace" ? requiredStringId(req.body?.slotId, "slotId") : undefined;
    const session = await mongoose.startSession();
    try {
        let result: AdvisingScheduleDocument | undefined;
        await session.withTransaction(async () => {
            const { schedule } = await loadDraftForSlotChange(
                req.params.studentId.trim(),
                String(termId),
                session,
            );
            if (
                ![...schedule.mandatoryCourses, ...schedule.additionalCourses].some((entry) =>
                    entry.course.equals(courseId),
                )
            )
                throw new AdvisingSlotError("Course is not selected in this draft");
            const old =
                mode === "assign"
                    ? undefined
                    : schedule.selectedSlots.find(
                          (entry) => entry.course.equals(courseId) && entry.slotId.equals(slotId),
                      );
            if (mode !== "assign" && !old)
                throw new AdvisingSlotError("Assigned slot was not found", 404);
            if (mode === "remove") {
                await releaseSlot(old!.offering, old!.slotId, session);
                schedule.selectedSlots = schedule.selectedSlots.filter((entry) => entry !== old);
            } else {
                const targetSlotId = replacementSlotId ?? slotId;
                const offering = await CourseOffering.findOne({
                    _id: offeringId,
                    course: courseId,
                    term: termId,
                    isPublished: true,
                }).session(session);
                const candidate = offering?.slots.find((entry) => entry.id.equals(targetSlotId));
                if (!offering || !candidate)
                    throw new AdvisingSlotError(
                        "The requested slot is not part of a published offering for this course",
                        400,
                    );
                const course = await Course.findById(courseId).session(session);
                if (!course || !requiredSlotTypes(course).includes(candidate.type))
                    throw new AdvisingSlotError(
                        "This session type is not required for the course",
                        400,
                    );
                if (old && old.offering.equals(offering._id) && old.slotId.equals(targetSlotId)) {
                    result = schedule;
                    return;
                }
                if (
                    schedule.selectedSlots.some(
                        (entry) =>
                            entry.offering.equals(offering._id) &&
                            entry.slotId.equals(targetSlotId),
                    )
                )
                    throw new AdvisingSlotError("This slot is already assigned");
                const sameSessionAlreadyAssigned = (
                    await selectedOfferingSlots(schedule, session)
                ).some(
                    ({ selected, slot }) =>
                        selected.course.equals(courseId) &&
                        slot.type === candidate.type &&
                        !(
                            old &&
                            selected.offering.equals(old.offering) &&
                            selected.slotId.equals(old.slotId)
                        ),
                );
                const requiredForType = requiredSlotCounts(course)[candidate.type];
                const assignedForType = (await selectedOfferingSlots(schedule, session)).filter(
                    ({ selected, slot }) =>
                        selected.course.equals(courseId) &&
                        slot.type === candidate.type &&
                        !(
                            old &&
                            selected.offering.equals(old.offering) &&
                            selected.slotId.equals(old.slotId)
                        ),
                ).length;
                if (sameSessionAlreadyAssigned && assignedForType >= requiredForType)
                    throw new AdvisingSlotError(
                        `All required ${candidate.type.toLowerCase()} sessions are already assigned for this course. Change one instead.`,
                    );
                await assertNoClash(
                    schedule,
                    candidate,
                    old ? { offering: old.offering, slotId: old.slotId } : undefined,
                    session,
                );
                await reserveSlot(offering._id, targetSlotId, session);
                if (old) {
                    await releaseSlot(old.offering, old.slotId, session);
                    schedule.selectedSlots = schedule.selectedSlots.filter(
                        (entry) => entry !== old,
                    );
                }
                schedule.selectedSlots.push({
                    course: courseId,
                    offering: offering._id,
                    slotId: targetSlotId,
                });
            }
            schedule.lastEditedBy = req.user!._id;
            await schedule.save({ session });
            result = schedule;
        });
        return result!;
    } finally {
        await session.endSession();
    }
}

// Req 76–78: mutation endpoints share a single transactional reservation path.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/slots",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "assign");
            res.status(201).json({ message: "Slot assigned", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);
advisingScheduleRouter.put<{ studentId: string; slotId: string }>(
    "/:studentId/slots/:slotId",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "replace");
            res.json({ message: "Slot changed", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);
advisingScheduleRouter.delete<{ studentId: string; slotId: string }>(
    "/:studentId/slots/:slotId",
    requireAuth,
    async (req, res, next) => {
        try {
            const schedule = await mutateSlot(req, "remove");
            res.json({ message: "Slot removed", schedule });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);

// Req 79. This stays server-side and is also reusable by any future processing endpoint.
advisingScheduleRouter.post<{ studentId: string }>(
    "/:studentId/validate",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!staffCanEdit(req)) return void res.status(403).json({ error: "Forbidden" });
            const termId = requiredStringId(req.body?.termId, "termId");
            const { student, term, schedule } = await loadDraftForSlotChange(
                req.params.studentId.trim(),
                String(termId),
            );
            const issues = await getDraftValidationIssues(student, schedule, term);
            res.json({ valid: !issues.some((issue) => issue.severity === "blocking"), issues });
        } catch (error) {
            if (error instanceof AdvisingSlotError)
                return void res.status(error.status).json({ error: error.message });
            next(error);
        }
    },
);

// Req 80: release a complete, valid draft to the student for read-only review.
advisingScheduleRouter.patch<{ studentId: string }>(
    "/:studentId/ready-for-review",
    requireAuth,
    async (req, res, next) => {
        if (!staffCanEdit(req)) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        const dbSession = await mongoose.startSession();
        try {
            const termId = requiredStringId(req.body?.termId, "termId");
            let result: AdvisingScheduleDocument | undefined;
            await dbSession.withTransaction(async () => {
                const { student, term, schedule } = await loadDraftForSlotChange(
                    req.params.studentId.trim(),
                    String(termId),
                    dbSession,
                );
                const issues = await getDraftValidationIssues(student, schedule, term);
                if (issues.some((issue) => issue.severity === "blocking")) {
                    throw new AdvisingSlotError(
                        "Resolve every blocking issue and assign all required slots first",
                    );
                }
                const snapshot = await buildStudentScheduleSnapshot(schedule, dbSession);
                const studentSchedule = await StudentSchedule.findOne({
                    studentId: student._id,
                    termId: term._id,
                }).session(dbSession);
                if (studentSchedule?.status === "processed") {
                    throw new AdvisingSlotError("A processed schedule cannot be replaced", 409);
                }
                const visibleSchedule =
                    studentSchedule ??
                    new StudentSchedule({
                        studentId: student._id,
                        termId: term._id,
                        kind: "advising",
                    });
                visibleSchedule.kind = "advising";
                visibleSchedule.status = "ready_for_review";
                visibleSchedule.blockingIssues = [];
                visibleSchedule.registeredCourses = snapshot.registeredCourses;
                visibleSchedule.requiredSessions = snapshot.requiredSessions;
                visibleSchedule.meetings = snapshot.meetings;
                visibleSchedule.meetingsSourcedFromOfferings = true;
                visibleSchedule.offeringDataWarnings = [];
                await visibleSchedule.save({ session: dbSession });

                schedule.status = "ready_for_review";
                schedule.lastEditedBy = req.user!._id;
                await schedule.save({ session: dbSession });

                if (!student.student)
                    throw new AdvisingSlotError("Advising student not found", 404);
                student.student.workflow.status = "Ready for Student Review";
                student.student.workflow.termId = term._id;
                student.student.workflow.updatedAt = new Date();
                await student.save({ session: dbSession });

                await Notification.updateOne(
                    { dedupeKey: `advising-ready:${schedule._id.toString()}` },
                    {
                        $setOnInsert: {
                            userId: student._id,
                            type: "SCHEDULE",
                            title: "Schedule ready for review",
                            body: "Your advising schedule is ready to review. You can request a slot change before the advising deadline.",
                            link: { kind: "schedule", id: visibleSchedule._id.toString() },
                            dedupeKey: `advising-ready:${schedule._id.toString()}`,
                        },
                    },
                    { upsert: true, session: dbSession },
                );
                result = schedule;
            });
            res.json({
                message: "Schedule marked ready for student review",
                schedule: result,
            });
        } catch (error) {
            if (error instanceof AdvisingSlotError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            next(error);
        } finally {
            await dbSession.endSession();
        }
    },
);
