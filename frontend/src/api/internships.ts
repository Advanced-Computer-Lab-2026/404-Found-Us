import { apiRequest } from "./client.ts";

// Req 129: internal internship postings.
export type InternshipMajor = "CS" | "DMET";
export const INTERNSHIP_MAJORS: InternshipMajor[] = ["CS", "DMET"];

export interface InternshipPosting {
    _id: string;
    title: string;
    description: string;
    supervisorName: string;
    durationWeeks: number;
    startDate: string;
    endDate: string;
    capacity: number;
    signUpDeadline: string;
    eligibleMajors: InternshipMajor[];
    eligibleSemesters: number[];
    isActive: boolean;
    createdAt: string;
    /** Number of students the posting is linked to. */
    eligibleCount?: number;
}

export interface InternshipInput {
    title: string;
    description: string;
    supervisorName: string;
    durationWeeks: number;
    startDate: string;
    endDate: string;
    capacity: number;
    signUpDeadline: string;
    eligibleMajors: InternshipMajor[];
    eligibleSemesters: number[];
}

/** A posting as linked to one student. */
export interface StudentInternship {
    status: "Eligible";
    linkedAt: string;
    posting: InternshipPosting;
}

export interface InternshipStudentRow {
    _id: string;
    status: string;
    student: {
        _id: string;
        fullName: string;
        email: string;
        student: { studentId: string; major: string; currentSemester: number };
    } | null;
}

export const getInternships = () => apiRequest<InternshipPosting[]>("/internships");
export const createInternship = (data: InternshipInput) =>
    apiRequest<InternshipPosting>("/internships", { method: "POST", body: data });
export const getInternshipStudents = (id: string) =>
    apiRequest<InternshipStudentRow[]>(`/internships/${encodeURIComponent(id)}/students`);
export const getMyInternships = () => apiRequest<StudentInternship[]>("/internships/mine");
export const getStudentInternships = (studentId: string) =>
    apiRequest<StudentInternship[]>(`/internships/students/${encodeURIComponent(studentId)}`);
