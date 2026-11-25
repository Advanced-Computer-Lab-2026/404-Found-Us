import { apiRequest } from "./client.ts";

export interface CourseOfferingSlot {
    id: string;
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: "Saturday" | "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday";
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    remainingCapacity?: number;
}

export interface OfferingTutorial {
    id: string;
    tutorialNumber: number;
    tutorialSlots: CourseOfferingSlot[];
    labSlots: CourseOfferingSlot[];
}

export interface OfferingGroup {
    id: string;
    groupNumber: number;
    lectureSlots: CourseOfferingSlot[];
    tutorials: OfferingTutorial[];
}

export interface CourseOffering {
    _id: string;
    course: string;
    term: string;
    assignedInstructors: string[];
    eligibleGroups: [string, number][];
    isPublished: boolean;
    groups: OfferingGroup[];
    /** Flattened compatibility view returned by the API. */
    slots: CourseOfferingSlot[];
}

export interface CourseOfferingCourse {
    _id: string;
    courseCode: string;
    courseName: string;
    creditHours?: number;
    courseType?: string;
    offeringSeason?: string;
}

export type CourseOfferingWithCourse = Omit<CourseOffering, "course"> & {
    course: CourseOfferingCourse;
    /** Filled in by the schedule template pages; null when nobody is assigned. */
    instructorName?: string | null;
};

interface GetOfferingsParams {
    isPublished?: boolean;
    termId?: string;
    populateCourse?: boolean;
}

export function getOfferings(
    params: GetOfferingsParams & { populateCourse: true },
): Promise<CourseOfferingWithCourse[]>;
export function getOfferings(params?: GetOfferingsParams): Promise<CourseOffering[]>;
export async function getOfferings(
    params: GetOfferingsParams = {},
): Promise<CourseOffering[] | CourseOfferingWithCourse[]> {
    const query = new URLSearchParams();
    if (params.isPublished !== undefined) query.set("isPublished", String(params.isPublished));
    if (params.termId) query.set("termId", params.termId);
    if (params.populateCourse) query.set("populateCourse", "true");
    const queryString = query.toString();
    return apiRequest<CourseOffering[] | CourseOfferingWithCourse[]>(
        `/course-offerings${queryString ? `?${queryString}` : ""}`,
    );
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

export async function updateOffering(
    id: string,
    data: Partial<CourseOffering>,
): Promise<CourseOffering> {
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

export interface DuplicateOfferingsRequest {
    sourceAcademicYear: string;
    sourceSeason: string;
    targetTermId: string;
}

export interface DuplicateOfferingsResponse {
    sourceCount: number;
    copied: number;
    skipped: Array<{ course: string; reason: string }>;
    conflicts: Array<{ course: string; reason: string }>;
}

export async function duplicateOfferings(
    data: DuplicateOfferingsRequest,
): Promise<DuplicateOfferingsResponse> {
    return apiRequest<DuplicateOfferingsResponse>("/course-offerings/duplicate", {
        method: "POST",
        body: data,
        timeoutMs: 60_000,
    });
}
