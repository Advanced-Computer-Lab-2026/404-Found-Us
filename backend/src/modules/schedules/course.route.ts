import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.js";
import { pathParam, validate } from "../../middleware/validate.js";
import {
    courseSessionsByType,
    findRegisteredCourse,
    registeredCourses,
    totalRegisteredCreditHours,
} from "./courseRegistration.js";
import { loadOwnVisibleSchedule } from "./scheduleQueries.js";
import { applyAssignedStandardSchedule } from "./applyAssignedStandardSchedule.js";

export const courseScheduleRouter = Router();

const courseParamsSchema = z.object({
    courseId: z.string().trim().min(1).max(40),
});

function presentTerm(term: { _id: unknown; name: string; academicYear: string; season: string }) {
    return {
        id: term._id,
        name: term.name,
        academicYear: term.academicYear,
        season: term.season,
    };
}

/**
 * GET /api/courses/registered
 * The signed-in student's registered courses for the current term, with the
 * credit hours and assigned sessions per course and the total registered credit hours.
 */
courseScheduleRouter.get("/registered", requireAuth, async (req, res, next) => {
    try {
        const lookup = await loadOwnVisibleSchedule(req.user!);
        if (!lookup.ok) {
            res.status(lookup.status).json({ error: lookup.error });
            return;
        }

        await applyAssignedStandardSchedule(lookup.schedule, req.user!, lookup.term);
        const courses = registeredCourses(lookup.schedule);

        res.json({
            term: presentTerm(lookup.term),
            kind: lookup.schedule.kind,
            status: lookup.schedule.status,
            courses: courses.map((course) => ({
                ...course,
                sessions: courseSessionsByType(lookup.schedule, course.courseCode),
            })),
            totalCourses: courses.length,
            totalRegisteredCreditHours: totalRegisteredCreditHours(courses),
            // False when a course predates the creditHours field, so the UI can
            // flag the total as incomplete instead of quietly under-reporting.
            creditHoursComplete: courses.every((course) => course.creditHours !== null),
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/courses/registered/:courseId/sessions
 * The student's assigned sessions for one registered course, categorised into
 * lecture / tutorial / lab with time, location and instructor.
 */
courseScheduleRouter.get(
    "/registered/:courseId/sessions",
    requireAuth,
    validate({ params: courseParamsSchema }),
    async (req, res, next) => {
        try {
            const lookup = await loadOwnVisibleSchedule(req.user!);
            if (!lookup.ok) {
                res.status(lookup.status).json({ error: lookup.error });
                return;
            }

            await applyAssignedStandardSchedule(lookup.schedule, req.user!, lookup.term);
            const courseId = pathParam(req.params, "courseId");
            const course = findRegisteredCourse(lookup.schedule, courseId);
            if (!course) {
                res.status(404).json({ error: "You are not registered for this course" });
                return;
            }

            const sessions = courseSessionsByType(lookup.schedule, course.courseCode);

            res.json({
                term: presentTerm(lookup.term),
                course: {
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    creditHours: course.creditHours,
                },
                sessions,
                totalSessions:
                    sessions.lecture.length + sessions.tutorial.length + sessions.lab.length,
            });
        } catch (error) {
            next(error);
        }
    },
);
