import { apiRequest } from "./client.ts";

/** Req 136-137: ranking, submitting, changing and withdrawing elective choices. */

/** The course's elective profile, as Req 132-135 store it. */
export interface ElectiveProfile {
    description: string;
    topicAreas: string[];
    teachingStyle: string;
    assessmentStyle: string;
    workload: string;
    relatedCourses: string[];
}

/** An elective the student may take this term (Req 132). */
export interface EligibleElective {
    offeringId: string;
    courseId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    profile: ElectiveProfile | null;
    prerequisites: string[];
    capacity: number;
    taken: number;
    seatsLeft: number;
    full: boolean;
}

export type ElectiveChoiceStatus =
    "submitted" | "confirmed" | "full" | "alternative" | "approved" | "rejected" | "withdrawn";

export interface ElectiveSelection {
    id: string;
    status: "Submitted" | "Confirmed" | "Approved" | "Rejected" | "Auto-assigned" | "Withdrawn";
    studentType: "Normal" | "Advising";
    electiveCount: number;
    submittedAt: string;
    /** Last change, by the student or the Advisor (Req 137). */
    updatedAt: string;
    choices: {
        rank: number;
        offeringId: string;
        courseCode: string;
        courseName: string;
        creditHours: number;
        status: ElectiveChoiceStatus;
    }[];
    /** Advising Students: the electives' hours against the allowance (Req 83). */
    creditCheck: {
        draftHours: number;
        electiveHours: number;
        allowance: number;
        maximum: number;
        needsExtraHours: boolean;
    } | null;
    responseNote: string | null;
}

export interface ElectiveOverview {
    term: { id: string; name: string; season: string };
    window: {
        state: "not-configured" | "not-open" | "open" | "closed";
        opensAt: string | null;
        closesAt: string | null;
    };
    electiveCount: number;
    maxAlternatives: number;
    /** False when this term is not the season of the student's semester. */
    seasonMatches: boolean;
    studentType: "Normal" | "Advising";
    electives: EligibleElective[];
    /** Req 137: Not Started, Survey Completed, then the selection's status. */
    status: string;
    selection: ElectiveSelection | null;
}

export function getElectiveSelection(): Promise<ElectiveOverview> {
    return apiRequest("/electives/selection");
}

/** Req 136: offering ids in order of preference, the required electives first. */
export function submitElectiveChoices(choices: string[]): Promise<ElectiveSelection> {
    return apiRequest("/electives/selection", { method: "POST", body: { choices } });
}

/** Req 137: replaces the ranked choices; seats that are kept stay, others are given back. */
export function changeElectiveChoices(choices: string[]): Promise<ElectiveSelection> {
    return apiRequest("/electives/selection", { method: "PUT", body: { choices } });
}

/** Req 138-139: a choice as the Advisor sees it, with what approving it would meet. */
export interface ReviewedChoice {
    rank: number;
    offeringId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    status: ElectiveChoiceStatus;
    /** The student may still take it (eligibility, prerequisites). */
    eligible: boolean;
    seatsLeft: number | null;
}

export interface StudentElectiveChoices {
    studentType: "Normal" | "Advising";
    window: { state: ElectiveOverview["window"]["state"]; closesAt: string | null };
    electiveCount: number;
    /** This Advisor is the student's own, or a Coordinator (the only reviewer of a Normal Student). */
    mayReview: boolean;
    selection:
        | (Omit<ElectiveSelection, "choices"> & {
              choices: ReviewedChoice[];
              history: { status: string; at: string; note: string | null; by: string | null }[];
          })
        | null;
}

export function getStudentElectiveChoices(studentId: string): Promise<StudentElectiveChoices> {
    return apiRequest(`/electives/selection/students/${encodeURIComponent(studentId)}`);
}

export type ElectiveDecision = { offeringId: string; decision: "approve" | "reject" };

/** Req 139: approves or rejects choices, with an optional note for the student. */
export function reviewElectiveChoices(
    studentId: string,
    decisions: ElectiveDecision[],
    note?: string,
): Promise<ElectiveSelection> {
    return apiRequest(`/electives/selection/students/${encodeURIComponent(studentId)}/review`, {
        method: "POST",
        body: { decisions, note },
    });
}

/** Req 140: one student in the Coordinator's elective-selection list. */
export interface ElectiveStudentRow {
    id: string;
    studentId: string;
    fullName: string;
    email: string;
    studentType: "Normal" | "Advising";
    major: string;
    semester: number;
    advisor: { id: string; fullName: string } | null;
    surveyStatus: "not_started" | "draft" | "submitted" | "skipped";
    status: string;
    electives: { courseCode: string; courseName: string; status: ElectiveChoiceStatus }[];
    updatedAt: string | null;
}

/** Req 141: search and filters, all optional and combined. */
export type ElectiveStudentFilters = {
    search: string;
    studentType: string;
    major: string;
    semester: string;
    advisor: string;
    survey: string;
    status: string;
    elective: string;
};

export interface ElectiveStudentList {
    term: { id: string; name: string };
    /** Req 143: whether auto-assign can run, and for how many Normal Students. */
    autoAssign: { ready: boolean; students: number };
    window: {
        state: ElectiveOverview["window"]["state"];
        opensAt: string | null;
        closesAt: string | null;
    };
    total: number;
    rows: ElectiveStudentRow[];
    options: {
        majors: string[];
        advisors: { id: string; fullName: string }[];
        electives: { courseCode: string; courseName: string }[];
    };
}

/** Req 143: what auto-assign did. */
export interface AutoAssignResult {
    assigned: { studentId: string; fullName: string; electives: string[] }[];
    manual: { studentId: string; fullName: string; electives: string[]; reason: string }[];
    advising: { studentId: string; fullName: string; status: string }[];
}

export function autoAssignElectives(): Promise<AutoAssignResult> {
    return apiRequest("/electives/selection/auto-assign", { method: "POST" });
}

export function getElectiveStudents(
    filters: Partial<ElectiveStudentFilters> = {},
): Promise<ElectiveStudentList> {
    const query = new URLSearchParams(
        Object.entries(filters).filter((entry): entry is [string, string] => !!entry[1]),
    ).toString();
    return apiRequest(`/electives/selection/students${query ? `?${query}` : ""}`);
}

/** Req 137: withdraws all the choices and gives back every seat held. */
export function withdrawElectiveChoices(): Promise<ElectiveSelection> {
    return apiRequest("/electives/selection/withdraw", { method: "POST" });
}

/** Req 142: one elective offering on the enrollment dashboard. */
export interface ElectiveDashboardRow {
    offeringId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    majors: string[];
    capacity: number;
    enrolled: number;
    fillRate: number | null;
    targetEnrollment: number | null;
    isPriority: boolean;
    recommended: number;
    chosen: number;
}

export type ElectiveDashboardFilters = { major: string; priority: string };

export interface ElectiveDashboard {
    term: { id: string; name: string };
    totals: {
        electives: number;
        capacity: number;
        enrolled: number;
        fillRate: number | null;
        priority: number;
        belowTarget: number;
    };
    rows: ElectiveDashboardRow[];
    options: { majors: string[] };
}

export function getElectiveDashboard(
    filters: Partial<ElectiveDashboardFilters> = {},
): Promise<ElectiveDashboard> {
    const query = new URLSearchParams(
        Object.entries(filters).filter((entry): entry is [string, string] => !!entry[1]),
    ).toString();
    return apiRequest(`/electives/selection/dashboard${query ? `?${query}` : ""}`);
}
