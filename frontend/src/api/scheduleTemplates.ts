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
}

export interface ScheduleTemplateRequest {
    term: string;
    major: string;
    semester: number;
    studyGroup: string;
    allocatedSlots: AllocatedSlot[];
}


export type ScheduleTemplateUpdate = Pick<ScheduleTemplateRequest, "allocatedSlots">;

export const termIdOf = (t: ScheduleTemplate["term"]) =>
    typeof t === "string" ? t : t._id;

export const termNameOf = (t: ScheduleTemplate["term"]) =>
    typeof t === "string" ? t : t.name;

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

export function setScheduleTemplatePublished(id: string, isPublished: boolean) {
    return apiRequest<ScheduleTemplate>(`/schedule-templates/${id}/publish`, {
        method: "PATCH",
        body: { isPublished },
    });
}

// studentId = university student ID (e.g. "58-1234")
export function assignStudentToTemplate(data: {
    studentId: string;
    scheduleId: string;
}) {
    return apiRequest<{ message: string }>("/schedule-templates/assign", {
        method: "PATCH",
        body: data,
    });
}

export function getScheduleTemplates() {
    return apiRequest<ScheduleTemplate[]>("/schedule-templates");
}