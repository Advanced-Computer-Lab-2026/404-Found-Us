import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../../middleware/requireAuth.js";
import { User, type UserDocument } from "../users/User.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { calculate } from "./Calculations.js";
import {
    TERM_SEASONS,
    type TermSeason,
    AcademicTerm,
} from "../terms/AcademicTerm.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { SlotChangeRequest } from "../slotChanges/SlotChangeRequest.js";
import { calculateCreditAllowance } from "../advising_schedule/creditAllowance.js";
import { deriveScheduleStatus } from "../advising_schedule/scheduleStatus.js";
import { hasUnsettledApproval } from "../payments/settledAllowance.js";
import {
    renderTranscriptPdf,
    type TranscriptData,
} from "./transcriptPdf.js";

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

        // Req 52: Filter by advising reason
        if (advisingReason) {
            filter["student.advisingReasons"] = advisingReason;
        }

        // Req 52: Filter by schedule/workflow status
        if (scheduleStatus) {
            const allowedStatuses = [
                "Not Started",
                "Draft",
                "Ready for Student Review",
                "Change Request Pending",
                "Pending Approval",
                "Awaiting Payment Choice",
                "Deferred to Next Installment",
                "Ready to Process",
                "Processed",
                "Reopened",
            ];

            if (!allowedStatuses.includes(scheduleStatus)) {
                res.status(400).json({ error: "Invalid schedule status" });
                return;
            }

            filter["student.workflow.status"] = scheduleStatus;
        }

        // Req 52: Filter by pending-request type
        if (pendingRequestType === "None") {
            filter["student.workflow.pendingRequestTypes"] = {
                $size: 0,
            };
        } else if (pendingRequestType) {
            filter["student.workflow.pendingRequestTypes"] =
                pendingRequestType;
        }

        // "never" is used here because this Mongoose version does not expose RootFilterQuery.
        const students = await User.find(
            filter as never,
        ).populate("student.assignedAdvisorId", "fullName email");

        res.json(
            students.map((student) => ({
                studentId: student.student?.studentId,
                fullName: student.fullName,
                email: student.email,
                assignedAdvisor: student.student?.assignedAdvisorId,
                workflowStatus: student.student?.workflow.status,
                blockingStep: student.student?.workflow.blockingStep,
                lastUpdated: student.student?.workflow.updatedAt,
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

            // Calculate advising reasons and bachelor-project eligibility.
            const details = await calculate(
                student._id,
                {
                    major: profile.major,
                    majorDeclared: profile.majorDeclared,
                    isTransferStudent: profile.isTransferStudent,
                    currentSemester: profile.currentSemester,
                    gpa: profile.gpa,
                },
            );

            // Calculate the student's credit-hour allowance.
            let creditAllowance = null;
            let creditAllowanceError: string | null = null;

            try {
                creditAllowance = calculateCreditAllowance(
                    profile.currentSemester,
                    profile.gpa ?? NaN,
                );
            } catch (error) {
                creditAllowanceError =
                    error instanceof Error
                        ? error.message
                        : "Unable to calculate credit allowance.";
            }

            // Get the current active academic term.
            const currentTerm = await AcademicTerm.findOne({
                isActive: true,
            });

            // Req 59: the schedule status is calculated from the draft, the pending
            // approvals and the settlement of approved extra hours. It is never
            // selected manually by an advisor.
            let scheduleStatus: string = "Not Started";

            if (currentTerm) {
                const [
                    draft,
                    legacySchedule,
                    pendingSlotChange,
                    pendingRemoval,
                    pendingExtraHours,
                    awaitingPaymentChoice,
                    deferredExtraHours,
                ] = await Promise.all([
                    AdvisingSchedule.findOne({
                        studentId: student._id,
                        termId: currentTerm._id,
                    }).select("status"),
                    StudentSchedule.findOne({
                        studentId: student._id,
                        termId: currentTerm._id,
                        kind: "advising",
                    }).select("status"),
                    SlotChangeRequest.exists({
                        studentId: student._id,
                        termId: currentTerm._id,
                        status: "pending",
                    }),
                    MandatoryCourseRemovalRequest.exists({
                        student: student._id,
                        status: "Pending",
                    }),
                    ExtraHoursRequest.exists({
                        student: student._id,
                        term: currentTerm._id,
                        status: "Pending",
                    }),
                    hasUnsettledApproval(student._id, currentTerm._id),
                    ExtraHoursRequest.exists({
                        student: student._id,
                        term: currentTerm._id,
                        status: "Approved",
                        settlementStatus: /defer/i,
                    }),
                ]);

                scheduleStatus = deriveScheduleStatus({
                    scheduleStatus: draft?.status ?? legacySchedule?.status ?? null,
                    hasPendingSlotChange: Boolean(pendingSlotChange),
                    hasPendingApproval:
                        Boolean(pendingRemoval) || Boolean(pendingExtraHours),
                    awaitingPaymentChoice: Boolean(awaitingPaymentChoice),
                    deferredToNextInstallment: Boolean(deferredExtraHours),
                });
            }

            res.json({
                studentId: profile.studentId,
                fullName: student.fullName,
                email: student.email,
                major: profile.major,
                currentSemester: profile.currentSemester,
                academicStanding: profile.academicStanding,
                assignedAdvisor: profile.assignedAdvisorId,

                // Req 59: calculated advising reasons
                advisingReasons: details.advisingReasons,

                pendingRequestTypes:
                    profile.workflow.pendingRequestTypes ?? [],
                workflowStatus: profile.workflow.status,
                blockingStep: profile.workflow.blockingStep,
                lastUpdated: profile.workflow.updatedAt,

                // Req 59: calculated credit-hour allowance
                creditAllowance,
                creditAllowanceError,

                // Req 59: automatically derived schedule status
                scheduleStatus,

                // Req 59: bachelor-project eligibility
                bachelorProjectEligibility:
                    details.bachelorProjectEligibility,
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

            const approvedRemovals = await MandatoryCourseRemovalRequest.find({
                student: student._id,
                status: "Approved",
            }).select("course");

            const removedCourseIds = new Set(
                approvedRemovals.map((request) => request.course.toString()),
            );

            // A course the student later passed or is taking now
            // is no longer a candidate.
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

            const courses = await Course.find({
                _id: { $in: [...candidates.keys()] },
            }).sort({ courseCode: 1 });
            res.json(
    courses.map((course) => ({
        courseId: course._id.toString(),
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
        status: candidates.get(course._id.toString()),
    })),
);
            

           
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

            const result = students
                .filter((student) => student.student)
                .map((student) => ({
                    studentId: student.student!.studentId,
                    fullName: student.fullName,
                    major: student.student!.major,
                    currentSemester: student.student!.currentSemester,
                    gpa: student.student!.gpa ?? null,
                    completedHours: student.student!.completedHours ?? null,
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

            // Catalogue courses for this major
            const catalogueCourses = await Course.find({
                faculty: student.student.major,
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
                completedHours: student.student.completedHours ?? null,
                assignedAdvisor: student.student.assignedAdvisorId,
                completedCourses,
                currentCourses,
                remainingCourses,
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
        completedHours: student.student.completedHours ?? null,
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