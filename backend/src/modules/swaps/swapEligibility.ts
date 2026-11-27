import { TEACHING_DAYS, type SessionType, type WeekDay } from "../schedules/StudentSchedule.js";
import type { ICourseOfferingSlot, SlotType } from "../offerings/CourseOffering.js";

/** Uppercase, trim, de-duplicate and sort, so two equal sets are always equal arrays. */
export function normaliseCourseCodes(codes: readonly string[]): string[] {
    return [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))].sort();
}

/**
 * Exact set equality between two course-code sets.
 *
 * A whole-schedule swap only works when the destination group teaches precisely
 * the subjects the student is registered for: not a superset (they would gain a
 * subject they never registered for) and not a subset (they would lose one).
 *
 * Both sides are normalised to canonical sets first, which makes the proof
 * simple: if the sizes are equal AND the group contains every code the student
 * has, there is no room left for an extra or a missing subject on either side.
 * That is set equality, so A === B.
 */
export function isExactCourseSetMatch(
    studentCodes: readonly string[],
    groupCodes: readonly string[],
): boolean {
    const student = normaliseCourseCodes(studentCodes);
    const group = normaliseCourseCodes(groupCodes);

    // Different cardinality can never be the same set.
    if (student.length !== group.length) return false;

    // Same cardinality + no missing code => no extra code either.
    const groupSet = new Set(group);
    return student.every((code) => groupSet.has(code));
}

/**
 * Whether a student may complete someone else's open swap request. This one rule
 * decides both what the "open requests" page lists (Req 36) and who is told that
 * a swap has opened (Req 117), so the two can never disagree.
 */
export function canCompleteSwap(input: {
    viewerGroup: string | null;
    viewerCourseCodes: readonly string[];
    requesterGroup: string;
    requesterCourseCodes: readonly string[];
    desiredGroups: readonly string[];
}): boolean {
    const { viewerGroup, viewerCourseCodes, requesterGroup, requesterCourseCodes, desiredGroups } =
        input;
    if (!viewerGroup) return false;
    // The requester was moved into the viewer's group since: there is nothing to exchange.
    if (requesterGroup === viewerGroup) return false;
    // Both must be registered for exactly the same subjects.
    if (!isExactCourseSetMatch(viewerCourseCodes, requesterCourseCodes)) return false;
    // The viewer's group is one the requester asked for.
    return desiredGroups.includes(viewerGroup);
}

/** CourseOffering stores "Lecture" | "Tutorial" | "Lab"; our API uses lowercase. */
const SESSION_TYPE_BY_SLOT_TYPE: Record<SlotType, SessionType> = {
    Lecture: "lecture",
    Tutorial: "tutorial",
    Lab: "lab",
};

export function toSessionType(slotType: SlotType): SessionType {
    return SESSION_TYPE_BY_SLOT_TYPE[slotType];
}

export interface GroupSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: WeekDay;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
    seatsRemaining: number;
}

export interface GroupWeekDay {
    day: WeekDay;
    isDayOff: boolean;
    sessions: GroupSession[];
}

export type SessionCounts = Record<SessionType, number>;

/** One allocated slot resolved against the offering that owns it. */
export function resolveSession(input: {
    courseCode: string;
    courseName: string;
    instructors: readonly string[];
    slot: ICourseOfferingSlot;
}): GroupSession {
    const { courseCode, courseName, instructors, slot } = input;

    return {
        courseCode,
        courseName,
        sessionType: toSessionType(slot.type),
        groupNumber: slot.groupNumber,
        lectureGroupNumber: slot.lectureGroupNumber,
        tutorialNumber: slot.tutorialNumber,
        day: slot.day as WeekDay,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        instructor: instructors[0] ?? null,
        seatsRemaining: Math.max(slot.maxCapacity - slot.assignedCount, 0),
    };
}

/**
 * The group's week, one entry per teaching day with its sessions in time order.
 * Days with no session are flagged so the UI can label them as days off.
 */
export function buildGroupWeek(sessions: readonly GroupSession[]): GroupWeekDay[] {
    const days: WeekDay[] = [...TEACHING_DAYS];
    for (const session of sessions) {
        if (!days.includes(session.day)) days.push(session.day);
    }

    return days.map((day) => {
        const daySessions = sessions
            .filter((session) => session.day === day)
            .sort(
                (a, b) =>
                    a.startTime.localeCompare(b.startTime) ||
                    a.courseCode.localeCompare(b.courseCode),
            );

        return { day, isDayOff: daySessions.length === 0, sessions: daySessions };
    });
}

export function countSessionsByType(sessions: readonly GroupSession[]): SessionCounts {
    const counts: SessionCounts = { lecture: 0, tutorial: 0, lab: 0 };
    for (const session of sessions) counts[session.sessionType] += 1;
    return counts;
}

export interface EligibleGroup {
    studyGroup: string;
    major: string;
    semester: number;
    courseCodes: string[];
    sessionCounts: SessionCounts;
    /** Smallest remaining capacity across the group's slots: the real joining limit. */
    seatsAvailable: number;
    hasSpace: boolean;
    daysOff: WeekDay[];
    week: GroupWeekDay[];
}

export function presentEligibleGroup(input: {
    studyGroup: string;
    major: string;
    semester: number;
    courseCodes: readonly string[];
    sessions: readonly GroupSession[];
}): EligibleGroup {
    const { studyGroup, major, semester, courseCodes, sessions } = input;
    const week = buildGroupWeek(sessions);
    // A student can only move in if every single slot still has a seat.
    const seatsAvailable = Math.min(...sessions.map((session) => session.seatsRemaining));

    return {
        studyGroup,
        major,
        semester,
        courseCodes: normaliseCourseCodes(courseCodes),
        sessionCounts: countSessionsByType(sessions),
        seatsAvailable,
        hasSpace: seatsAvailable > 0,
        daysOff: week.filter((day) => day.isDayOff).map((day) => day.day),
        week,
    };
}
