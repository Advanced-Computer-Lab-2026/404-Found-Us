import { apiRequest } from "./client.ts";

export interface AllocatedSlot {
    offeringId: string;
    slotId: string;
}

export interface ScheduleTemplate {
    _id: string;
    // populated by GET /, plain id string right after create
    term: string | { _id: string; name: string };
    major: string;
    semester: number;
    studyGroup: string;
    allocatedSlots: AllocatedSlot[];
    isPublished: boolean;
    /** Only in the list returned by GET /. */
    assignedStudentCount?: number;
}

/** A student who can be assigned to a template, with the group they are in now. */
export interface TemplateStudent {
    studentId: string;
    fullName: string;
    currentGroup: { templateId: string; studyGroup: string; termName: string } | null;
}

export interface ScheduleTemplateRequest {
    term: string;
    major: string;
    semester: number;
    studyGroup: string;
    allocatedSlots: AllocatedSlot[];
}

export type ScheduleTemplateUpdate = Pick<ScheduleTemplateRequest, "allocatedSlots">;

export const termIdOf = (t: ScheduleTemplate["term"]) => (typeof t === "string" ? t : t._id);

export const termNameOf = (t: ScheduleTemplate["term"]) => (typeof t === "string" ? t : t.name);

export function createScheduleTemplate(data: ScheduleTemplateRequest) {
    return apiRequest<ScheduleTemplate>("/schedule-templates", {
        method: "POST",
        body: data,
    });
}

export function updateScheduleTemplate(id: string, data: ScheduleTemplateUpdate) {
    return apiRequest<ScheduleTemplate>(`/schedule-templates/${id}`, {
        method: "PUT",
        body: data,
    });
}

/** Unpublishing fails while students are assigned to the template. */
export function setScheduleTemplatePublished(id: string, isPublished: boolean) {
    return apiRequest<ScheduleTemplate>(`/schedule-templates/${id}/publish`, {
        method: "PATCH",
        body: { isPublished },
    });
}

// studentId = university student ID (e.g. "58-1234")
export function assignStudentToTemplate(data: { studentId: string; scheduleId: string }) {
    return apiRequest<{ message: string }>("/schedule-templates/assign", {
        method: "PATCH",
        body: data,
    });
}

/** The fewest credit hours a template needs to be published, by semester. */
export type CreditRequirements = Record<number, number>;

export function getCreditRequirements() {
    return apiRequest<CreditRequirements>("/schedule-templates/credit-requirements");
}

export function getTemplateStudents(id: string) {
    return apiRequest<TemplateStudent[]>(`/schedule-templates/${id}/students`);
}

export function getScheduleTemplates() {
    return apiRequest<ScheduleTemplate[]>("/schedule-templates");
}
