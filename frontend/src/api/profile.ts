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
    inAdvisingSystem?: boolean;
}

export interface ProfileSummary {
    unreadNotifications: number;
    recentNotifications: Array<{
        id: string;
        title: string;
        body: string;
        type: string;
        createdAt: string;
        isRead: boolean;
    }>;
    student?: { gpa?: number; completedHours?: number; walletBalance?: number };
    advisor?: { assignedStudents: number; inAdvisingSystem: boolean };
    operations?: { activeAdvisors: number; advisingStudents: number; unassignedStudents: number };
}

export function getProfile(): Promise<Profile> {
    return apiRequest("/profile/me");
}

export function getProfileSummary(): Promise<ProfileSummary> {
    return apiRequest("/profile/summary");
}
