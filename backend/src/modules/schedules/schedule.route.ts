import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { isStudentRole, User, type UserDocument, type UserRole } from "../users/User.js";
import {
    buildScheduleWeek,
    hiddenScheduleMessage,
    missingRequiredSessions,
    scheduleStatusLabel,
    staffCanViewSchedule,
    studentCanViewSchedule,
} from "./scheduleAccess.js";
import { StudentSchedule, type StudentScheduleDocument } from "./StudentSchedule.js";

export const scheduleRouter = Router();

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function presentSchedule(
    schedule: StudentScheduleDocument,
    student: UserDocument,
    term: { _id: unknown; name: string; academicYear: string; season: string },
    viewerRole: UserRole,
) {
    const week = buildScheduleWeek(schedule.meetings);
    const isStaff =
        viewerRole === "Advisor" || viewerRole === "Coordinator" || viewerRole === "Administrator";
    const missingSessions = missingRequiredSessions(schedule);
    const canReview = viewerRole === "Advisor" || viewerRole === "Coordinator";

    return {
        student: {
            studentId: student.student?.studentId,
            fullName: student.fullName,
            email: student.email,
            role: student.role,
            major: student.student?.major,
            currentSemester: student.student?.currentSemester,
        },
        term: {
            id: term._id,
            name: term.name,
            academicYear: term.academicYear,
            season: term.season,
        },
        kind: schedule.kind,
        status: schedule.status,
        statusLabel: scheduleStatusLabel(schedule.status),
        readOnly: viewerRole === "Administrator",
        week,
        daysOff: week.filter((day) => day.isDayOff).map((day) => day.day),
        meetings: schedule.meetings.map((meeting) => ({
            courseCode: meeting.courseCode,
            courseName: meeting.courseName,
            sessionType: meeting.sessionType,
            groupNumber: meeting.groupNumber,
            day: meeting.day,
            startTime: meeting.startTime,
            endTime: meeting.endTime,
            location: meeting.location,
        })),
        ...(isStaff
            ? {
                  blockingIssues: schedule.blockingIssues,
                  missingSessions,
                  canMarkReadyForReview:
                      canReview &&
                      schedule.kind === "advising" &&
                      schedule.status === "draft" &&
                      schedule.blockingIssues.length === 0 &&
                      missingSessions.length === 0,
              }
            : {}),
    };
}

scheduleRouter.get("/me", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudentRole(viewer.role) || !viewer.student) {
            res.status(403).json({ error: "Only students can view their own schedule" });
            return;
        }

        const term = await AcademicTerm.findOne({ isCurrent: true });
        if (!term) {
            res.status(404).json({ error: "No current academic term is configured" });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: viewer._id,
            termId: term._id,
        });

        if (!schedule || !studentCanViewSchedule(viewer.role, schedule)) {
            res.status(404).json({ error: hiddenScheduleMessage(viewer.role) });
            return;
        }

        res.json(presentSchedule(schedule, viewer, term, viewer.role));
    } catch (error) {
        next(error);
    }
});

scheduleRouter.get("/students", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (
            viewer.role !== "Advisor" &&
            viewer.role !== "Coordinator" &&
            viewer.role !== "Administrator"
        ) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const search = req.query.search?.toString().trim();
        const filter: Record<string, unknown> = { isActive: true };

        if (viewer.role === "Administrator") {
            filter.role = { $in: ["Normal Student", "Advising Student"] };
        } else {
            filter.role = "Advising Student";
        }

        if (search) {
            const pattern = new RegExp(escapeRegex(search), "i");
            filter.$or = [
                { "student.studentId": pattern },
                { fullName: pattern },
                { email: pattern },
            ];
        }

        const students = await User.find(filter).sort({ fullName: 1 }).limit(50);
        const term = await AcademicTerm.findOne({ isCurrent: true });
        const schedules = term
            ? await StudentSchedule.find({
                  termId: term._id,
                  studentId: { $in: students.map((student) => student._id) },
              })
            : [];
        const scheduleByStudent = new Map(
            schedules.map((schedule) => [String(schedule.studentId), schedule]),
        );

        res.json({
            students: students.map((student) => {
                const schedule = scheduleByStudent.get(String(student._id));
                return {
                    studentId: student.student?.studentId,
                    fullName: student.fullName,
                    email: student.email,
                    role: student.role,
                    major: student.student?.major,
                    currentSemester: student.student?.currentSemester,
                    scheduleStatus: schedule ? scheduleStatusLabel(schedule.status) : "No schedule",
                    schedulePhase: schedule?.status ?? null,
                    visibleToStudent: schedule
                        ? studentCanViewSchedule(student.role, schedule)
                        : false,
                };
            }),
        });
    } catch (error) {
        next(error);
    }
});

scheduleRouter.get("/students/:studentId", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (
            viewer.role !== "Advisor" &&
            viewer.role !== "Coordinator" &&
            viewer.role !== "Administrator"
        ) {
            res.status(403).json({ error: "Forbidden" });
            return;
        }

        const student = await User.findOne({
            "student.studentId": req.params.studentId,
            isActive: true,
        });

        if (!student || !isStudentRole(student.role)) {
            res.status(404).json({ error: "Student not found" });
            return;
        }

        if (
            (viewer.role === "Advisor" || viewer.role === "Coordinator") &&
            student.role !== "Advising Student"
        ) {
            res.status(403).json({ error: "You can only view advising student schedules" });
            return;
        }

        const term = await AcademicTerm.findOne({ isCurrent: true });
        if (!term) {
            res.status(404).json({ error: "No current academic term is configured" });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: student._id,
            termId: term._id,
        });

        if (!schedule || !staffCanViewSchedule(viewer.role, student.role, schedule)) {
            const message =
                student.role === "Normal Student"
                    ? "No processed schedule is available for this student"
                    : "No schedule is available for this student";
            res.status(404).json({ error: message });
            return;
        }

        res.json(presentSchedule(schedule, student, term, viewer.role));
    } catch (error) {
        next(error);
    }
});

// Req 31: only an Advisor or Coordinator releases a completed draft to the student.
scheduleRouter.patch(
    "/students/:studentId/ready-for-review",
    requireAuth,
    async (req, res, next) => {
        try {
            const viewer = req.user!;
            if (viewer.role !== "Advisor" && viewer.role !== "Coordinator") {
                res.status(403).json({
                    error: "Only advisors and coordinators can mark a schedule ready for student review",
                });
                return;
            }

            const student = await User.findOne({
                "student.studentId": req.params.studentId,
                isActive: true,
            });

            if (!student || student.role !== "Advising Student" || !student.student) {
                res.status(404).json({ error: "Advising student not found" });
                return;
            }

            const term = await AcademicTerm.findOne({ isCurrent: true });
            if (!term) {
                res.status(404).json({ error: "No current academic term is configured" });
                return;
            }

            const schedule = await StudentSchedule.findOne({
                studentId: student._id,
                termId: term._id,
                kind: "advising",
            });

            if (!schedule) {
                res.status(404).json({ error: "No schedule is available for this student" });
                return;
            }

            if (schedule.status === "ready_for_review") {
                res.status(409).json({
                    error: "This schedule is already ready for student review",
                });
                return;
            }

            if (schedule.status !== "draft") {
                res.status(409).json({
                    error: "Only a draft schedule can be marked ready for review",
                });
                return;
            }

            const missingSessions = missingRequiredSessions(schedule);
            if (schedule.blockingIssues.length > 0 || missingSessions.length > 0) {
                res.status(409).json({
                    error: "Resolve every blocking issue and assign all required slots first",
                    issues: [
                        ...schedule.blockingIssues.map((issue) => ({
                            path: "blockingIssues",
                            message: issue,
                        })),
                        ...missingSessions.map((slot) => ({
                            path: "missingSessions",
                            message: `${slot.courseCode} ${slot.sessionType}: ${slot.assigned} of ${slot.required} assigned`,
                        })),
                    ],
                });
                return;
            }

            schedule.status = "ready_for_review";
            await schedule.save();

            student.student.workflow.status = "Ready for Student Review";
            student.student.workflow.updatedAt = new Date();
            await student.save();

            res.json(presentSchedule(schedule, student, term, viewer.role));
        } catch (error) {
            next(error);
        }
    },
);
