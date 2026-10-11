import { apiRequest } from "./client.ts";
import type { ScheduleTerm } from "./scheduleCourses.ts";
import type { SessionType } from "./schedules.ts";

export interface WeekSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor: string | null;
}

export interface GroupSession extends WeekSession {
    seatsRemaining: number;
}

export interface WeekDayOf<T extends WeekSession> {
    day: string;
    isDayOff: boolean;
    sessions: T[];
}

export type GroupWeekDay = WeekDayOf<GroupSession>;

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

/** A student's own timetable as a week grid. */
export interface ScheduleWeek {
    studyGroup: string | null;
    sessionCounts: Record<SessionType, number>;
    daysOff: string[];
    week: WeekDayOf<WeekSession>[];
}

export type SwapRequestStatus = "open" | "completed" | "withdrawn" | "expired";

export interface SwapRequest {
    id: string;
    status: SwapRequestStatus;
    fromGroup: string;
    desiredGroups: string[];
    toGroup: string | null;
    courseCodes: string[];
    createdAt: string;
    closedAt: string | null;
}

/** An open request another student made; the requester stays anonymous. */
export interface AvailableSwapRequest {
    id: string;
    fromGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    createdAt: string;
    schedule: ScheduleWeek;
}

interface StudentSummary {
    fullName: string;
    email: string;
    studentId: string | null;
}

export interface MonitoredSwapRequest extends SwapRequest {
    student: StudentSummary | null;
    completedBy: StudentSummary | null;
}

export interface EligibleGroupsResponse {
    term: ScheduleTerm | null;
    swapDeadline: string | null;
    swapWindowOpen: boolean;
    currentStudyGroup: string | null;
    currentSchedule: ScheduleWeek;
    registeredCourseCodes: string[];
    groups: EligibleGroup[];
    emptyReason: string | null;
    activeRequest: SwapRequest | null;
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

export function getMySwapRequests(): Promise<{ requests: SwapRequest[] }> {
    return apiRequest("/swaps/whole-schedule/requests/mine");
}

export function withdrawSwapRequest(id: string): Promise<{ request: SwapRequest }> {
    return apiRequest(`/swaps/whole-schedule/requests/${id}/withdraw`, { method: "POST" });
}

export function getAvailableSwapRequests(): Promise<{
    currentStudyGroup: string | null;
    requests: AvailableSwapRequest[];
}> {
    return apiRequest("/swaps/whole-schedule/requests/available");
}

export function completeSwapRequest(
    id: string,
): Promise<{ request: SwapRequest; newStudyGroup: string }> {
    return apiRequest(`/swaps/whole-schedule/requests/${id}/complete`, { method: "POST" });
}

/** Coordinator monitoring only: there is no approve or reject. */
export function getSwapRequests(): Promise<{ requests: MonitoredSwapRequest[] }> {
    return apiRequest("/swaps/whole-schedule/requests");
}
