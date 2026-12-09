import { apiRequest } from "./client.ts";

/** Sprint 3, elective selection. */

export interface ElectiveAttributes {
    topicArea: string;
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
    description: string;
    attributes: ElectiveAttributes | null;
    prerequisites: string[];
    capacity: number;
    seatsLeft: number;
    full: boolean;
}

export type ElectiveChoiceStatus =
    | "submitted"
    | "confirmed"
    | "full"
    | "alternative"
    | "approved"
    | "rejected"
    | "withdrawn";

export interface ElectiveSelection {
    id: string;
    status: "Submitted" | "Confirmed" | "Approved" | "Rejected" | "Auto-assigned" | "Withdrawn";
    studentType: "Normal" | "Advising";
    electiveCount: number;
    submittedAt: string;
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
    selection: ElectiveSelection | null;
}

export function getElectives(): Promise<ElectiveOverview> {
    return apiRequest("/electives");
}

/** Req 136: offering ids in order of preference, the required electives first. */
export function submitElectiveChoices(choices: string[]): Promise<ElectiveSelection> {
    return apiRequest("/electives/selection", { method: "POST", body: { choices } });
}
