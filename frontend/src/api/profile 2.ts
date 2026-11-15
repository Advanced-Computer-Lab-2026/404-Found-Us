import { apiRequest } from "./client.ts";

export interface Profile {
    id: string;
    fullName: string;
    email: string;
    role: string;
    isActive: boolean;
    studentId?: string;
    studentType?: "Normal" | "Advising";
    major?: "CS" | "DMET";
    currentSemester?: number;
    academicStanding?: "Good Academic Standing" | "Probation";
    scheduleStatus?: string;
    advisingReasons?: string[];
    assignedAdvisor?: { id: string; fullName: string; email: string } | null;
}

export function getProfile(): Promise<Profile> {
    return apiRequest("/profile/me");
}
