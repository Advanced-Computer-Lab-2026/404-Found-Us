
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import ExtraHoursRequest from "./ExtraHoursRequest.js";
import {
    checkExtraHours,
    isProbationStudent,
    priceLine,
} from "./extraHours.helpers.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";

export const extraHoursRouter = Router();

// Req 84, Req 85, and Req 86:
// Coordinator views, searches, and filters extra-hours requests.
extraHoursRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({
                error: "Only coordinators can view extra-hours requests",
            });
            return;
        }

        const studentId = String(req.query.studentId ?? "").trim();
        const advisorId = String(req.query.advisorId ?? "").trim();
        const status = String(req.query.status ?? "").trim();
        const settlementOption = String(
            req.query.settlementOption ?? ""
        ).trim();
        const settlementStatus = String(
            req.query.settlementStatus ?? ""
        ).trim();

        const studentFilter: Record<string, unknown> = {
            role: "Advising Student",
        };

        // Req 85: Search by university student ID.
        if (studentId) {
            studentFilter["student.studentId"] = {
                $regex: studentId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

        const students = await User.find(studentFilter).select("_id");
        const studentIds = students.map((student) => student._id);

        // Build the request filters.
        const requestFilter: Record<string, unknown> = {
            student: { $in: studentIds },
        };

        // Req 86: Filter by requesting Advisor.
        if (advisorId) {
            if (!mongoose.isValidObjectId(advisorId)) {
                res.status(400).json({
                    error: "Invalid advisor ID",
                });
                return;
            }

            requestFilter.advisor = advisorId;
        }

        // Req 86: Filter by Coordinator decision.
        if (status) {
            const allowedStatuses = [
                "Pending",
                "Approved",
                "Rejected",
                "Withdrawn",
            ];

            if (!allowedStatuses.includes(status)) {
                res.status(400).json({
                    error: "Invalid request status",
                });
                return;
            }

            requestFilter.status = status;
        }

        // Req 86: Filter by settlement option.
        if (settlementOption) {
            requestFilter.settlementOption =
                settlementOption === "__empty__"
                    ? { $in: [null, ""] }
                    : settlementOption;
        }

        // Req 86: Filter by settlement status.
        if (settlementStatus) {
            requestFilter.settlementStatus =
                settlementStatus === "__empty__"
                    ? { $in: [null, ""] }
                    : settlementStatus;
        }

        const requests = await ExtraHoursRequest.find(requestFilter)
            .populate("student", "fullName email student.studentId")
            .populate("advisor", "fullName email")
            .populate("term", "name season academicYear")
            .populate(
                "courses.course",
                "courseCode courseName creditHours"
            )
            .sort({ createdAt: -1 });

        res.json({ requests });
    } catch (error) {
        next(error);
    }
});

// Req 84:
// Coordinator views the complete details of one extra-hours request.
extraHoursRouter.get("/:id", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Coordinator") {
            res.status(403).json({
                error: "Only coordinators can view extra-hours requests",
            });
            return;
        }

        const id = String(req.params.id);

        if (!mongoose.isValidObjectId(id)) {
            res.status(400).json({
                error: "Invalid request ID",
            });
            return;
        }

        const request = await ExtraHoursRequest.findById(id)
            .populate("student", "fullName email student.studentId")
            .populate("advisor", "fullName email")
            .populate("term", "name season academicYear")
            .populate(
                "courses.course",
                "courseCode courseName creditHours"
            );

        if (!request) {
            res.status(404).json({
                error: "Extra-hours request not found",
            });
            return;
        }

        res.json({ request });
    } catch (error) {
        next(error);
    }
});

// Req 87:
// Coordinator approves or rejects an extra-hours request.
extraHoursRouter.patch(
    "/:id/decision",
    requireAuth,
    async (req, res, next) => {
        try {
            // Only Coordinators can make decisions.
            if (req.user?.role !== "Coordinator") {
                res.status(403).json({
                    error: "Only coordinators can decide on extra-hours requests",
                });
                return;
            }

            const id = String(req.params.id);
            const { decision, responseNote } = req.body ?? {};

            // Validate request ID.
            if (!mongoose.isValidObjectId(id)) {
                res.status(400).json({
                    error: "Invalid request ID",
                });
                return;
            }

            // Validate decision.
            if (
                decision !== "Approved" &&
                decision !== "Rejected"
            ) {
                res.status(400).json({
                    error: "Decision must be Approved or Rejected",
                });
                return;
            }

            // A response note is required.
            if (
                typeof responseNote !== "string" ||
                responseNote.trim().length === 0
            ) {
                res.status(400).json({
                    error: "A response note is required",
                });
                return;
            }

            // Find the request.
            const existingRequest =
                await ExtraHoursRequest.findById(id);

            if (!existingRequest) {
                res.status(404).json({
                    error: "Extra-hours request not found",
                });
                return;
            }

            // Only Pending requests can be decided.
            if (existingRequest.status !== "Pending") {
                res.status(409).json({
                    error: "This request has already been decided or withdrawn",
                });
                return;
            }

            // Before approval, verify eligibility and cost details.
            if (decision === "Approved") {
                if (
                    existingRequest.eligibilityChecks?.passed !== true
                ) {
                    res.status(400).json({
                        error: "This request has not passed the eligibility checks",
                    });
                    return;
                }

                const courses = existingRequest.courses;

                const calculatedHours = courses.reduce(
                    (sum, course) => sum + course.hours,
                    0
                );

                const calculatedCost = courses.reduce(
                    (sum, course) => sum + course.subtotal,
                    0
                );

                const validCostDetails =
                    courses.length > 0 &&
                    courses.every(
                        (course) =>
                            Number.isFinite(course.hours) &&
                            course.hours > 0 &&
                            Number.isFinite(course.pricePerHour) &&
                            course.pricePerHour >= 0 &&
                            Number.isFinite(course.subtotal) &&
                            course.subtotal >= 0 &&
                            Math.abs(
                                course.subtotal -
                                course.hours * course.pricePerHour
                            ) < 0.01
                    ) &&
                    calculatedHours === existingRequest.totalHours &&
                    Math.abs(
                        calculatedCost - existingRequest.totalCost
                    ) < 0.01;

                if (!validCostDetails) {
                    res.status(400).json({
                        error: "The request's hours or itemized cost details are invalid",
                    });
                    return;
                }
            }

            // Update only if the request is still Pending.
            // This prevents two Coordinators from deciding simultaneously.
            const updatedRequest =
                await ExtraHoursRequest.findOneAndUpdate(
                    {
                        _id: id,
                        status: "Pending",
                    },
                    {
                        $set: {
                            status: decision,
                            responseNote: responseNote.trim(),
                            decidedAt: new Date(),
                        },
                    },
                    {
                        new: true,
                        runValidators: true,
                    }
                );

            if (!updatedRequest) {
                res.status(409).json({
                    error: "This request has already been decided",
                });
                return;
            }

            res.json({
                message: `Extra-hours request ${decision.toLowerCase()} successfully`,
                request: updatedRequest,
            });
        } catch (error) {
            next(error);
        }
    }
);

// Req 83:
// An Advisor requests extra credit hours for an advising student.
extraHoursRouter.post("/", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const {
            studentId,
            termId,
            graduatingWithinYear,
            courses,
        } = req.body ?? {};

        // Basic input validation.
        if (!mongoose.isValidObjectId(studentId)) {
            res.status(400).json({
                error: "A valid studentId is required",
            });
            return;
        }

        if (typeof graduatingWithinYear !== "boolean") {
            res.status(400).json({
                error: "graduatingWithinYear must be true or false",
            });
            return;
        }

        if (!Array.isArray(courses) || courses.length === 0) {
            res.status(400).json({
                error: "At least one course is required",
            });
            return;
        }

        const validCourses = courses.every(
            (c: { courseId?: string; hours?: number }) =>
                c &&
                mongoose.isValidObjectId(c.courseId) &&
                typeof c.hours === "number" &&
                Number.isInteger(c.hours) &&
                c.hours >= 1
        );

        if (!validCourses) {
            res.status(400).json({
                error: "Each course needs a valid courseId and whole hours of 1 or more",
            });
            return;
        }

        const courseIds: string[] = courses.map(
            (c: { courseId: string }) => String(c.courseId)
        );

        if (new Set(courseIds).size !== courseIds.length) {
            res.status(400).json({
                error: "A course cannot be listed twice",
            });
            return;
        }

        // The student must exist, be an advising student,
        // and be assigned to this Advisor.
        const student = await User.findById(studentId);

        if (!student || !student.student) {
            res.status(404).json({
                error: "Student not found",
            });
            return;
        }

        if (student.role !== "Advising Student") {
            res.status(400).json({
                error: "Extra hours apply to advising students only",
            });
            return;
        }

        if (
            String(student.student.assignedAdvisorId) !==
            String(req.user._id)
        ) {
            res.status(403).json({
                error: "This student is not assigned to you",
            });
            return;
        }

        const term = termId ?? student.student.workflow?.termId;

        if (!mongoose.isValidObjectId(term)) {
            res.status(400).json({
                error: "A valid termId is required",
            });
            return;
        }

        // The requested courses must exist.
        const foundCourses = await Course.find({
            _id: { $in: courseIds },
        });

        if (foundCourses.length !== courseIds.length) {
            res.status(404).json({
                error: "One or more courses were not found",
            });
            return;
        }

        // Requested hours cannot exceed a course's credit hours.
        for (const c of courses as {
            courseId: string;
            hours: number;
        }[]) {
            const found = foundCourses.find(
                (fc) => String(fc._id) === String(c.courseId)
            );

            if (found && c.hours > found.creditHours) {
                res.status(400).json({
                    error: `${found.courseCode} has only ${found.creditHours} credit hours`,
                });
                return;
            }
        }

        // Only one pending request per student per term.
        const existing = await ExtraHoursRequest.findOne({
            student: student._id,
            term,
            status: "Pending",
        });

        if (existing) {
            res.status(409).json({
                error: "A pending extra-hours request already exists for this term",
            });
            return;
        }

        // Get the student's final processed advising schedule.
        const schedule = await StudentSchedule.findOne({
            studentId: student._id,
            termId: term,
            kind: "advising",
            status: "processed",
        });

        if (!schedule) {
            res.status(404).json({
                error: "The student's processed advising schedule was not found for this term.",
            });
            return;
        }

        // Calculate currently registered credit hours.
        const currentHours = schedule.registeredCourses.reduce(
            (sum, course) => sum + course.creditHours,
            0
        );

        // Calculate requested extra hours.
        const extraHours = courses.reduce(
            (sum: number, c: { hours: number }) => sum + c.hours,
            0
        );

        // Check eligibility using actual registered hours.
        const check = checkExtraHours({
            semester: student.student.currentSemester,
            isProbation: isProbationStudent(
                student.student.gpa,
                student.student.academicStanding
            ),
            graduatingWithinYear,
            currentHours,
            extraHours,
        });

        if (!check.ok) {
            res.status(400).json({
                error: check.reason,
            });
            return;
        }

        // A course is repeated if the student has a failed record for it.
        const failedCourseIds = (
            await AcademicRecord.find({
                student: student._id,
                course: { $in: courseIds },
                status: "failed",
            }).distinct("course")
        ).map(String);

        // Calculate the price of each requested course.
        const lines = courses.map(
            (c: { courseId: string; hours: number }) => {
                const isRepeated = failedCourseIds.includes(
                    String(c.courseId)
                );

                return {
                    course: c.courseId,
                    hours: c.hours,
                    isRepeated,
                    ...priceLine(c.hours, isRepeated),
                };
            }
        );

        const totalCost = lines.reduce(
            (sum: number, line: { subtotal: number }) =>
                sum + line.subtotal,
            0
        );

        // Save the extra-hours request.
        const request = await ExtraHoursRequest.create({
            student: student._id,
            advisor: req.user._id,
            term,
            courses: lines,
            totalHours: extraHours,
            totalCost,
            eligibilityChecks: {
                allowance: check.allowance,
                totalAfterRequest: check.total,
                graduatingWithinYear,
                passed: true,
            },
        });

        res.status(201).json({ request });
    } catch (error) {
        next(error);
    }
});
