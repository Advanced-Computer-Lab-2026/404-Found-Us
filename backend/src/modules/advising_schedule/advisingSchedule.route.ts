


import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "./AdvisingSchedule.js";
import { calculateCreditAllowance } from "./creditAllowance.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
export const advisingScheduleRouter = Router();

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

            if (
                staff.role !== "Advisor" &&
                staff.role !== "Coordinator"
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            // This is the university student ID, not a MongoDB ObjectId.
            const studentId = req.params.studentId.trim();
            const termId: unknown = req.body?.termId;

            if (
                typeof termId !== "string" ||
                !mongoose.isObjectIdOrHexString(termId)
            ) {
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

           const term = await AcademicTerm.findById(termId)
    .select("_id isActive");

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
                    error:
                        "A schedule already exists for this term and is no longer a draft",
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
            if (
                req.user?.role !== "Advisor" &&
                req.user?.role !== "Coordinator"
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const studentId = req.params.studentId.trim();
            const termId = req.query.termId;

            if (
                termId !== undefined &&
                (
                    typeof termId !== "string" ||
                    !mongoose.isObjectIdOrHexString(termId)
                )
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
    termId === undefined
        ? { isActive: true }
        : { _id: termId },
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

            if (
                !staff ||
                (
                    staff.role !== "Advisor" &&
                    staff.role !== "Coordinator"
                )
            ) {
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
            }).select(
                "_id student.currentSemester student.gpa",
            );

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const term = await AcademicTerm.findById(termId)
                .select("_id isActive");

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
                (record) =>
                    record.status === "completed" ||
                    record.status === "current",
            );

            const mandatoryReason = records.some(
                (record) => record.status === "failed",
            )
                ? "failed"
                : records.some(
                      (record) => record.status === "unattended",
                  )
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

            if (
                !Number.isFinite(course.creditHours) ||
                course.creditHours < 0
            ) {
                res.status(409).json({
                    error: "The course has invalid credit hours",
                });
                return;
            }

            const allowance = calculateCreditAllowance(
                currentSemester,
                gpa,
            );

            const selectedHours = [
                ...schedule.mandatoryCourses,
                ...schedule.additionalCourses,
            ].reduce(
                (total, entry) => total + entry.creditHours,
                0,
            );

            const newSelectedHours =
                selectedHours + course.creditHours;

            if (newSelectedHours > allowance.allowedHours) {
                res.status(409).json({
                    error: "This course exceeds the student's base credit allowance",
                    selectedHours,
                    courseHours: course.creditHours,
                    baseAllowedHours: allowance.allowedHours,
                    shortfallHours:
                        newSelectedHours - allowance.allowedHours,
                });
                return;
            }

            // Match the course arrays we checked so concurrent
            // course edits cannot bypass the allowance or duplicate check.
            const updatedSchedule =
                await AdvisingSchedule.findOneAndUpdate(
                    {
                        _id: schedule._id,
                        status: "draft",
                        __v: schedule.__v,
                        mandatoryCourses:
                            schedule.toObject().mandatoryCourses,
                        additionalCourses:
                            schedule.toObject().additionalCourses,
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