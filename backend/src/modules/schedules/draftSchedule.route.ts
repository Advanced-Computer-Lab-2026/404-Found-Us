import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { requireRole } from "../../middleware/requireRole.js";
import { pathParam, validate } from "../../middleware/validate.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { User, type UserDocument } from "../users/User.js";
import { StudentSchedule, type StudentScheduleDocument } from "./StudentSchedule.js";
import {
    studentIdParamsSchema,
    updateMeetingBodySchema
} from "./schedule.schema.js";
import { z } from "zod";
import mongoose from "mongoose";

export const draftScheduleRouter = Router();

// Helper to load active term
async function getActiveTerm() {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("No active academic term configured");
    return term;
}

// Req 70: View eligible courses
draftScheduleRouter.get(
    "/students/:studentId/eligible-courses",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const studentIdStr = pathParam(req.params, "studentId");
            const student = await User.findOne({ "student.studentId": studentIdStr, isActive: true });
            if (!student || !student.student) {
                return res.status(404).json({ error: "Student not found" });
            }

            const term = await getActiveTerm();
            const studentObjectId = student._id;

            // 1. Get completed courses
            const records = await AcademicRecord.find({
                student: studentObjectId,
                status: "completed"
            }).populate("course");

            const completedCourseCodes = records.map(r => (r.course as any)?.courseCode).filter(Boolean);

            // 2. Get published offerings for the term
            const offerings = await CourseOffering.find({
                term: term._id,
                isPublished: true
            }).populate("course");

            const eligibleCourses = [];
            for (const offering of offerings) {
                const course = offering.course as any;
                if (!course) continue;

                // Exclude completed
                if (completedCourseCodes.includes(course.courseCode)) continue;

                // Check prerequisites
                const prerequisites = course.prerequisites || [];
                const unmetPrereqs = prerequisites.filter(p => !completedCourseCodes.includes(p));
                if (unmetPrereqs.length > 0) continue;

                // Check offering season (redundant since we filter by term, but required by req)
                if (course.offeringSeason !== term.season) continue;

                // Follow semester progression (heuristic: only courses for student's current semester or below)
                if (course.recommendedSemester > student.student!.currentSemester) continue;

                eligibleCourses.push({
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                    _id: course._id
                });
            }

            res.json({ courses: eligibleCourses });
        } catch (error) {
            next(error);
        }
    }
);

// Req 75: View course slots
draftScheduleRouter.get(
    "/students/:studentId/course-slots/:courseCode",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const { courseCode } = req.params;
            const term = await getActiveTerm();

            const course = await Course.findOne({ courseCode });
            if (!course) return res.status(404).json({ error: "Course not found" });

            const offering = await CourseOffering.findOne({
                term: term._id,
                course: course._id,
                isPublished: true
            });

            if (!offering) return res.status(404).json({ error: "No published offering found for this course in the current term" });

            const slots = offering.slots.map(slot => ({
                id: slot.id,
                type: slot.type,
                groupNumber: slot.groupNumber,
                day: slot.day,
                startTime: slot.startTime,
                endTime: slot.endTime,
                room: slot.room,
                maxCapacity: slot.maxCapacity,
                assignedCount: slot.assignedCount,
                remainingCapacity: slot.maxCapacity - slot.assignedCount
            }));

            res.json({ slots });
        } catch (error) {
            next(error);
        }
    }
);

// Req 76: Assign slot
draftScheduleRouter.post(
    "/students/:studentId/assign-slot",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const { studentId } = req.params;
            const { courseCode, slotId, sessionType, groupNumber, day, startTime, endTime, room } = req.body;

            const student = await User.findOne({ "student.studentId": studentId, isActive: true });
            if (!student) return res.status(404).json({ error: "Student not found" });

            const term = await getActiveTerm();

            const session = mongoose.startSession();
            try {
                let result = await session.withTransaction(async () => {
                    const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).session(session);
                    if (!schedule) throw new Error("No draft schedule found for student");

                    // Overlap check
                    const hasOverlap = schedule.meetings.some(m =>
                        m.day === day &&
                        ((m.startTime < endTime && startTime < m.endTime))
                    );
                    if (hasOverlap) throw new Error("Slot overlaps with an already assigned meeting");

                    // Atomic Capacity Update
                    const offering = await CourseOffering.findOne({ term: term._id, isPublished: true }).session(session);
                    if (!offering) throw new Error("Offering not found");

                    const slot = offering.slots.find(s => s.id.toString() === slotId);
                    if (!slot) throw new Error("Slot not found");
                    if (slot.assignedCount >= slot.maxCapacity) throw new Error("Slot is full");

                    slot.assignedCount += 1;
                    await offering.save();

                    schedule.meetings.push({
                        courseCode,
                        courseName: "TBD", // Will populate from course
                        sessionType,
                        groupNumber,
                        day,
                        startTime,
                        endTime,
                        location: room,
                    });

                    // Populate course name
                    const course = await Course.findOne({ courseCode }).session(session);
                    if (course) {
                        const meeting = schedule.meetings[schedule.meetings.length - 1];
                        meeting.courseName = course.courseName;
                    }

                    await schedule.save();
                    return schedule;
                });
                res.json({ success: true, schedule: result });
            } finally {
                await session.endSession();
            }
        } catch (error: any) {
            res.status(400).json({ error: error.message });
        }
    }
);

// Req 77: Change slot
draftScheduleRouter.put(
    "/students/:studentId/change-slot",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const { studentId } = req.params;
            const { meetingIndex, newSlot } = req.body;
            const { slotId: newSlotId, sessionType, groupNumber, day, startTime, endTime, room } = newSlot;

            const student = await User.findOne({ "student.studentId": studentId, isActive: true });
            if (!student) return res.status(404).json({ error: "Student not found" });

            const term = await getActiveTerm();

            const session = mongoose.startSession();
            try {
                let result = await session.withTransaction(async () => {
                    const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).session(session);
                    if (!schedule) throw new Error("No draft schedule found");

                    const oldMeeting = schedule.meetings[meetingIndex];
                    if (!oldMeeting) throw new Error("Meeting not found");

                    // 1. Find and release old slot
                    const offering = await CourseOffering.findOne({ term: term._id }).session(session);
                    if (!offering) throw new Error("Offering not found");

                    const oldSlot = offering.slots.find(s =>
                        s.day === oldMeeting.day &&
                        s.startTime === oldMeeting.startTime &&
                        s.endTime === oldMeeting.endTime &&
                        s.groupNumber === String(oldMeeting.groupNumber)
                    );
                    if (oldSlot) oldSlot.assignedCount -= 1;

                    // 2. Check overlap for new slot (ignoring current meeting)
                    const hasOverlap = schedule.meetings.filter((_, i) => i !== meetingIndex).some(m =>
                        m.day === day &&
                        ((m.startTime < endTime && startTime < m.endTime))
                    );
                    if (hasOverlap) throw new Error("New slot overlaps with another meeting");

                    // 3. Take new slot
                    const newSlotDoc = offering.slots.find(s => s.id.toString() === newSlotId);
                    if (!newSlotDoc) throw new Error("New slot not found");
                    if (newSlotDoc.assignedCount >= newSlotDoc.maxCapacity) throw new Error("New slot is full");

                    newSlotDoc.assignedCount += 1;
                    await offering.save();

                    oldMeeting.day = day;
                    oldMeeting.startTime = startTime;
                    oldMeeting.endTime = endTime;
                    oldMeeting.location = room;
                    oldMeeting.groupNumber = groupNumber;

                    await schedule.save();
                    return schedule;
                });
                res.json({ success: true, schedule: result });
            } finally {
                await session.endSession();
            }
        } catch (error: any) {
            res.status(400).json({ error: error.message });
        }
    }
);

// Req 78: Remove slot
draftScheduleRouter.delete(
    "/students/:studentId/remove-slot/:meetingIndex",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const { studentId, meetingIndex } = req.params;
            const student = await User.findOne({ "student.studentId": studentId, isActive: true });
            if (!student) return res.status(404).json({ error: "Student not found" });

            const term = await getActiveTerm();

            const session = mongoose.startSession();
            try {
                let result = await session.withTransaction(async () => {
                    const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).session(session);
                    if (!schedule) throw new Error("No draft schedule found");

                    const meeting = schedule.meetings[Number(meetingIndex)];
                    if (!meeting) throw new Error("Meeting not found");

                    const offering = await CourseOffering.findOne({ term: term._id }).session(session);
                    if (offering) {
                        const slot = offering.slots.find(s =>
                            s.day === meeting.day &&
                            s.startTime === meeting.startTime &&
                            s.endTime === meeting.endTime &&
                            s.groupNumber === String(meeting.groupNumber)
                        );
                        if (slot) {
                            slot.assignedCount -= 1;
                            await offering.save();
                        }
                    }

                    schedule.meetings.splice(Number(meetingIndex), 1);
                    await schedule.save();
                    return schedule;
                });
                res.json({ success: true, schedule: result });
            } finally {
                await session.endSession();
            }
        } catch (error: any) {
            res.status(400).json({ error: error.message });
        }
    }
);

// Req 79: Validation
draftScheduleRouter.get(
    "/students/:studentId/validate",
    requireAuth,
    requireRole(["Advisor", "Coordinator"]),
    validate({ params: studentIdParamsSchema }),
    async (req, res, next) => {
        try {
            const studentIdStr = pathParam(req.params, "studentId");
            const student = await User.findOne({ "student.studentId": studentIdStr, isActive: true });
            if (!student) return res.status(404).json({ error: "Student not found" });

            const term = await getActiveTerm();
            const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id });
            if (!schedule) return res.status(404).json({ error: "No draft schedule found" });

            const issues = [];

            // 1. Missing mandatory courses / required slots
            // Based on StudentSchedule.requiredSessions
            for (const reqSession of schedule.requiredSessions) {
                const assigned = schedule.meetings.filter(m =>
                    m.courseCode === reqSession.courseCode &&
                    m.sessionType === reqSession.sessionType
                ).length;

                if (assigned < reqSession.slotCount) {
                    issues.push({
                        type: "MISSING_SLOT",
                        course: reqSession.courseCode,
                        message: `${reqSession.courseName} ${reqSession.sessionType}: ${assigned}/${reqSession.slotCount} slots assigned`
                    });
                }
            }

            // 2. Unmet prerequisites
            const registeredCodes = schedule.registeredCourses.map(c => c.courseCode);
            const records = await AcademicRecord.find({ student: student._id, status: "completed" }).populate("course");
            const completedCodes = records.map(r => (r.course as any)?.courseCode).filter(Boolean);

            for (const code of registeredCodes) {
                const course = await Course.findOne({ courseCode: code });
                if (course) {
                    const unmet = (course.prerequisites || []).filter(p => !completedCodes.includes(p));
                    if (unmet.length > 0) {
                        issues.push({
                            type: "PREREQUISITE",
                            course: code,
                            message: `Unmet prerequisites: ${unmet.join(", ")}`
                        });
                    }
                }
            }

            // 3. Unpublished offerings / Capacity problems
            for (const meeting of schedule.meetings) {
                const offering = await CourseOffering.findOne({ term: term._id, isPublished: false }); // Check for ANY unpublished in term? No, check this specific course.
                const specificOffering = await CourseOffering.findOne({ term: term._id, isPublished: true }).populate("course");

                // Simplified: check if the course offering for this meeting is published
                const course = await Course.findOne({ courseCode: meeting.courseCode });
                if (course) {
                    const off = await CourseOffering.findOne({ term: term._id, course: course._id });
                    if (!off || !off.isPublished) {
                        issues.push({
                            type: "UNPUBLISHED",
                            course: meeting.courseCode,
                            message: "Offering is not published"
                        });
                    } else {
                        const slot = off.slots.find(s =>
                            s.day === meeting.day &&
                            s.startTime === meeting.startTime &&
                            s.endTime === meeting.endTime &&
                            s.groupNumber === String(meeting.groupNumber)
                        );
                        if (slot && slot.assignedCount > slot.maxCapacity) {
                            issues.push({
                                type: "CAPACITY",
                                course: meeting.courseCode,
                                message: "Slot capacity exceeded"
                            });
                        }
                    }
                }
            }

            // 4. Timetable clashes
            for (let i = 0; i < schedule.meetings.length; i++) {
                for (let j = i + 1; j < schedule.meetings.length; j++) {
                    const m1 = schedule.meetings[i];
                    const m2 = schedule.meetings[j];
                    if (m1.day === m2.day && m1.startTime < m2.endTime && m2.startTime < m1.endTime) {
                        issues.push({
                            type: "CLASH",
                            course: m1.courseCode,
                            message: `Clash between ${m1.courseCode} and ${m2.courseCode}`
                        });
                    }
                }
            }

            // 5. Credit hours limit (max 12 per StudentSchedule.ts)
            const totalCredits = schedule.registeredCourses.reduce((sum, c) => sum + c.creditHours, 0);
            if (totalCredits > 12) {
                issues.push({
                    type: "CREDITS",
                    course: "ALL",
                    message: `Total credit hours (${totalCredits}) exceed limit (12)`
                });
            }

            res.json({ issues });
        } catch (error) {
            next(error);
        }
    }
);

export default draftScheduleRouter;
