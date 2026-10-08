import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import {
    isExactCourseSetMatch,
    normaliseCourseCodes,
    presentEligibleGroup,
} from "./swapEligibility.js";
import { loadStandardGroups } from "./swapQueries.js";

export const swapRouter = Router();

/**
 * GET /api/swaps/whole-schedule/groups
 *
 * Destination groups a normal student could move their whole schedule into.
 * A group qualifies only when all of these hold:
 *   1. it belongs to the exact term the student is enrolled in,
 *   2. it is an active standard group with a complete, published timetable,
 *   3. its course-code set exactly equals the student's registered set,
 *   4. it is not the group the student already sits with.
 */
swapRouter.get("/whole-schedule/groups", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;

        // Whole-schedule swaps move a student between shared standard groups,
        // which only normal students follow; advising schedules are bespoke.
        if (viewer.role !== "Normal Student" || !viewer.student) {
            res.status(403).json({
                error: "Only normal students can request a whole-schedule swap",
            });
            return;
        }

        const schedule = await StudentSchedule.findOne({
            studentId: viewer._id,
            kind: "standard",
            status: "processed",
        });

        if (!schedule) {
            res.status(404).json({
                error: "You need a processed schedule before you can swap groups",
            });
            return;
        }

        const term = await AcademicTerm.findById(schedule.termId);
        const studentCourseCodes = normaliseCourseCodes(
            registeredCourses(schedule).map((course) => course.courseCode),
        );

        const payload = {
            term: term
                ? {
                      id: term._id,
                      name: term.name,
                      academicYear: term.academicYear,
                      season: term.season,
                  }
                : null,
            currentStudyGroup: schedule.studyGroup ?? null,
            registeredCourseCodes: studentCourseCodes,
        };

        if (studentCourseCodes.length === 0) {
            res.json({
                ...payload,
                groups: [],
                emptyReason: "We could not find any registered courses on your schedule.",
            });
            return;
        }

        // Rule 1 and 2: same term, and only groups whose timetable fully resolves.
        const candidates = await loadStandardGroups(schedule.termId);

        const eligible = candidates
            .filter((group) => {
                if (!group.isComplete) return false;

                // Rule 4: you cannot swap into the group you are already in.
                if (schedule.studyGroup && group.studyGroup === schedule.studyGroup) return false;

                // Rule 3: the crucial one. No extra subjects, none missing.
                return isExactCourseSetMatch(studentCourseCodes, group.courseCodes);
            })
            .map(presentEligibleGroup);

        res.json({
            ...payload,
            groups: eligible,
            emptyReason:
                eligible.length === 0
                    ? "No standard group this term is registered for exactly your set of courses."
                    : null,
        });
    } catch (error) {
        next(error);
    }
});
