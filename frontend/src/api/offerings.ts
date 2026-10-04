import { apiRequest } from "./client.ts";

export interface CourseOfferingSlot {
    id: string;
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    day: "Saturday" | "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday";
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    remainingCapacity?: number;
}

export interface CourseOffering {
    _id: string;
    course: string;
    term: string;
    assignedInstructors: string[];
    eligibleGroups: string[];
    isPublished: boolean;
    slots: CourseOfferingSlot[];
}

export async function getOfferings(params: { isPublished?: boolean } = {}): Promise<CourseOffering[]> {
    const query = params.isPublished !== undefined
        ? `?isPublished=${params.isPublished}`
        : "";
    return apiRequest<CourseOffering[]>(`/course-offerings${query}`);
}

export async function getOffering(id: string): Promise<CourseOffering> {
    return apiRequest<CourseOffering>(`/course-offerings/${id}`);
}

export async function createOffering(data: Omit<CourseOffering, "_id">): Promise<CourseOffering> {
    return apiRequest<CourseOffering>("/course-offerings", {
        method: "POST",
        body: data,
    });
}

export async function updateOffering(id: string, data: Partial<CourseOffering>): Promise<CourseOffering> {
    return apiRequest<CourseOffering>(`/course-offerings/${id}`, {
        method: "PUT",
        body: data,
    });
}

export async function deleteOffering(id: string): Promise<void> {
    return apiRequest<void>(`/course-offerings/${id}`, {
        method: "DELETE",
    });
}

export async function setPublishStatus(id: string, isPublished: boolean): Promise<CourseOffering> {
    return apiRequest<CourseOffering>(`/course-offerings/${id}/publish`, {
        method: "PATCH",
        body: { isPublished },
    });
}
