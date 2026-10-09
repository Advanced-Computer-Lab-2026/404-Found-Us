import { apiRequest } from "./client.ts";
import type { ScheduleTerm } from "./scheduleCourses.ts";
import type { SessionType } from "./schedules.ts";

export interface GroupSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
    seatsRemaining: number;
}

export interface GroupWeekDay {
    day: string;
    isDayOff: boolean;
    sessions: GroupSession[];
}

export interface EligibleGroup {
    studyGroup: string;
    major: string;
    semester: number;
    courseCodes: string[];
    sessionCounts: Record<SessionType, number>;
    seatsAvailable: number;
    hasSpace: boolean;
    daysOff: string[];
    week: GroupWeekDay[];
}

export interface EligibleGroupsResponse {
    term: ScheduleTerm | null;
    currentStudyGroup: string | null;
    registeredCourseCodes: string[];
    groups: EligibleGroup[];
    emptyReason: string | null;
}

export function getEligibleSwapGroups(): Promise<EligibleGroupsResponse> {
    return apiRequest("/swaps/whole-schedule/groups");
}
