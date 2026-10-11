import type { Types } from "mongoose";
import { Course } from "../modules/courses/Course.js";
import {
    StudentSchedule,
    type IRequiredSession,
    type IScheduleMeeting,
} from "../modules/schedules/StudentSchedule.js";
import { groupCoversRegisteredCourses, normaliseCourseCodes } from "../modules/swaps/swapEligibility.js";
import { loadStandardGroups } from "../modules/swaps/swapQueries.js";

/** Meeting group numbers are numeric; template groups may be "4" or "G4". */
function meetingGroupNumber(groupNumber: string): number {
    const digits = Number.parseInt(groupNumber.replace(/\D/g, ""), 10);
    return Number.isFinite(digits) && digits > 0 ? digits : 1;
}

/**
 * Gives a normal student a processed standard schedule taken from a published
 * StandardSchedule template, so they can be the other side of a whole-schedule
 * swap. Only the slots of the registered courses are copied, which keeps the
 * student's subject set identical to their swap partner's.
 *
 * Returns the study group used, or null when no published, complete group in
 * the term covers the courses.
 */
export async function seedSwapPartnerSchedule(input: {
    studentId: Types.ObjectId;
    termId: Types.ObjectId;
    courseCodes: string[];
    /** Tried in order; otherwise the first eligible group is used. */
    preferredGroups?: string[];
    /** Never pick this group (the partner's own group). */
    excludeGroup?: string;
}): Promise<string | null> {
    const courseCodes = normaliseCourseCodes(input.courseCodes);
    const candidates = (await loadStandardGroups(input.termId)).filter(
        (group) =>
            group.isComplete &&
            group.studyGroup !== input.excludeGroup &&
            groupCoversRegisteredCourses(courseCodes, group.courseCodes),
    );

    const preferred = input.preferredGroups ?? [];
    const group =
        preferred
            .map((studyGroup) => candidates.find((item) => item.studyGroup === studyGroup))
            .find(Boolean) ?? candidates[0];
    if (!group) return null;

    const wanted = new Set(courseCodes);
    const meetings: IScheduleMeeting[] = group.sessions
        .filter((session) => wanted.has(session.courseCode.toUpperCase()))
        .map((session) => ({
            courseCode: session.courseCode,
            courseName: session.courseName,
            sessionType: session.sessionType,
            groupNumber: meetingGroupNumber(session.groupNumber),
            day: session.day,
            startTime: session.startTime,
            endTime: session.endTime,
            location: session.location,
            ...(session.instructor ? { instructor: session.instructor } : {}),
        }));

    const required = new Map<string, IRequiredSession>();
    for (const meeting of meetings) {
        const key = `${meeting.courseCode}:${meeting.sessionType}`;
        const existing = required.get(key);
        if (existing) existing.slotCount += 1;
        else {
            required.set(key, {
                courseCode: meeting.courseCode,
                courseName: meeting.courseName,
                sessionType: meeting.sessionType,
                slotCount: 1,
            });
        }
    }

    // Normalised codes are uppercased; look courses up by their stored spelling.
    const courses = await Course.find({ courseCode: { $in: input.courseCodes } });

    await StudentSchedule.findOneAndUpdate(
        { studentId: input.studentId, termId: input.termId },
        {
            studentId: input.studentId,
            termId: input.termId,
            kind: "standard",
            status: "processed",
            studyGroup: group.studyGroup,
            blockingIssues: [],
            registeredCourses: courses.map((course) => ({
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
            })),
            requiredSessions: [...required.values()],
            meetings,
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
    );

    return group.studyGroup;
}
