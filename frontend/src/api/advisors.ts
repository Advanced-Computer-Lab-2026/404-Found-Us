import { apiRequest } from "./client.ts";

export interface AssignedAdvisor {
    id: string;
    fullName: string;
    email: string;
}

export interface AdvisingStudent {
    studentId: string;
    fullName: string;
    email: string;
    assignedAdvisor: AssignedAdvisor | null;
    workflowStatus: string;
    blockingStep: string;
    lastUpdated: string;
}

export interface AdvisingStudentDetails extends AdvisingStudent {
    major: "CS" | "DMET";
    currentSemester: number;
    academicStanding: "Good Academic Standing" | "Probation";
    advisingReasons: string[];
}

export interface AdvisingStudentFilters {
    search?: string;
    advisor?: string;
    major?: "CS" | "DMET";
    advisingReason?: string;
    scheduleStatus?: string;
    pendingRequestType?: string;
}

export function getAdvisingStudents(
    filters: AdvisingStudentFilters = {},
): Promise<AdvisingStudent[]> {
    const params = new URLSearchParams();

    if (filters.search) {
        params.set("search", filters.search);
    }

    if (filters.advisor) {
        params.set("advisor", filters.advisor);
    }

    if (filters.major) {
        params.set("major", filters.major);
    }

    if (filters.advisingReason) {
        params.set("advisingReason", filters.advisingReason);
    }

    if (filters.scheduleStatus) {
        params.set("scheduleStatus", filters.scheduleStatus);
    }

    if (filters.pendingRequestType) {
        params.set("pendingRequestType", filters.pendingRequestType);
    }

    const query = params.toString();

    return apiRequest(
        `/advisors/advising-students${query ? `?${query}` : ""}`,
    );
}

export function getAdvisingStudent(
    studentId: string,
): Promise<AdvisingStudentDetails> {
    return apiRequest(
        `/advisors/advising-students/${encodeURIComponent(studentId)}`,
    );
}
export interface Advisor {
    id: string;
    fullName: string;
    email: string;
}

export function getAdvisors(): Promise<Advisor[]> {
    return apiRequest("/advisors");
}