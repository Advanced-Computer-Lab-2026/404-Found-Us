import { apiRequest } from "./client.ts";
import type { ScheduleTerm } from "./scheduleCourses.ts";
import type { ScheduleMeeting, SessionType } from "./schedules.ts";

export interface GroupSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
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
    status: "Open";
    fromGroup: string;
    toGroup: string;
    desiredGroups: string[];
    fromTutorialNumber?: number;
    desiredTutorialNumbers?: number[];
    courseCodes: string[];
    createdAt: string;
}

export interface StaffSwapRequest extends Omit<SwapRequest, "status"> {
    /** Req 38's labels; an open request past the swap deadline is Expired. */
    status: "Open" | "Completed" | "Withdrawn" | "Expired";
    student: {
        fullName: string;
        email: string;
        studentId: string | null;
    } | null;
    completedAt?: string | null;
    /** The student who completed the swap and moved into the requester's group. */
    completedBy?: { fullName: string; studentId: string | null } | null;
}

export interface OpenSwapRequest {
    id: string;
    currentGroup: string;
    desiredGroups: string[];
    schedule: {
        meetings: (Omit<ScheduleMeeting, "groupNumber"> & { groupNumber: string | number })[];
    };
    createdAt: string;
}

export interface CompleteSwapResponse {
    message: string;
    fromGroup: string;
    toGroup: string;
    requestId: string;
}

export interface MySwapRequest {
    id: string;
    status: "Open" | "Completed" | "Withdrawn" | "Expired";
    internalStatus: "open" | "approved" | "rejected" | "completed" | "withdrawn" | "expired";
    /** Another student's request that this student completed. */
    completedByMe: boolean;
    /** null on an older swap that did not record it. */
    originalGroup: string | null;
    /** The group the student ended up in, once completed. */
    movedTo: string | null;
    currentGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    schedule: {
        studyGroup: string;
        registeredCourses: {
            courseCode: string;
            courseName: string;
            creditHours: number;
        }[];
        meetings: ScheduleMeeting[];
    } | null;
    term: {
        id: string;
        name: string;
        academicYear: string;
        season: string;
        swapDeadline: string | null;
    } | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface WithdrawSwapRequestResponse {
    message: string;
    request: {
        id: string;
        status: "Withdrawn";
        internalStatus: "withdrawn";
        fromGroup: string;
        desiredGroups: string[];
        withdrawnAt: string;
    };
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

/** Req 122: the open requests, or with scope "all" every request in any status. */
export function getSwapRequests(scope?: "all"): Promise<{ requests: StaffSwapRequest[] }> {
    return apiRequest(`/swaps/whole-schedule/requests${scope ? `?scope=${scope}` : ""}`);
}

export function getOpenSwapRequests(): Promise<{ requests: OpenSwapRequest[] }> {
    return apiRequest("/swaps/whole-schedule/open-requests");
}

export function completeScheduleSwap(requestId: string): Promise<CompleteSwapResponse> {
    return apiRequest(`/swaps/whole-schedule/requests/${encodeURIComponent(requestId)}/complete`, {
        method: "POST",
    });
}

export function getMySwapRequests(): Promise<{ requests: MySwapRequest[] }> {
    return apiRequest("/swaps/whole-schedule/my-requests");
}

export function withdrawScheduleSwapRequest(
    requestId: string,
): Promise<WithdrawSwapRequestResponse> {
    return apiRequest(`/swaps/whole-schedule/requests/${encodeURIComponent(requestId)}/withdraw`, {
        method: "POST",
    });
}

// Req 122: one normal student's swaps in any status, for the Coordinator.
export interface StudentSwapDetail {
    id: string;
    status: "Open" | "Completed" | "Withdrawn" | "Expired";
    role: string;
    term: string | null;
    fromGroup: string;
    desiredGroups: string[];
    courseCodes: string[];
    otherStudent: { fullName: string; studentId: string | null } | null;
    createdAt: string;
    completedAt: string | null;
    withdrawnAt: string | null;
}

export function getStudentSwapDetails(
    studentId: string,
): Promise<{ requests: StudentSwapDetail[] }> {
    return apiRequest(`/swaps/whole-schedule/students/${encodeURIComponent(studentId)}/requests`);
}
