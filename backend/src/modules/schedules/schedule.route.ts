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
                  missingSessions: missingRequiredSessions(schedule),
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

        res.json({
            students: students.map((student) => ({
                studentId: student.student?.studentId,
                fullName: student.fullName,
                email: student.email,
                role: student.role,
                major: student.student?.major,
                currentSemester: student.student?.currentSemester,
                scheduleStatus: student.student?.workflow.status,
            })),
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
