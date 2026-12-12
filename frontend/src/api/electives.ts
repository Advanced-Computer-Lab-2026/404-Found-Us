import { apiRequest } from "./client.ts";

export type WindowStatus = "not_configured" | "upcoming" | "open" | "closed";
export type SurveyStatus = "not_started" | "draft" | "submitted" | "skipped";
export type QuestionType = "single" | "multiple" | "rating" | "ranking";

export interface ElectiveWindow {
    status: WindowStatus;
    termName: string | null;
    opensAt: string | null;
    closesAt: string | null;
    electivesRequired: number | null;
}

/** Req 129: whether the home page prompts this student to take the survey. */
export interface ElectiveWindowInfo extends ElectiveWindow {
    eligible: boolean;
    survey: { status: SurveyStatus; submittedAt: string | null } | null;
}

export interface SurveyQuestion {
    key: string;
    text: string;
    type: QuestionType;
    required: boolean;
    maxChoices: number | null;
    options: { value: string; label: string }[];
    /** Chosen option values; for a ranking, in the student's order. */
    answer: string[];
    /** Staff view only: the answers in words. */
    answerLabels?: string[];
}

export interface Survey {
    status: SurveyStatus;
    submittedAt: string | null;
    updatedAt: string | null;
    questions: SurveyQuestion[];
}

export interface StudentSurvey extends Survey {
    window: ElectiveWindow;
    /** False outside the window: the answers are read-only. */
    editable: boolean;
}

export interface SurveyAnswer {
    questionKey: string;
    values: string[];
}

export interface Elective {
    courseCode: string;
    courseName: string;
    creditHours: number;
    description: string;
    topicAreas: string[];
    teachingStyle: string | null;
    assessmentStyle: string | null;
    workload: string | null;
    prerequisites: {
        courseCode: string;
        courseName: string | null;
        grade: string | null;
        status: string | null;
    }[];
    seats: { capacity: number; remaining: number };
    isFull: boolean;
    /** 0-100: how well it suits the student. */
    score: number;
    parts: { survey: number | null; academic: number };
    reasons: string[];
    cautions: string[];
    rank: number | null;
    recommended: boolean;
}

export interface ElectiveList {
    window: ElectiveWindow;
    surveyUsed: boolean;
    total: number;
    topics: string[];
    electives: Elective[];
}

// A type, not an interface, so it fits useFilterParams' Record<string, string>.
export type ElectiveFilters = {
    search: string;
    topic: string;
    teaching: string;
    assessment: string;
    workload: string;
    recommended: string;
};

export interface StudentElectivesForStaff {
    window: ElectiveWindow;
    survey: Survey;
    surveyUsed: boolean;
    electives: Elective[];
}

export function getElectiveWindow(): Promise<ElectiveWindowInfo> {
    return apiRequest("/electives/window");
}

export function getSurvey(): Promise<StudentSurvey> {
    return apiRequest("/electives/survey");
}

export function saveSurvey(answers: SurveyAnswer[], submit: boolean): Promise<StudentSurvey> {
    return apiRequest("/electives/survey", { method: "PUT", body: { answers, submit } });
}

export function skipSurvey(): Promise<null> {
    return apiRequest("/electives/survey/skip", { method: "POST" });
}

export function listElectives(filters: Partial<ElectiveFilters> = {}): Promise<ElectiveList> {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value);
    const query = params.toString();
    return apiRequest(`/electives${query ? `?${query}` : ""}`);
}

export function getElective(
    courseCode: string,
): Promise<{ window: ElectiveWindow; surveyUsed: boolean; elective: Elective }> {
    return apiRequest(`/electives/${encodeURIComponent(courseCode)}`);
}

export function getStudentElectives(studentId: string): Promise<StudentElectivesForStaff> {
    return apiRequest(`/electives/students/${encodeURIComponent(studentId)}`);
}
