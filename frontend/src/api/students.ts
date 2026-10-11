import { apiRequest } from "./client.ts";

export interface AssignedAdvisor {
    id: string;
    fullName: string;
    email: string;
}

export interface StudentDirectoryEntry {
    id: string;
    studentId: string;
    fullName: string;
    email: string;
    studentType: "Normal" | "Advising";
    major: "CS" | "DMET";
    currentSemester: number;
    assignedAdvisor: AssignedAdvisor | null;
    workflowStatus: string;
    blockingStep: string | null;
    lastUpdated: string;
}

export interface StudentDetails extends StudentDirectoryEntry {
    academicStanding: string;
    advisingReasons: string[];
    isActive: boolean;
    pendingRequestTypes: string[];
    extraHours: {
        approval: string;
        settlement: string;
    };
}

export interface StudentFilters {
    studentType?: string;
    assignedAdvisor?: string;
    major?: string;
    currentSemester?: string | number;
    academicStanding?: string;
    workflowStatus?: string;
    blockingStep?: string;
    accountStatus?: "active" | "inactive";
}

export function getStudents(search?: string, filters: StudentFilters = {}): Promise<StudentDirectoryEntry[]> {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, String(value));
    });

    const query = params.toString();
    return apiRequest(`/users/students${query ? `?${query}` : ""}`);
}

export function getStudentById(studentId: string): Promise<StudentDetails> {
    return apiRequest(`/users/students/${encodeURIComponent(studentId)}`);
}

export async function updateAccountStatus(id: string, isActive: boolean): Promise<{ message: string }> {
    return apiRequest(`/users/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });
}

export function getAdvisorOptions(): Promise<AssignedAdvisor[]> {
      return apiRequest(`/users/advisor-options`);
  }
