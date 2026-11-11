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

export interface SwapRequest {
    id: string;
    status: "pending" | "approved" | "rejected" | "completed" | "withdrawn" | "expired";
    fromGroup: string;
    toGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    createdAt: string;
}

export interface StaffSwapRequest extends SwapRequest {
    student: {
        fullName: string;
        email: string;
        studentId: string | null;
    } | null;
}

export interface EligibleGroupsResponse {
    term: (ScheduleTerm & { swapDeadline?: string | null }) | null;
    swapDeadline: string | null;
    swapDeadlinePassed: boolean;
    currentStudyGroup: string | null;
    registeredCourseCodes: string[];
    groups: EligibleGroup[];
    emptyReason: string | null;
    pendingRequest: SwapRequest | null;
}

export function getEligibleSwapGroups(): Promise<EligibleGroupsResponse> {
    return apiRequest("/swaps/whole-schedule/groups");
}

export function requestScheduleSwap(desiredGroups: string[]): Promise<{ request: SwapRequest }> {
    return apiRequest("/swaps/whole-schedule/requests", {
        method: "POST",
        body: { desiredGroups },
    });
}

export function getSwapRequests(): Promise<{ requests: StaffSwapRequest[] }> {
    return apiRequest("/swaps/whole-schedule/requests");
}
