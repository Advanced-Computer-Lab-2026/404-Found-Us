import { apiRequest } from "./client.ts";

export type RemovalStatus = "Pending" | "Approved" | "Rejected";

export interface RemovalRequestRow {
    id: string;
    studentId?: string;
    courseCode?: string;
    advisorId?: string;
    advisor?: string;
    advisorEmail?: string;
    status: RemovalStatus;
    submissionDate: string;
}

export interface RemovalFilters {
    search?: string;
    status?: string;
    advisorId?: string;
    from?: string;
    to?: string;
}

export interface RemovalRequestDetails {
    id: string;
    status: RemovalStatus;
    reason: string;
    explanation: string | null;
    otherReason: string | null;
    submissionDate: string;
    student: { fullName: string; email: string; studentId: string | null } | null;
    advisor: { id: string; fullName: string; email: string } | null;
    course: { code: string; name: string | null } | null;
    responseNote?: string | null;
    respondedAt?: string | null;
}

export const REMOVAL_STATUS_BADGES: Record<RemovalStatus, { color: string; label: string }> = {
    Pending: { color: "orange", label: "Pending" },
    Approved: { color: "green", label: "Approved" },
    Rejected: { color: "red", label: "Rejected" },
};

export const REASON_LABELS: Record<string, string> = {
    FIRST_MAKEUP_ELIGIBILITY: "First makeup eligibility",
    SECOND_MAKEUP_ELIGIBILITY: "Second makeup eligibility",
    CREDIT_HOUR_DEFERRAL: "Credit-hour deferral (over 157 hours)",
    RESTRICTED_COURSE_PAIR: "Restricted course pair",
    OTHER: "Other",
};

export function fetchRemovalRequests(filters: RemovalFilters = {}): Promise<RemovalRequestRow[]> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        const trimmed = typeof value === "string" ? value.trim() : "";
        if (trimmed) params.set(key, trimmed);
    }
    const query = params.toString();
    return apiRequest(`/removal-requests${query ? `?${query}` : ""}`);
}

export function getRemovalRequest(id: string): Promise<{ request: RemovalRequestDetails }> {
    return apiRequest(`/removal-requests/${encodeURIComponent(id)}`);
}
// Req 69: approve or reject a Pending request; the note is optional.
export function decideRemovalRequest(
    id: string,
    decision: "approve" | "reject",
    input: { message?: string },
): Promise<{ request: { id: string; status: RemovalStatus; responseNote: string | null; respondedAt: string } }> {
    return apiRequest(`/removal-requests/${encodeURIComponent(id)}/${decision}`, {
        method: "PATCH",
        body: input,
    });
}