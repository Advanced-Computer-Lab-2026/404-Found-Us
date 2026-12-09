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

/** Req 137: withdraws all the choices and gives back every seat held. */
export function withdrawElectiveChoices(): Promise<ElectiveSelection> {
    return apiRequest("/electives/selection/withdraw", { method: "POST" });
}
