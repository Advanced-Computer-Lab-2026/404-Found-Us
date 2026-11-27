import { apiRequest } from "./client.ts";
export const withdrawExtraHoursRequest = (id: string) =>
    apiRequest<{ message: string }>(`/extra-hours/${encodeURIComponent(id)}/withdraw`, {
        method: "POST",
    });

export type ExtraHoursStatus = "Pending" | "Approved" | "Rejected" | "Withdrawn" | "Cancelled";

export interface ExtraHoursCourseLine {
    course: string;
    hours: number;
    isRepeated: boolean;
    pricePerHour: number;
    subtotal: number;
}

export interface ExtraHoursRequest {
    _id?: string;
    id: string;
    status: ExtraHoursStatus;
    term: string;
    courses: ExtraHoursCourseLine[];
    totalHours: number;
    totalCost: number;
    eligibilityChecks: {
        allowance: number;
        totalAfterRequest: number;
        graduatingWithinYear: boolean;
        passed: boolean;
    };
    createdAt: string;
    updatedAt: string;
}

export interface ExtraHoursInput {
    studentId: string;
    termId?: string;
    courses: { courseId: string }[];
}

export interface ExtraHoursOptions {
    bachelorProject?: boolean;
    studentId: string;
    selectedHours: number;
    allowance: number;
    maximum: number;
    graduatingWithinYear: boolean;
    courses: {
        _id: string;
        category?: "core" | "humanities" | null;
        courseCode: string;
        courseName: string;
        creditHours: number;
        status: string;
    }[];
}

export interface DraftExtraHoursRequest {
    canWithdraw?: boolean;
    id: string;
    status: "Pending" | "Approved";
    extraHours: number;
    totalCost: number;
    proposedTotal: number | null;
    settlementStatus: string | null;
    activated: boolean;
    courses: {
        id: string;
        category?: "core" | "humanities" | null;
        courseCode: string;
        courseName: string;
        creditHours: number | null;
        extraHours: number;
    }[];
}

export function getDraftExtraHoursRequest(
    studentId: string,
    termId: string,
): Promise<{ request: DraftExtraHoursRequest | null }> {
    return apiRequest(
        `/extra-hours/draft-status/${encodeURIComponent(studentId)}?termId=${encodeURIComponent(termId)}`,
    );
}

export function getExtraHoursOptions(
    studentId: string,
    termId: string,
): Promise<ExtraHoursOptions> {
    return apiRequest(
        `/extra-hours/options/${encodeURIComponent(studentId)}?termId=${encodeURIComponent(termId)}`,
    );
}

// Populated information returned to the Coordinator.
export interface ExtraHoursPerson {
    _id: string;
    fullName: string;
    email: string;
    student?: {
        studentId?: string;
        major?: string;
        currentSemester?: number;
    };
}

export interface ExtraHoursCourseDetails {
    _id: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
}

export interface ExtraHoursTermDetails {
    _id: string;
    name: string;
    season?: string;
    academicYear?: string;
}

export interface CoordinatorExtraHoursCourse {
    course: ExtraHoursCourseDetails | string;
    hours: number;
    isRepeated: boolean;
    pricePerHour: number;
    subtotal: number;
}

export interface CoordinatorExtraHoursRequest {
    reversal?: {
        kind: string;
        amountCents: number;
        reason: string;
        reversedAt: string;
        actor: string;
    };
    _id: string;
    student: ExtraHoursPerson | string;
    advisor: ExtraHoursPerson | string;
    term: ExtraHoursTermDetails | string;
    courses: CoordinatorExtraHoursCourse[];
    totalHours: number;
    totalCost: number;
    eligibilityChecks: {
        allowance: number;
        totalAfterRequest: number;
        graduatingWithinYear: boolean;
        passed: boolean;
    };
    status: ExtraHoursStatus;
    responseNote?: string;
    decidedAt?: string;
    settlementOption?: string;
    settlementStatus?: string;
    /** "Bachelor Accompanying Courses" when the courses come with the bachelor project. */
    purpose?: string;
    /** When the approved hours and courses became usable, after settlement. */
    activatedAt?: string | null;
    /** Why they could not be activated, when that happened. */
    activationIssue?: string | null;
    createdAt: string;
    updatedAt: string;
}

// Req 86: Filters available to the Coordinator.
export interface ExtraHoursRequestFilters {
    studentId?: string;
    advisorId?: string;
    status?: ExtraHoursStatus | "";
    settlementOption?: string;
    settlementStatus?: string;
}

// Req 87: Coordinator's decision input.
export interface ExtraHoursDecisionInput {
    decision: "Approved" | "Rejected";
    responseNote: string;
}

// Req 83: Advisor submits an extra-hours request.
export function requestExtraHours(input: ExtraHoursInput): Promise<{ request: ExtraHoursRequest }> {
    return apiRequest("/extra-hours", {
        method: "POST",
        body: input,
    });
}

// Req 84: Coordinator views all extra-hours requests.
// Req 85: Coordinator searches requests using Student ID.
// Req 86: Coordinator filters by Advisor, decision,
// settlement option, and settlement status.
export function getExtraHoursRequests(
    filters: ExtraHoursRequestFilters = {},
): Promise<{ requests: CoordinatorExtraHoursRequest[] }> {
    const params = new URLSearchParams();

    if (filters.studentId?.trim()) {
        params.set("studentId", filters.studentId.trim());
    }

    if (filters.advisorId?.trim()) {
        params.set("advisorId", filters.advisorId.trim());
    }

    if (filters.status) {
        params.set("status", filters.status);
    }

    if (filters.settlementOption) {
        params.set("settlementOption", filters.settlementOption);
    }

    if (filters.settlementStatus) {
        params.set("settlementStatus", filters.settlementStatus);
    }

    const query = params.toString();
    const url = query ? `/extra-hours?${query}` : "/extra-hours";

    return apiRequest(url);
}

// Req 84: Coordinator views the complete details of one request.
export function getExtraHoursRequestById(
    id: string,
): Promise<{ request: CoordinatorExtraHoursRequest }> {
    return apiRequest(`/extra-hours/${encodeURIComponent(id)}`);
}

export const reverseExtraHoursRequest = (id: string, reason: string) =>
    apiRequest<{ message: string }>(`/extra-hours/${encodeURIComponent(id)}/reversal`, {
        method: "POST",
        body: { reason, confirm: true },
    });

// Req 87: Coordinator approves or rejects a request with a response note.
export function decideExtraHoursRequest(
    id: string,
    input: ExtraHoursDecisionInput,
): Promise<{
    message: string;
    request: CoordinatorExtraHoursRequest;
}> {
    return apiRequest(`/extra-hours/${encodeURIComponent(id)}/decision`, {
        method: "PATCH",
        body: input,
    });
}

// Req 95: one step in a request's status and decision history.
export interface ExtraHoursHistoryEntry {
    at: string;
    event: string;
    note: string | null;
    /** Who did it; null for steps the system takes on its own. */
    by: { fullName: string; role: string } | null;
}

export interface ExtraHoursHistoryRequest {
    id: string;
    student: { fullName: string; studentId: string | null };
    requestedBy: string | null;
    term: string | null;
    purpose: string;
    totalHours: number;
    totalCost: number;
    courses: {
        courseCode: string;
        courseName: string;
        hours: number;
        pricePerHour?: number;
        subtotal?: number;
    }[];
    status: ExtraHoursStatus;
    settlementStatus: string | null;
    responseNote: string | null;
    submittedAt: string;
    decidedAt: string | null;
    history: ExtraHoursHistoryEntry[];
}

// Req 95: a student gets their own requests; an Advisor or Coordinator names
// the student (university ID) or a single request.
export function getExtraHoursHistory(
    scope: { studentId?: string; requestId?: string } = {},
): Promise<{ requests: ExtraHoursHistoryRequest[] }> {
    const params = new URLSearchParams();
    if (scope.studentId) params.set("studentId", scope.studentId);
    if (scope.requestId) params.set("requestId", scope.requestId);
    const query = params.toString();
    return apiRequest(query ? `/extra-hours/history?${query}` : "/extra-hours/history");
}
