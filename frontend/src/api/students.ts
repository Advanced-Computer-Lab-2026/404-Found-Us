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

export interface AdvisorHistoryEntry {
    advisorId: string;
    fullName: string;
    email: string;
    assignedAt: string;
    unassignedAt: string | null;
}

export interface StudentDetails extends StudentDirectoryEntry {
    creditAllowance?: { standardHours: number; allowedHours: number; isOnProbation: boolean; approvedExtraHours: number; effectiveAllowedHours: number } | null;
    creditAllowanceError?: string | null;
    scheduleStatus?: string;
    bachelorProjectEligibility?: { eligible: boolean; reason: string; missingCourses: string[]; missingEnglishCourses: string[]; unresolvedFailedCourses: number };
    academicStanding: string;
    gpa?: number | null;
    completedHours?: number | null;
    advisingReasons: string[];
    isActive: boolean;
    pendingRequestTypes: string[];
    extraHours: {
        approval: string;
        settlement: string;
    };
    advisorHistory: AdvisorHistoryEntry[];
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

export function getStudents(
    search?: string,
    filters: StudentFilters = {},
): Promise<StudentDirectoryEntry[]> {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, String(value));
    });

    const query = params.toString();
    return apiRequest(`/users/students${query ? `?${query}` : ""}`);
}

// Req 8: the blocking steps students actually have, for the directory's filter.
export function getBlockingSteps(): Promise<string[]> {
    return apiRequest("/users/students/blocking-steps");
}

export function getStudentById(studentId: string): Promise<StudentDetails> {
    return apiRequest(`/users/students/${encodeURIComponent(studentId)}`);
}

export async function updateAccountStatus(
    id: string,
    isActive: boolean,
): Promise<{ message: string }> {
    return apiRequest(`/users/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });
}

export function getAdvisorOptions(): Promise<AssignedAdvisor[]> {
    return apiRequest(`/users/advisor-options`);
}

export interface UserRow {
    id: string;
    fullName: string;
    email: string;
    role: string;
    isActive: boolean;
    studentId: string | null;
}

export function getAllUsers(): Promise<UserRow[]> {
    return apiRequest(`/users`);
}

export function getInstructors(): Promise<UserRow[]> {
    return apiRequest(`/users/instructors`);
}
