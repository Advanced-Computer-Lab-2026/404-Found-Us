import { apiRequest } from "./client.ts";

// Req 129: internal internship postings.
export type InternshipMajor = "CS" | "DMET";
export const INTERNSHIP_MAJORS: InternshipMajor[] = ["CS", "DMET"];

export interface InternshipPosting {
    _id: string;
    title: string;
    description: string;
    /** The supervising Instructor or Advisor (missing on older postings). */
    supervisor?: string;
    supervisorName: string;
    /** Worked out by the server from the start and end dates. */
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
    /** Req 130: students who signed up, and the seats left. */
    signedUpCount?: number;
    remainingSeats?: number;
    /** Req 137: the most students who can apply (`capacity` is the acceptance limit). */
    applicationLimit?: number;
    /** Req 137: application slots left. */
    remainingApplications?: number;
}

export type InternshipStudentStatus = "Eligible" | "Signed Up";

export interface InternshipInput {
    title: string;
    description: string;
    /** Chosen from the instructors and advisors; the server copies their name. */
    supervisorId: string;
    startDate: string;
    endDate: string;
    capacity: number;
    /** Req 137: the most students who can apply; at least the capacity. */
    applicationLimit: number;
    signUpDeadline: string;
    eligibleMajors: InternshipMajor[];
    eligibleSemesters: number[];
}

/** A posting as linked to one student. */
export interface StudentInternship {
    status: InternshipStudentStatus;
    linkedAt: string;
    signedUpAt?: string;
    posting: InternshipPosting;
}

export interface InternshipStudentRow {
    _id: string;
    status: InternshipStudentStatus;
    signedUpAt?: string;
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
// Req 131: update or delete a posting.
export const updateInternship = (id: string, data: InternshipInput) =>
    apiRequest<InternshipPosting>(`/internships/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: data,
    });
export const deleteInternship = (id: string) =>
    apiRequest<{ message: string }>(`/internships/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });
export const getInternship = (id: string) =>
    apiRequest<InternshipPosting>(`/internships/${encodeURIComponent(id)}`);
export const getInternshipStudents = (id: string, status?: InternshipStudentStatus) =>
    apiRequest<InternshipStudentRow[]>(
        `/internships/${encodeURIComponent(id)}/students${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    );
export const getMyInternships = () => apiRequest<StudentInternship[]>("/internships/mine");
export const getStudentInternships = (studentId: string) =>
    apiRequest<StudentInternship[]>(`/internships/students/${encodeURIComponent(studentId)}`);

/** Req 133: one internship as the signed-in student sees it, with their eligibility. */
export interface InternshipView {
    posting: InternshipPosting;
    /** Null when the posting is not linked to the student. */
    status: InternshipStudentStatus | null;
    eligible: boolean;
    /** Why the student is not eligible (wrong major, wrong semester); empty when eligible. */
    reasons: string[];
}
export const getInternshipView = (id: string) =>
    apiRequest<InternshipView>(`/internships/${encodeURIComponent(id)}/view`);

// Req 134: sign up for an internship.
export const signUpForInternship = (id: string) =>
    apiRequest<{ message: string; status: InternshipStudentStatus; signedUpAt: string }>(
        `/internships/${encodeURIComponent(id)}/signup`,
        { method: "POST" },
    );

// Req 135: my sign-ups, and withdrawing one before the deadline.
export const getMyInternshipSignUps = () =>
    apiRequest<StudentInternship[]>("/internships/mine/signups");
export const withdrawFromInternship = (id: string) =>
    apiRequest<{ message: string; status: InternshipStudentStatus }>(
        `/internships/${encodeURIComponent(id)}/withdraw`,
        { method: "POST" },
    );
