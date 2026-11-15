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

export function requestExitExam(studentId: string, justification: string) {
    return apiRequest<ExitExamRequest>(
        `/exit-exam-requests/students/${encodeURIComponent(studentId)}`,
        { method: "POST", body: { justification } },
    );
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
