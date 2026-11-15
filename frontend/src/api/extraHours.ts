
import { apiRequest } from "./client.ts";

export type ExtraHoursStatus =
    | "Pending"
    | "Approved"
    | "Rejected"
    | "Withdrawn"
    | "Cancelled";

export type ExtraHoursRequestType =
    | "regular"
    | "bachelor_project_companions";

export interface ExtraHoursCourseLine {
    course: string;
    hours: number;
    isRepeated: boolean;
    pricePerHour: number;
    subtotal: number;
}

export interface ExtraHoursRequest {
    id: string;
    requestType: ExtraHoursRequestType;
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
    requestType: ExtraHoursRequestType;
    courses: { courseId: string }[];
}

export interface ExtraHoursOptions {
    studentId: string;
    requestType: ExtraHoursRequestType;
    selectedHours: number;
    allowance: number;
    maximum: number;
    graduatingWithinYear: boolean;
    courses: {
        _id: string;
        courseCode: string;
        courseName: string;
        creditHours: number;
        status: string;
    }[];
}

export interface DraftExtraHoursRequest {
    id: string;
    requestType: ExtraHoursRequestType;
    status: "Pending" | "Approved";
    extraHours: number;
    totalCost: number;
    proposedTotal: number | null;
    settlementStatus: string | null;
    activated: boolean;
    courses: {
        id: string;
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
    requestType: ExtraHoursRequestType = "regular",
): Promise<ExtraHoursOptions> {
    const params = new URLSearchParams({
        termId,
        requestType,
    });

    return apiRequest(
        `/extra-hours/options/${encodeURIComponent(studentId)}?${params.toString()}`,
    );
}

// Populated information returned to the Coordinator.
export interface ExtraHoursPerson {
    _id: string;
    fullName: string;
    email: string;
    student?: {
        studentId?: string;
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
    requestType: ExtraHoursRequestType;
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

export const EXTRA_HOURS_STATUS_BADGES: Record<
    ExtraHoursStatus,
    { color: string; label: string }
> = {
    Pending: { color: "orange", label: "Pending" },
    Approved: { color: "green", label: "Approved" },
    Rejected: { color: "red", label: "Rejected" },
    Withdrawn: { color: "gray", label: "Withdrawn" },
    Cancelled: { color: "gray", label: "Cancelled" },
};

// Req 83 / Req 60: Advisor submits an extra-hours request.
export function requestExtraHours(
    input: ExtraHoursInput,
): Promise<{ request: ExtraHoursRequest }> {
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

export const reverseExtraHoursRequest = (
    id: string,
    reason: string,
) =>
    apiRequest<{ message: string }>(
        `/extra-hours/${encodeURIComponent(id)}/reversal`,
        {
            method: "POST",
            body: { reason, confirm: true },
        },
    );

// Req 87: Coordinator approves or rejects a request with a response note.
export function decideExtraHoursRequest(
    id: string,
    input: ExtraHoursDecisionInput,
): Promise<{
    message: string;
    request: CoordinatorExtraHoursRequest;
}> {
    return apiRequest(
        `/extra-hours/${encodeURIComponent(id)}/decision`,
        {
            method: "PATCH",
            body: input,
        },
    );
}
