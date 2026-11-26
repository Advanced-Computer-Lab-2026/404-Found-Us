import { apiRequest } from "./client.ts";

export type ExitExamStatus = "pending" | "approved" | "rejected";

export interface ExitExamRequest {
    id: string;
    status: ExitExamStatus;
    student: {
        id: string;
        studentId: string;
        fullName: string;
        major: string;
        currentSemester: number | null;
        gpa: number | null;
    };
    advisor: { id: string; fullName: string; email: string };
    course: { id: string; courseCode: string; courseName: string; creditHours: number };
    graduationPlanId: string;
    justification: string;
    eligibilityReason: string;
    responseNote: string | null;
    decidedBy: { id: string; fullName: string; email: string } | null;
    createdAt: string;
    decidedAt: string | null;
    updatedAt: string;
}

/** Req 108: one of the Advisor's 8th-semester students and whether an exit exam can be requested. */
export interface ExitExamEligibility {
    studentId: string;
    fullName: string;
    failedCourses: number;
    canRequest: boolean;
    /** Why the course cannot be placed, or why no request can be made now. */
    reason: string;
    course: { courseCode: string; courseName: string; creditHours: number } | null;
    request: { id: string; status: ExitExamStatus; courseCode: string } | null;
}

export function getExitExamEligibility() {
    return apiRequest<{ items: ExitExamEligibility[] }>("/exit-exam-requests/eligibility");
}

export function requestExitExam(studentId: string, justification: string) {
    return apiRequest<ExitExamRequest>(
        `/exit-exam-requests/students/${encodeURIComponent(studentId)}`,
        { method: "POST", body: { justification } },
    );
}

/** The requesting Advisor withdraws a still-pending request. */
export function withdrawExitExamRequest(requestId: string) {
    return apiRequest<null>(`/exit-exam-requests/${encodeURIComponent(requestId)}`, {
        method: "DELETE",
    });
}

export function listExitExamRequests(status?: ExitExamStatus) {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    return apiRequest<{ items: ExitExamRequest[] }>(`/exit-exam-requests${query}`);
}

export function getExitExamRequest(requestId: string) {
    return apiRequest<ExitExamRequest>(`/exit-exam-requests/${encodeURIComponent(requestId)}`);
}

export function decideExitExamRequest(
    requestId: string,
    decision: "approved" | "rejected",
    responseNote: string,
) {
    return apiRequest<ExitExamRequest>(
        `/exit-exam-requests/${encodeURIComponent(requestId)}/decision`,
        { method: "POST", body: { decision, responseNote } },
    );
}

/** Req 115: an exit-exam request submitted for the signed-in student, with the Coordinator's response. */
export interface MyExitExamRequest {
    id: string;
    status: ExitExamStatus;
    course: { id: string; courseCode: string; courseName: string; creditHours: number };
    advisor: { fullName: string };
    submittedAt: string;
    /** Null while the request is pending. */
    response: { note: string | null; coordinatorName: string | null; decidedAt: string } | null;
}

export function getMyExitExamRequests() {
    return apiRequest<{ items: MyExitExamRequest[] }>("/exit-exam-requests/mine");
}
