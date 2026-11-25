import { apiRequest } from "./client.ts";
import type { SessionType } from "./schedules.ts";

export interface ScheduleTerm {
    id: string;
    name: string;
    academicYear: string;
    season: string;
}

export interface RegisteredCourse {
    courseCode: string;
    courseName: string;
    creditHours: number | null;
    sessionCounts: Record<SessionType, number>;
    sessions: Record<SessionType, CourseSession[]>;
}

export interface RegisteredCourses {
    term: ScheduleTerm;
    kind: "standard" | "advising";
    status: "draft" | "ready_for_review" | "processed";
    courses: RegisteredCourse[];
    totalCourses: number;
    totalRegisteredCreditHours: number;
    creditHoursComplete: boolean;
}

export interface CourseSession {
    sessionType: SessionType;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
}

export function getRegisteredCourses(): Promise<RegisteredCourses> {
    return apiRequest("/schedulecourses/registered");
}
