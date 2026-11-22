import { apiRequest } from "./client.ts";

export interface AdvisorSummary {
    id: string;
    fullName: string;
    email: string;
    caseload?: number;
}

export interface AdvisorLookup extends AdvisorSummary {
    inAdvisingSystem: boolean;
}

export interface RemoveResult extends AdvisorLookup {
    unassignedStudents: number;
}

export interface AssignmentRow {
    studentId: string;
    fullName: string;
    email: string;
    assignedAdvisor: AdvisorSummary | null;
}

export interface AssignResult {
    studentId: string;
    fullName: string;
    reassigned: boolean;
    assignedAdvisor: AdvisorSummary;
}

// Req 11
export function lookupAdvisor(email: string): Promise<AdvisorLookup> {
    return apiRequest(`/advisors/lookup?email=${encodeURIComponent(email)}`);
}

export function addAdvisor(email: string): Promise<AdvisorLookup> {
    return apiRequest("/advisors", { method: "POST", body: { email } });
}

// Req 12
export function removeAdvisor(email: string): Promise<RemoveResult> {
    return apiRequest("/advisors/remove", { method: "POST", body: { email } });
}

// Req 14
export function getAdvisorsInSystem(): Promise<AdvisorSummary[]> {
    return apiRequest("/advisors/in-system");
}

export function getAssignments(search?: string): Promise<AssignmentRow[]> {
    const query = search ? `?search=${encodeURIComponent(search)}` : "";
    return apiRequest(`/advisors/assignments${query}`);
}

export function assignAdvisor(studentId: string, advisorId: string): Promise<AssignResult> {
    return apiRequest("/advisors/assign", {
        method: "POST",
        body: { studentId, advisorId },
    });
}

// Req 15
export function getMyAdvisor(): Promise<{ assignedAdvisor: AdvisorSummary | null }> {
    return apiRequest("/advisors/my-advisor");
}
