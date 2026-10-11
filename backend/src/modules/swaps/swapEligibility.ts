import {
    TEACHING_DAYS,
    type IScheduleMeeting,
    type SessionType,
    type WeekDay,
} from "../schedules/StudentSchedule.js";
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
 * The destination group covers every subject the student is registered for.
 * Extra language or physics slots on the template do not drop the group, as
 * long as none of the student's own courses are missing.
 */
export function groupCoversRegisteredCourses(
    studentCodes: readonly string[],
    groupCodes: readonly string[],
): boolean {
    const student = normaliseCourseCodes(studentCodes);
    if (student.length === 0) return false;
    const groupSet = new Set(normaliseCourseCodes(groupCodes));
    return student.every((code) => groupSet.has(code));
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

/** One timetabled session, as shown in any weekly grid. */
export interface WeekSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string;
    day: WeekDay;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
}

export interface GroupSession extends WeekSession {
    seatsRemaining: number;
}

export interface WeekDayOf<T extends WeekSession> {
    day: WeekDay;
    isDayOff: boolean;
    sessions: T[];
}

export type GroupWeekDay = WeekDayOf<GroupSession>;
export type ScheduleWeekDay = WeekDayOf<WeekSession>;

export type SessionCounts = Record<SessionType, number>;

/**
 * Offerings list the lecturer first and the teaching assistant second, so
 * tutorials and labs go to the assistant when there is one.
 */
export function instructorForSession(
    instructors: readonly string[],
    sessionType: SessionType,
): string | null {
    if (sessionType === "lecture") return instructors[0] ?? null;
    return instructors[1] ?? instructors[0] ?? null;
}

/** One allocated slot resolved against the offering that owns it. */
export function resolveSession(input: {
    courseCode: string;
    courseName: string;
    instructors: readonly string[];
    slot: ICourseOfferingSlot;
}): GroupSession {
    const { courseCode, courseName, instructors, slot } = input;
    const sessionType = toSessionType(slot.type);

    return {
        courseCode,
        courseName,
        sessionType,
        groupNumber: slot.groupNumber,
        day: slot.day as WeekDay,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        instructor: instructorForSession(instructors, sessionType),
        seatsRemaining: Math.max(slot.maxCapacity - slot.assignedCount, 0),
    };
}

/** A student's assigned meetings in the same shape as a group's sessions. */
export function meetingsToSessions(meetings: readonly IScheduleMeeting[]): WeekSession[] {
    return meetings.map((meeting) => ({
        courseCode: meeting.courseCode,
        courseName: meeting.courseName,
        sessionType: meeting.sessionType,
        groupNumber: String(meeting.groupNumber),
        day: meeting.day,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        location: meeting.location,
        instructor: meeting.instructor ?? null,
    }));
}

/**
 * The group's week, one entry per teaching day with its sessions in time order.
 * Days with no session are flagged so the UI can label them as days off.
 */
export function buildGroupWeek<T extends WeekSession>(sessions: readonly T[]): WeekDayOf<T>[] {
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

export function countSessionsByType(sessions: readonly WeekSession[]): SessionCounts {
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
