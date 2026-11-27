import { completedHoursFor, refreshCompletedHours, refreshedCompletedHours } from "../records/completedHours.js";

import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, type UserDocument } from "../users/User.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import { makeupRemovalError, restrictedPairRemovalError } from "../advising_requests/removalEligibility.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { notifyCoordinators } from "../notifications/notify.js";
import { advisingReasonsFor } from "./Calculations.js";
import { studentOverview } from "./studentOverview.js";
import {
    TERM_SEASONS,
    type TermSeason,
    AcademicTerm,
} from "../terms/AcademicTerm.js";
import {
      AdvisingSchedule,
    type AdvisingScheduleStatus,
} from "../advising_schedule/AdvisingSchedule.js";
import {
    renderTranscriptPdf,
    type TranscriptData,
} from "./transcriptPdf.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { majorFaculties } from "../offerings/offeringEligibility.js";
export const advisorRouter = Router();

// Escape user input before using it inside a $regex
function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Reqs 58 and 61 are available to Advisors and Coordinators;
// every other advisor route is Advisor-only.
function isAdvisorOrCoordinator(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator";
}

// Staff who can read an advising student's records.
// Administrators only read them (Req 59).
function canViewAdvisingStudentRecords(role: string | undefined): boolean {
    return isAdvisorOrCoordinator(role) || role === "Administrator";
}

// Req 54: staff, or the advising student themself
function canViewAdvisingStudentAcademicHistory(
    role: string | undefined,
    viewerStudentId: string | undefined,
    targetStudentId: string,
): boolean {
    if (canViewAdvisingStudentRecords(role)) {
        return true;
    }

    return role === "Advising Student" && viewerStudentId === targetStudentId;
}

advisorRouter.get("/advising-students", requireAuth, async (req, res, next) => {
    try {
        if (req.user?.role !== "Advisor") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();
        const advisor = req.query.advisor?.toString().trim();
        const major = req.query.major?.toString().trim();
        const advisingReason = req.query.advisingReason?.toString().trim();
        const scheduleStatus = req.query.scheduleStatus?.toString().trim();
        const pendingRequestType = req.query.pendingRequestType?.toString().trim();

        // Build the MongoDB filter dynamically.
        const filter: Record<string, unknown> = {
            role: "Advising Student",
        };

        // Req 51: Search by student ID, name, or email
        if (search) {
            const pattern = escapeRegex(search);

            filter.$or = [
                { "student.studentId": { $regex: pattern, $options: "i" } },
                { fullName: { $regex: pattern, $options: "i" } },
                { email: { $regex: pattern, $options: "i" } },
            ];
        }

        // Req 52: Filter by advisor
        if (advisor) {
            if (!mongoose.isValidObjectId(advisor)) {
                res.json([]);
                return;
            }

            filter["student.assignedAdvisorId"] = advisor;
        }

        // Req 52: Filter by major
        if (major) {
            filter["student.major"] = major;
        }

        // Req 52: the advising reason is filtered after the reasons are calculated (below),
        // so the filter matches the reasons the list and the details page show.

 // Req 52: Filter by schedule status
if (scheduleStatus) {
    const statusMap = new Map<string, AdvisingScheduleStatus>([
        ["Draft", "draft"],
        ["Ready for Student Review", "ready_for_review"],
        ["Processed", "processed"],
    ]);

    const mappedStatus = statusMap.get(scheduleStatus);
    // "Not Started": no advising schedule yet this term, as the details page shows it
    const notStarted = scheduleStatus === "Not Started";

    if (!mappedStatus && !notStarted) {
        res.status(400).json({ error: "Invalid schedule status" });
        return;
    }

    const term = await AcademicTerm.findOne({ isActive: true });

    if (!term) {
        res.status(404).json({
            error: "No current academic term is configured",
        });
        return;
    }

    const matchingSchedules = await AdvisingSchedule.find({
        termId: term._id,
        ...(notStarted ? {} : { status: mappedStatus }),
    }).select("studentId");

    const matchingStudentIds = matchingSchedules.map(
        (schedule) => schedule.studentId,
    );

    filter._id = notStarted ? { $nin: matchingStudentIds } : { $in: matchingStudentIds };
}
          
        // "never" is used here because this Mongoose version does not expose RootFilterQuery.
        const found = await User.find(filter as never);

        // Extra-hours requests are not recorded on the student, so a pending one is read
        // from its own collection, for the active term, the same as on the details page.
        const activeTerm = await AcademicTerm.findOne({ isActive: true }).select("_id");
        const withPendingExtraHours = new Set(
            activeTerm
                ? (
                      await ExtraHoursRequest.distinct("student", {
                          student: { $in: found.map((student) => student._id) },
                          term: activeTerm._id,
                          status: "Pending",
                      })
                  ).map((id) => String(id))
                : [],
        );
        const pendingTypesOf = (student: (typeof found)[number]): string[] => {
            const types = new Set(student.student?.workflow.pendingRequestTypes ?? []);
            if (withPendingExtraHours.has(student._id.toString())) types.add("Extra Hours");
            return [...types];
        };

        // Req 52: Filter by pending-request type
        const students = found.filter((student) => {
            if (!pendingRequestType) return true;
            const types = pendingTypesOf(student);
            return pendingRequestType === "None"
                ? types.length === 0
                : types.includes(pendingRequestType);
        });

        const [reasonsByStudent] = await Promise.all([
            advisingReasonsFor(
                students.flatMap((student) =>
                    student.student
                        ? [{ id: student._id, profile: student.student }]
                        : [],
                ),
            ),
            User.populate(students, {
                path: "student.assignedAdvisorId",
                select: "fullName email",
            }),
        ]);

        // Req 52: Filter by advising reason, on the calculated reasons
        const shown = advisingReason
            ? students.filter((student) =>
                  (reasonsByStudent.get(student._id.toString()) ?? []).includes(advisingReason),
              )
            : students;

        res.json(
            shown.map((student) => ({
                studentId: student.student?.studentId,
                fullName: student.fullName,
                email: student.email,
                major: student.student?.major,
                currentSemester: student.student?.currentSemester,
                // Req 59: calculated, the same as on the student's details
                advisingReasons: reasonsByStudent.get(student._id.toString()) ?? [],
                assignedAdvisor: student.student?.assignedAdvisorId,
                workflowStatus: student.student?.workflow.status,
                blockingStep: student.student?.workflow.blockingStep,
                lastUpdated: student.student?.workflow.updatedAt,
                pendingRequestTypes: pendingTypesOf(student),
            })),
        );
    } catch (error) {
        next(error);
    }
});

advisorRouter.get("/", requireAuth, async (_req, res, next) => {
    try {
        const advisors = await User.find(
            { role: "Advisor" },
            "fullName email",
        );

        res.json(
            advisors.map((advisor) => ({
                id: advisor._id,
                fullName: advisor.fullName,
                email: advisor.email,
            })),
        );
    } catch (error) {
        next(error);
    }
});

// Req 59: View an advising student's details
advisorRouter.get(
    "/advising-students/:studentId",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!canViewAdvisingStudentRecords(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).populate(
                "student.assignedAdvisorId",
                "fullName email",
            );

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const profile = student.student;

            const overview = await studentOverview(student);

            res.json({
                studentId: profile.studentId,
                fullName: student.fullName,
                email: student.email,
                major: profile.major,
                currentSemester: profile.currentSemester,
                academicStanding: profile.academicStanding,
                assignedAdvisor: profile.assignedAdvisorId,

                lastUpdated: profile.workflow.updatedAt,
                ...overview,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 58 (Advisor or Coordinator): latest submitted scheduling preferences
advisorRouter.get(
    "/advising-students/:studentId/preferences",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isAdvisorOrCoordinator(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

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

            const preferences = await SchedulingPreference.findOne({
                student: student._id,
            }).sort({ updatedAt: -1 });

            if (!preferences) {
                res.json(null);
                return;
            }

            res.json({
                preferredDays: preferences.preferredDays,
                avoidedDays: preferences.avoidedDays,
                preferredTimeRanges: preferences.preferredTimeRanges,
                avoidedTimeRanges: preferences.avoidedTimeRanges,
                preferredGroups: preferences.preferredGroups,
                desiredDaysOff: preferences.desiredDaysOff,
                priorityOrder: preferences.priorityOrder,
                notes: preferences.notes,
                updatedAt: preferences.updatedAt,
            });
        } catch (error) {
            next(error);
        }
    },
);

// Req 61 (Advisor or Coordinator): failed and unattended courses
// as mandatory-course candidates
advisorRouter.get(
    "/advising-students/:studentId/mandatory-courses",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isAdvisorOrCoordinator(req.user?.role)) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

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

            const records = await AcademicRecord.find({
                student: student._id,
            });
            const removalRequests = await MandatoryCourseRemovalRequest.find({
                student: student._id,
                status: { $in: ["Approved", "Pending", "Rejected"] },
            })
                .sort({ createdAt: -1, _id: -1 })
                .select("course status")
                .lean();

            const removedCourseIds = new Set<string>();
            const pendingCourseIds = new Set<string>();
            const latestRequestStatus = new Map<string, "Pending" | "Approved" | "Rejected">();

            for (const request of removalRequests) {
                const courseId = request.course.toString();
                if (request.status === "Approved") removedCourseIds.add(courseId);
                if (request.status === "Pending") pendingCourseIds.add(courseId);
                if (!latestRequestStatus.has(courseId)) {
                    latestRequestStatus.set(courseId, request.status);
                }
            }
            // A course the student later passed (or is taking now) is no
            // longer a candidate.
            const resolvedCourseIds = new Set(
                records
                    .filter(
                        (record) =>
                            record.status === "completed" ||
                            record.status === "current",
                    )
                    .map((record) => record.course.toString()),
            );

            const candidates = new Map<string, "failed" | "unattended">();

            for (const record of records) {
                if (
                    record.status !== "failed" &&
                    record.status !== "unattended"
                ) {
                    continue;
                }

                const courseId = record.course.toString();

                if (
                    resolvedCourseIds.has(courseId) ||
                    removedCourseIds.has(courseId)
                ) {
                    continue;
                }

                // "failed" wins if the course has both kinds of records.
                if (record.status === "failed" || !candidates.has(courseId)) {
                    candidates.set(courseId, record.status);
                }
            }

           const activeTerm = await AcademicTerm.findOne({
    isActive: true,
}).select("_id");

if (!activeTerm) {
    res.status(409).json({
        error: "No active academic term is configured",
    });
    return;
}

const publishedCourseIds = await CourseOffering.distinct("course", {
    term: activeTerm._id,
    isPublished: true,
});

const publishedIds = new Set(
    publishedCourseIds.map((id) => id.toString()),
);

const courses = await Course.find({
    _id: {
        $in: [...candidates.keys()].filter((id) =>
            publishedIds.has(id),
        ),
    },
}).sort({ courseCode: 1 });

res.json(
    courses.map((course) => {
        const courseId = course._id.toString();

        return {
            courseId,
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: course.creditHours,
            recommendedSemester: course.recommendedSemester ?? null,
            status: candidates.get(courseId),
            hasPendingRemovalRequest: pendingCourseIds.has(courseId),
            removalRequestStatus: latestRequestStatus.get(courseId) ?? null,
        };
    }),
);
        } catch (error) {
            next(error);
        }
    },
);
// Calculate the options using the same eligibility rules as submission.
advisorRouter.get(
    "/advising-students/:studentId/mandatory-courses/:courseId/removal-reasons",
    requireAuth,
    async (req, res, next) => {
        try {
            if (req.user?.role !== "Advisor") {
                res.status(403).json({ error: "Only advisors can request course removal" });
                return;
            }
            const courseId = String(req.params.courseId);
            if (!mongoose.isValidObjectId(courseId)) {
                res.status(400).json({ error: "Invalid course ID" });
                return;
            }
            const student = await User.findOne({
                role: "Advising Student", "student.studentId": String(req.params.studentId),
            }).select("_id");
            const course = await Course.findById(courseId).select("_id");
            if (!student || !course) {
                res.status(404).json({ error: "Student or course not found" });
                return;
            }
            const records = await AcademicRecord.find({ student: student._id }).select("course status");
            const resolved = records.some((record) => String(record.course) === courseId &&
                ["completed", "current"].includes(record.status));
            const mandatory = records.some((record) => String(record.course) === courseId &&
                ["failed", "unattended"].includes(record.status));
            const existing = await MandatoryCourseRemovalRequest.exists({
                student: student._id, course: course._id,
                status: { $in: ["Approved", "Pending", "Rejected"] },
            });
            if (!mandatory || resolved || existing) {
                res.json({ reasons: [] });
                return;
            }
            const reasons: string[] = [];
            for (const reason of ["FIRST_MAKEUP_ELIGIBILITY", "SECOND_MAKEUP_ELIGIBILITY"])
                if (!makeupRemovalError(reason, courseId, records)) reasons.push(reason);
            if (await completedHoursFor(student._id) > 157) reasons.push("CREDIT_HOUR_DEFERRAL");
            if (!await restrictedPairRemovalError(student._id, course._id)) reasons.push("RESTRICTED_COURSE_PAIR");
            // Other remains an explanation-based request for Coordinator review.
            reasons.push("OTHER");
            res.json({ reasons });
        } catch (error) {
            next(error);
        }
    },
);

const allowedReasons = [
    "FIRST_MAKEUP_ELIGIBILITY",
    "SECOND_MAKEUP_ELIGIBILITY",
    "CREDIT_HOUR_DEFERRAL",
    "RESTRICTED_COURSE_PAIR",
    "OTHER",
] as const;

type RemovalReason = (typeof allowedReasons)[number];

function isRemovalReason(value: unknown): value is RemovalReason {
    return (
        typeof value === "string" &&
        (allowedReasons as readonly string[]).includes(value)
    );
}
// Req 64: Advisor requests removal of a mandatory course
advisorRouter.post(
    "/advising-students/:studentId/mandatory-course-removal-requests",
    requireAuth,
    async (req, res, next) => {
        try {
            const advisor = req.user!;

            if (advisor.role !== "Advisor") {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const { studentId } = req.params;

           const { courseId, explanation, otherReason } = req.body ?? {};
const reason: unknown = req.body?.reason;

if (
    typeof courseId !== "string" ||
    !mongoose.isValidObjectId(courseId) ||
    !isRemovalReason(reason)
) {
    res.status(400).json({ error: "Invalid course or reason" });
    return;
}

const isOther = (reason === "OTHER");
const rawText: unknown = isOther ? otherReason : explanation;
const reasonText = typeof rawText === "string" ? rawText.trim() : "";

if (!reasonText || reasonText.length > 1000) {
    const field = isOther ? "Other reason" : "Explanation";
    res.status(400).json({
        error: `${field} must be between 1 and 1000 characters`,
    });
    return;
}
            // Find advising student
            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            });

            if (!student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }



            // Confirm course exists
            const course = await Course.findById(courseId);

            if (!course) {
                res.status(404).json({
                    error: "Course not found",
                });
                return;
            }

            // Determine mandatory candidates using Req 61 logic
            const records = await AcademicRecord.find({
                student: student._id,
            });

            const approvedRemovals =
                await MandatoryCourseRemovalRequest.find({
                    student: student._id,
                    status: "Approved",
                }).select("course");

            const removedCourseIds = new Set(
                approvedRemovals.map((request) =>
                    request.course.toString()
                )
            );

            const resolvedCourseIds = new Set(
                records
                    .filter(
                        (record) =>
                            record.status === "completed" ||
                            record.status === "current"
                    )
                    .map((record) => record.course.toString())
            );

            const candidates = new Set<string>();

            for (const record of records) {
                if (
                    record.status !== "failed" &&
                    record.status !== "unattended"
                ) {
                    continue;
                }

                const id = record.course.toString();

                if (
                    resolvedCourseIds.has(id) ||
                    removedCourseIds.has(id)
                ) {
                    continue;
                }

                candidates.add(id);
            }

            const existingRequest = await MandatoryCourseRemovalRequest.findOne({
                student: student._id,
                course: course._id,
                status: { $in: ["Pending", "Rejected"] },
            })
                // A rejection takes precedence over a pending request in older data.
                .sort({ status: -1 })
                .select("status");

            if (existingRequest?.status === "Rejected") {
                res.status(409).json({
                    code: "REMOVAL_ALREADY_REJECTED",
                    error: "A removal request for this course was already rejected. The decision is final.",
                });
                return;
            }

            // Selected course must be a mandatory candidate
            if (!candidates.has(course._id.toString())) {
                res.status(400).json({
                    error: "Course is not a mandatory-course candidate",
                });
                return;
            }

            // Prevent duplicate pending requests
            if (existingRequest) {
                res.status(409).json({
                    code: "REMOVAL_ALREADY_PENDING",
                    error: "A pending removal request already exists for this course",
                });
                return;
            }
            const makeupError = makeupRemovalError(reason, String(course._id), records);
            if (makeupError) {
                res.status(400).json({ error: makeupError });
                return;
            }
            if (reason === "RESTRICTED_COURSE_PAIR") {
                const pairError = await restrictedPairRemovalError(student._id, course._id);
                if (pairError) {
                    res.status(400).json({ error: pairError });
                    return;
                }
            }
            if (reason === "CREDIT_HOUR_DEFERRAL") {
            const completedHours = await refreshedCompletedHours(student._id);

            if (completedHours <= 157) {
                res.status(400).json({
                    error: "Credit-hour deferral requires more than 157 completed credit hours.",
                });
                return;
            }
        }
            // Create pending removal request
           const removalRequest = await MandatoryCourseRemovalRequest.create({
    student: student._id,
    advisor: advisor._id,
    course: course._id,
    reason,
    ...(isOther
        ? { otherReason: reasonText }
        : { explanation: reasonText }),
    status: "Pending",
});

            // Req 120: every Coordinator hears that a removal request needs a decision.
            await notifyCoordinators({
                type: "REQUEST",
                title: "Mandatory-course removal request",
                body: `${advisor.fullName} asked to remove ${course.courseCode} from the mandatory courses of ${student.fullName} (${student.student?.studentId ?? "unknown"}). It is waiting for your decision.`,
                link: { kind: "removal-request", id: removalRequest._id.toString() },
                event: `removal-request:${removalRequest._id.toString()}`,
            });

await User.updateOne(
    { _id: student._id },
    {
        $addToSet: {
            "student.workflow.pendingRequestTypes":
                "Mandatory Course Removal",
        },
        $set: {
            "student.workflow.updatedAt": new Date(),
        },
    },
    { runValidators: true },
);

await User.updateOne(
    {
        _id: student._id,
        $or: [
            { "student.workflow.blockingStep": { $exists: false } },
            { "student.workflow.blockingStep": null },
            { "student.workflow.blockingStep": "" },
            {
                "student.workflow.blockingStep":
                    "Awaiting Removal Decision",
            },
        ],
    },
    {
        $set: {
            "student.workflow.blockingStep":
                "Awaiting Removal Decision",
            "student.workflow.updatedAt": new Date(),
        },
    },
    { runValidators: true },
);
            res.status(201).json({
                message: "Mandatory course removal request created successfully",
                request: removalRequest,
            });

        } catch (error) {
            next(error);
        }
    }
);

advisorRouter.get<{
    studentId: string;
    courseId: string;
}>(
    "/advising-students/:studentId/mandatory-course-removal-requests/:courseId",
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
            const { courseId } = req.params;

            if (!mongoose.isObjectIdOrHexString(courseId)) {
                res.status(400).json({ error: "Invalid course ID" });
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

            const request =
                await MandatoryCourseRemovalRequest.findOne({
                    student: student._id,
                    course: courseId,
                })
                    .sort({ createdAt: -1, _id: -1 })
                    .select(
                        "course reason explanation otherReason status responseNote createdAt",
                    )
                    .lean();

            if (!request) {
                res.status(404).json({
                    error: "No removal request was found for this course",
                });
                return;
            }

            const course = await Course.findById(request.course)
                .select("courseCode courseName")
                .lean();

            if (!course) {
                res.status(404).json({ error: "Course not found" });
                return;
            }

            res.json({
                id: request._id.toString(),
                course: {
                    courseId: course._id.toString(),
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                },
                reason: request.reason,
                explanation:
                    request.reason === "OTHER"
                        ? request.otherReason ?? ""
                        : request.explanation ?? "",
                status: request.status,
                responseNote: request.responseNote ?? null,
                createdAt: request.createdAt.toISOString(),
            });
        } catch (error) {
            next(error);
        }
    },
);







// Req 54: academic history — completed, current, and remaining courses
advisorRouter.get(
    "/advising-history",
    requireAuth,
    async (req, res, next) => {
        try {
            if (!isAdvisorOrCoordinator(req.user?.role)) {
                res.status(403).json({
                    error: "Forbidden",
                });
                return;
            }

            const students = await User.find({
                role: "Advising Student",
            })
                .select(
                    "fullName student.studentId student.major student.currentSemester student.gpa student.completedHours",
                )
                .sort({
                    "student.studentId": 1,
                });

            const hours = await refreshCompletedHours(students.map((student) => student._id));
            const result = students
                .filter((student) => student.student)
                .map((student) => ({
                    studentId: student.student!.studentId,
                    fullName: student.fullName,
                    major: student.student!.major,
                    currentSemester: student.student!.currentSemester,
                    gpa: student.student!.gpa ?? null,
                    completedHours: hours.get(student._id.toString()) ?? 0,
                }));

            res.json(result);
        } catch (error) {
            next(error);
        }
    },
);

advisorRouter.get<{ studentId: string }>(
    "/advising-students/:studentId/academic-history",
    requireAuth,
    async (req, res, next) => {
        try {
            const { studentId } = req.params;

            if (
                !canViewAdvisingStudentAcademicHistory(
                    req.user?.role,
                    req.user?.student?.studentId,
                    studentId,
                )
            ) {
                res.status(403).json({ error: "Forbidden" });
                return;
            }

            const student = await User.findOne({
                role: "Advising Student",
                "student.studentId": studentId,
            }).populate("student.assignedAdvisorId", "fullName email");

            if (!student || !student.student) {
                res.status(404).json({
                    error: "Advising student not found",
                });
                return;
            }

            const records = await AcademicRecord.find({
                student: student._id,
            })
                .populate("course")
                .populate("term");

            type PopulatedRecord = (typeof records)[number] & {
                course: {
                    _id: { toString(): string };
                    courseCode: string;
                    courseName: string;
                    creditHours: number;
                };
                term?: { name: string } | null;
            };

            const populatedRecords = records as PopulatedRecord[];

            const resolvedCourseIds = new Set(
                populatedRecords
                    .filter(
                        (record) =>
                            record.status === "completed" ||
                            record.status === "current",
                    )
                    .map((record) => record.course._id.toString()),
            );

            const completedCourses = populatedRecords
                .filter((record) => record.status === "completed")
                .map((record) => ({
                    courseCode: record.course.courseCode,
                    courseName: record.course.courseName,
                    creditHours: record.course.creditHours,
                    termName: record.term?.name ?? null,
                    grade: record.grade ?? null,
                }))
                .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

            const currentCourses = populatedRecords
                .filter((record) => record.status === "current")
                .map((record) => ({
                    courseCode: record.course.courseCode,
                    courseName: record.course.courseName,
                    creditHours: record.course.creditHours,
                }))
                .sort((a, b) => a.courseCode.localeCompare(b.courseCode));

            // Failed or unattended and not passed or retaken since; one entry per course.
            const failedByCourse = new Map<
                string,
                {
                    courseCode: string;
                    courseName: string;
                    creditHours: number;
                    termName: string | null;
                    grade: string | null;
                    status: "failed" | "unattended";
                }
            >();
            for (const record of populatedRecords) {
                if (record.status !== "failed" && record.status !== "unattended") continue;
                const courseId = record.course._id.toString();
                if (resolvedCourseIds.has(courseId)) continue;
                if (failedByCourse.get(courseId)?.status === "failed") continue;
                failedByCourse.set(courseId, {
                    courseCode: record.course.courseCode,
                    courseName: record.course.courseName,
                    creditHours: record.course.creditHours,
                    termName: record.term?.name ?? null,
                    grade: record.grade ?? null,
                    status: record.status,
                });
            }
            const failedCourses = [...failedByCourse.values()].sort((a, b) =>
                a.courseCode.localeCompare(b.courseCode),
            );

            // Catalogue courses for this major
            const catalogueCourses = await Course.find({
                faculty: { $in: majorFaculties(student.student.major) },
            }).sort({ courseCode: 1 });

            const remainingCourses = catalogueCourses
                .filter(
                    (course) => !resolvedCourseIds.has(course._id.toString()),
                )
                .map((course) => ({
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                    prerequisites: course.prerequisites,
                    offeringSeason: course.offeringSeason,
                }));

            res.json({
                studentId: student.student.studentId,
                fullName: student.fullName,
                major: student.student.major,
                currentSemester: student.student.currentSemester,
                gpa: student.student.gpa ?? null,
                completedHours: await refreshedCompletedHours(student._id),
                assignedAdvisor: student.student.assignedAdvisorId,
                completedCourses,
                currentCourses,
                remainingCourses,
                failedCourses,
            });
        } catch (error) {
            next(error);
        }
    },
);

type TranscriptResult =
    | { ok: false; status: 403 | 404 | 400; error: string }
    | { ok: true; transcript: TranscriptData };

// Req 55 and 56: JSON transcript and PDF share this data.
async function loadTranscript(
    viewer: UserDocument | undefined,
    studentId: string,
    academicYear: string | undefined,
): Promise<TranscriptResult> {
    // Advising Student can only view their own transcript.
    // Advisor, Coordinator and Administrator can view advising students.
    if (
        !canViewAdvisingStudentAcademicHistory(
            viewer?.role,
            viewer?.student?.studentId,
            studentId,
        )
    ) {
        return { ok: false, status: 403, error: "Forbidden" };
    }

    const student = await User.findOne({
        role: "Advising Student",
        "student.studentId": studentId,
    }).populate("student.assignedAdvisorId", "fullName email");

    if (!student || !student.student) {
        return {
            ok: false,
            status: 404,
            error: "Advising student not found",
        };
    }

    const records = await AcademicRecord.find({
        student: student._id,
    })
        .populate("course")
        .populate("term");

    type PopulatedRecord = (typeof records)[number] & {
        course: {
            courseCode: string;
            courseName: string;
            creditHours: number;
        };
        term: {
            name: string;
            academicYear: string;
            season: TermSeason;
        };
    };

    const populatedRecords = records as PopulatedRecord[];

    // Get only years that this student actually attended.
    const academicYears = [
        ...new Set(
            populatedRecords
                .filter((record) => record.term)
                .map((record) => record.term.academicYear),
        ),
    ]
        .sort()
        .reverse();

    const summary = {
        studentId: student.student.studentId,
        fullName: student.fullName,
        major: student.student.major,
        currentSemester: student.student.currentSemester,
        gpa: student.student.gpa ?? null,
        completedHours: await refreshedCompletedHours(student._id),
        assignedAdvisor: (student.student.assignedAdvisorId ??
            null) as unknown as TranscriptData["assignedAdvisor"],
        academicYears,
    };

    // If no year was selected yet, return the available years.
    if (!academicYear) {
        return {
            ok: true,
            transcript: {
                ...summary,
                selectedAcademicYear: null,
                terms: [],
            },
        };
    }

    // Prevent requesting a year the student never attended.
    if (!academicYears.includes(academicYear)) {
        return {
            ok: false,
            status: 400,
            error: "The selected academic year was not attended by this student.",
        };
    }

    const yearRecords = populatedRecords.filter(
        (record) => record.term && record.term.academicYear === academicYear,
    );

    // Req 55: Winter, Spring, Summer, then makeup results where applicable.
    const terms = TERM_SEASONS.map((season) => {
        const termRecords = yearRecords.filter(
            (record) => record.term.season === season,
        );

        const firstRecord = termRecords[0];

        if (!firstRecord) {
            return null;
        }

        return {
            season,
            termName: firstRecord.term.name,
            courses: termRecords.map((record) => ({
                courseCode: record.course.courseCode,
                courseName: record.course.courseName,
                creditHours: record.course.creditHours,
                grade: record.grade ?? null,
                status: record.status,
            })),
        };
    }).filter((term) => term !== null);

    return {
        ok: true,
        transcript: {
            ...summary,
            selectedAcademicYear: academicYear,
            terms,
        },
    };
}

function academicYearQuery(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

advisorRouter.get<{ studentId: string }>(
    "/advising-students/:studentId/transcript",
    requireAuth,
    async (req, res, next) => {
        try {
            const result = await loadTranscript(
                req.user,
                req.params.studentId,
                academicYearQuery(req.query.academicYear),
            );

            if (!result.ok) {
                res.status(result.status).json({ error: result.error });
                return;
            }

            res.json(result.transcript);
        } catch (error) {
            next(error);
        }
    },
);

// Req 56: Download the displayed transcript as a PDF
advisorRouter.get<{ studentId: string }>(
    "/advising-students/:studentId/transcript/pdf",
    requireAuth,
    async (req, res, next) => {
        try {
            const academicYear = academicYearQuery(req.query.academicYear);

            if (!academicYear) {
                res.status(400).json({
                    error: "Select an academic year to download.",
                });
                return;
            }

            const result = await loadTranscript(
                req.user,
                req.params.studentId,
                academicYear,
            );

            if (!result.ok) {
                res.status(result.status).json({ error: result.error });
                return;
            }

            const pdf = await renderTranscriptPdf(result.transcript);
            const fileName = `transcript-${result.transcript.studentId}-${academicYear.replace("/", "-")}.pdf`;

            res.setHeader("Content-Type", "application/pdf");
            res.setHeader(
                "Content-Disposition",
                `attachment; filename="${fileName}"`,
            );
            res.send(pdf);
        } catch (error) {
            next(error);
        }
    },
);

