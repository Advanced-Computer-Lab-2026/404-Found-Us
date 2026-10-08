import {
    SESSION_TYPES,
    type IScheduleMeeting,
    type IStudentSchedule,
    type SessionType,
} from "./StudentSchedule.js";

export type SessionCounts = Record<SessionType, number>;

export interface RegisteredCourseSummary {
    courseCode: string;
    courseName: string;
    creditHours: number | null;
    sessionCounts: SessionCounts;
}

export interface CourseSessionDetail {
    sessionType: SessionType;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
}

export type CourseSessionsByType = Record<SessionType, CourseSessionDetail[]>;

type SchedulePart = Pick<IStudentSchedule, "registeredCourses" | "requiredSessions" | "meetings">;

function emptyCounts(): SessionCounts {
    return { lecture: 0, tutorial: 0, lab: 0 };
}

/**
 * Registered courses for a term, newest schema first. `registeredCourses` carries
 * the credit hours; schedules written before that field existed still list their
 * courses here (with a null credit figure) by falling back to the required
 * sessions and then the assigned meetings.
 */
export function registeredCourses(schedule: SchedulePart): RegisteredCourseSummary[] {
    const byCode = new Map<string, RegisteredCourseSummary>();

    function upsert(courseCode: string, courseName: string, creditHours: number | null) {
        const existing = byCode.get(courseCode);
        if (existing) {
            if (existing.creditHours === null && creditHours !== null) {
                existing.creditHours = creditHours;
            }
            return existing;
        }

        const created: RegisteredCourseSummary = {
            courseCode,
            courseName,
            creditHours,
            sessionCounts: emptyCounts(),
        };
        byCode.set(courseCode, created);
        return created;
    }

    for (const course of schedule.registeredCourses) {
        upsert(course.courseCode, course.courseName, course.creditHours);
    }
    for (const required of schedule.requiredSessions) {
        upsert(required.courseCode, required.courseName, null);
    }
    for (const meeting of schedule.meetings) {
        const course = upsert(meeting.courseCode, meeting.courseName, null);
        course.sessionCounts[meeting.sessionType] += 1;
    }

    return [...byCode.values()];
}

export function totalRegisteredCreditHours(courses: RegisteredCourseSummary[]): number {
    return courses.reduce((total, course) => total + (course.creditHours ?? 0), 0);
}

function toDetail(meeting: IScheduleMeeting): CourseSessionDetail {
    return {
        sessionType: meeting.sessionType,
        groupNumber: meeting.groupNumber,
        day: meeting.day,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        location: meeting.location,
        instructor: meeting.instructor ?? null,
    };
}

/** Assigned sessions for one course, split into lecture / tutorial / lab. */
export function courseSessionsByType(
    schedule: Pick<IStudentSchedule, "meetings">,
    courseCode: string,
): CourseSessionsByType {
    const grouped = { lecture: [], tutorial: [], lab: [] } as CourseSessionsByType;

    for (const meeting of schedule.meetings) {
        if (meeting.courseCode !== courseCode) continue;
        grouped[meeting.sessionType].push(toDetail(meeting));
    }

    for (const sessionType of SESSION_TYPES) {
        grouped[sessionType].sort(
            (a, b) => a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime),
        );
    }

    return grouped;
}

export function findRegisteredCourse(
    schedule: SchedulePart,
    courseCode: string,
): RegisteredCourseSummary | undefined {
    const wanted = courseCode.trim().toUpperCase();
    return registeredCourses(schedule).find((course) => course.courseCode.toUpperCase() === wanted);
}
