import type { ClientSession, Types } from "mongoose";
import { CourseOffering, type ICourseOfferingSlot } from "../offerings/CourseOffering.js";
import "../courses/Course.js";
import type { CourseDocument } from "../courses/Course.js";
import "../users/User.js";
import type { UserDocument } from "../users/User.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { registeredCourses } from "../schedules/courseRegistration.js";
import type { StudentScheduleDocument } from "../schedules/StudentSchedule.js";
import { normaliseCourseCodes, resolveSession, type GroupSession } from "./swapEligibility.js";

/** A standard group with its allocated slots resolved into real sessions. */
export interface GroupCandidate {
    id: string;
    studyGroup: string;
    major: string;
    semester: number;
    courseCodes: string[];
    sessions: GroupSession[];
    /**
     * False when the group's timetable is not fully usable: an allocated slot no
     * longer exists, its offering is missing, or the offering is unpublished.
     * These are the "partial" groups the swap viewer must exclude.
     */
    isComplete: boolean;
}

interface ResolvedOffering {
    courseCode: string;
    courseName: string;
    instructors: string[];
    isPublished: boolean;
    belongsToTerm: boolean;
    slotsById: Map<string, ICourseOfferingSlot>;
}

/**
 * Standard schedule groups for one term, with allocated courses resolved
 * through their CourseOfferings and timetable sessions resolved independently.
 *
 * The join has to happen here rather than in a single MongoDB filter: a group's
 * course set lives in CourseOffering.course, one hop away from the group's own
 * allocatedSlots, so set equality cannot be expressed as a plain query
 * predicate. This runs as three queries regardless of how many groups exist.
 */
export async function loadStandardGroups(
    termId: Types.ObjectId,
    session: ClientSession | null = null,
): Promise<GroupCandidate[]> {
    // 1. Every published standard group in the student's exact term. Anything that is not a
    //    StandardSchedule document (custom or irregular timetables) is excluded
    //    by construction, because only standard groups are stored here.
    const groups = await StandardSchedule.find({ term: termId, isPublished: true })
        .sort({ major: 1, semester: 1, studyGroup: 1 })
        .session(session);

    const offeringIds = [
        ...new Set(
            groups.flatMap((group) =>
                group.allocatedSlots.map((slot) => slot.offeringId.toString()),
            ),
        ),
    ];

    if (offeringIds.length === 0) return [];

    // 2. Resolve the offerings in one round trip, with the course and assigned
    //    instructors populated so we can read courseCode, courseName, and fullName.
    const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
        .session(session)
        .populate<{ course: CourseDocument | null }>("course")
        .populate<{ assignedInstructors: (UserDocument | string)[] }>({
            path: "assignedInstructors",
            select: "fullName",
        });

    // 3. Index offerings and their slots for O(1) lookup while walking the groups.
    const offeringsById = new Map<string, ResolvedOffering>();
    for (const offering of offerings) {
        if (!offering.course) continue;

        const instructors = (offering.assignedInstructors ?? [])
            .map((inst) =>
                typeof inst === "string"
                    ? inst
                    : inst && typeof inst === "object" && "fullName" in inst
                      ? inst.fullName
                      : String(inst),
            )
            .filter(Boolean);

        offeringsById.set(offering._id.toString(), {
            courseCode: offering.course.courseCode,
            courseName: offering.course.courseName,
            instructors,
            isPublished: offering.isPublished,
            belongsToTerm: offering.term.toString() === termId.toString(),
            slotsById: new Map(offering.slots.map((slot) => [slot.id.toString(), slot])),
        });
    }

    return groups.map((group) => {
        const sessions: GroupSession[] = [];
        const courseCodes: string[] = [];
        let isComplete = group.allocatedSlots.length > 0;

        for (const allocated of group.allocatedSlots) {
            const offering = offeringsById.get(allocated.offeringId.toString());
            if (offering) courseCodes.push(offering.courseCode);
            const slot = offering?.slotsById.get(allocated.slotId.toString());

            if (!offering || !slot || !offering.isPublished || !offering.belongsToTerm) {
                isComplete = false;
                continue;
            }

            sessions.push(
                resolveSession({
                    courseCode: offering.courseCode,
                    courseName: offering.courseName,
                    instructors: offering.instructors,
                    slot,
                }),
            );
        }

        return {
            id: group._id.toString(),
            studyGroup: group.studyGroup,
            major: group.major,
            semester: group.semester,
            courseCodes: normaliseCourseCodes(courseCodes),
            sessions,
            isComplete,
        };
    });
}

/** The schedule a student would give away in a swap. */
export interface SwapSchedule {
    /** null for a student without a template, whose saved schedule is all there is. */
    templateId: string | null;
    studyGroup: string;
    courseCodes: string[];
    meetings: {
        courseCode: string;
        courseName: string;
        sessionType: string;
        groupNumber: string | number;
        day: string;
        startTime: string;
        endTime: string;
        location: string;
        instructor: string | null;
    }[];
}

/**
 * Req 30: an assigned student's processed schedule is their group's published
 * template; what is saved with the student may be empty or out of date. Returns
 * null when there is no usable schedule to swap.
 */
export function resolveSwapSchedule(
    student: UserDocument,
    saved: StudentScheduleDocument,
    groups: readonly GroupCandidate[],
): SwapSchedule | null {
    const templateId = student.student?.assignedScheduleId?.toString() ?? null;
    const group = templateId ? groups.find(({ id }) => id === templateId) : undefined;
    if (templateId && !group?.isComplete) return null;

    const studyGroup = group ? group.studyGroup : saved.studyGroup;
    const courseCodes = group
        ? group.courseCodes
        : normaliseCourseCodes(registeredCourses(saved).map((course) => course.courseCode));
    // Without courses, any two students would seem to have the same subjects.
    if (!studyGroup || courseCodes.length === 0) return null;

    return {
        templateId,
        studyGroup,
        courseCodes,
        meetings: (group ? group.sessions : saved.meetings).map((meeting) => ({
            courseCode: meeting.courseCode,
            courseName: meeting.courseName,
            sessionType: meeting.sessionType,
            groupNumber: meeting.groupNumber,
            day: meeting.day,
            startTime: meeting.startTime,
            endTime: meeting.endTime,
            location: meeting.location,
            instructor: meeting.instructor ?? null,
        })),
    };
}
