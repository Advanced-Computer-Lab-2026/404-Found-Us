
import { ApiError, apiRequest } from "./client.ts";

export type AdvisingScheduleStatus = "draft" | "ready_for_review" | "processed";

export interface ScheduleCourse {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    addedBy: string;
    addedAt: string;
}

export interface BachelorProject {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    season: "Winter" | "Spring";
    addedBy: string;
    addedAt: string;
}

export interface AdvisingSchedule {
    _id: string;
    studentId: string;
    termId: string;
    status: AdvisingScheduleStatus;
    version: number;
    mandatoryCourses: (ScheduleCourse & {
        mandatoryReason: "failed" | "unattended";
    })[];
    additionalCourses: ScheduleCourse[];
    bachelorProject?: BachelorProject | null;
    selectedSlots: {
        course: string;
        offering: string;
        slotId: string;
    }[];
    createdAt: string;
    updatedAt: string;
}

export interface CreditSummary {
    selectedHours: number;
    standardHours: number | null;
    baseAllowedHours: number | null;
    approvedExtraHours?: number;
    effectiveAllowedHours?: number | null;
    isOnProbation: boolean | null;
}

export interface AdvisingScheduleDetails {
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
}

interface ScheduleResponse {
    schedule: AdvisingSchedule;
}
interface ProcessScheduleResponse {
    message: string;
    schedule: AdvisingSchedule;
}
interface ReopenScheduleResponse {
    message: string;
    schedule: AdvisingSchedule;
}

export async function getAdvisingScheduleDetails(
    studentId: string,
    termId?: string,
): Promise<AdvisingScheduleDetails | null> {
    const query = termId ? `?termId=${encodeURIComponent(termId)}` : "";

    try {
        return await apiRequest<AdvisingScheduleDetails>(
            `/advising-schedules/${encodeURIComponent(studentId)}${query}`,
        );
    } catch (error) {
        if (
            error instanceof ApiError &&
            error.status === 404 &&
            error.message === "No advising schedule exists for this student and term"
        ) {
            return null;
        }

        throw error;
    }
}

export async function getAdvisingSchedule(
    studentId: string,
    termId?: string,
): Promise<AdvisingSchedule | null> {
    const details = await getAdvisingScheduleDetails(studentId, termId);

    return details?.schedule ?? null;
}

export async function createAdvisingDraft(
    studentId: string,
    termId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}`,
        {
            method: "POST",
            body: { termId },
        },
    );

    return data.schedule;
}

export async function addMandatoryCourse(
    studentId: string,
    termId: string,
    courseId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/mandatory-courses`,
        {
            method: "POST",
            body: { termId, courseId },
        },
    );

    return data.schedule;
}

export interface EligibleAdditionalCourse {
    _id: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    recommendedSemester: number;
    prerequisites: string[];
}

export interface EligibleAdditionalCoursesResponse {
    courses: EligibleAdditionalCourse[];
    unselectedMandatoryCourseIds: string[];
}

export async function getEligibleAdditionalCourses(
    studentId: string,
    termId: string,
): Promise<EligibleAdditionalCoursesResponse> {
    return apiRequest<EligibleAdditionalCoursesResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/eligible-courses?termId=${encodeURIComponent(termId)}`,
    );
}

export async function addAdditionalCourse(
    studentId: string,
    termId: string,
    courseId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/additional-courses`,
        {
            method: "POST",
            body: { termId, courseId },
        },
    );

    return data.schedule;
}

export async function removeAdditionalCourse(
    studentId: string,
    termId: string,
    courseId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/additional-courses/${encodeURIComponent(courseId)}?termId=${encodeURIComponent(termId)}`,
        { method: "DELETE" },
    );

    return data.schedule;
}

export async function addBachelorProject(
    studentId: string,
    termId: string,
    courseId: string,
    season: "Winter" | "Spring",
    replacement?: {replaceCourses: true; expectedUpdatedAt: string},
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/bachelor-project`,
        {
            method: "POST",
            body: { termId, courseId, season, ...replacement },
        },
    );

    return data.schedule;
}

export async function removeBachelorProject(
    studentId: string,
    termId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/advising-schedules/${encodeURIComponent(studentId)}/bachelor-project?termId=${encodeURIComponent(termId)}`,
        { method: "DELETE" },
    );

    return data.schedule;
}

export interface AdvisingOfferingSlot {
    id: string;
    type: "Lecture" | "Tutorial" | "Lab";
    groupNumber: string;
    day: string;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
    remainingCapacity: number;
}

export interface AdvisingCourseSlots {
    course: {
        _id: string;
        courseCode: string;
        courseName: string;
        requiredSessionTypes: string[];
        requiredSessionCounts?: Record<"Lecture" | "Tutorial" | "Lab", number>;
    };
    offering: { _id: string; instructor: string | null; slots: AdvisingOfferingSlot[] };
}

export async function getAdvisingCourseSlots(
    studentId: string,
    termId: string,
    courseId: string,
): Promise<AdvisingCourseSlots> {
    return apiRequest(
        `/advising-schedules/${encodeURIComponent(studentId)}/slots?termId=${encodeURIComponent(termId)}&courseId=${encodeURIComponent(courseId)}`,
    );
}

export async function assignAdvisingSlot(
    studentId: string,
    payload: { termId: string; courseId: string; offeringId: string; slotId: string },
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/slots`,
            { method: "POST", body: payload },
        )
    ).schedule;
}

export async function changeAdvisingSlot(
    studentId: string,
    oldSlotId: string,
    payload: { termId: string; courseId: string; offeringId: string; slotId: string },
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/slots/${encodeURIComponent(oldSlotId)}`,
            { method: "PUT", body: payload },
        )
    ).schedule;
}

export async function removeAdvisingSlot(
    studentId: string,
    oldSlotId: string,
    termId: string,
    courseId: string,
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/slots/${encodeURIComponent(oldSlotId)}?termId=${encodeURIComponent(termId)}&courseId=${encodeURIComponent(courseId)}`,
            { method: "DELETE" },
        )
    ).schedule;
}

export interface AdvisingValidationIssue {
    code: string;
    message: string;
    severity: "blocking" | "warning";
    courseId?: string;
    courseCode?: string;
    courseName?: string;
    relatedCourseIds?: string[];
    slotId?: string;
}
export async function validateAdvisingSchedule(
    studentId: string,
    termId: string,
): Promise<{ valid: boolean; issues: AdvisingValidationIssue[] }> {
    return apiRequest(`/advising-schedules/${encodeURIComponent(studentId)}/validate`, {
        method: "POST",
        body: { termId },
    });
}

export async function markAdvisingScheduleReadyForReview(
    studentId: string,
    termId: string,
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/ready-for-review`,
            { method: "PATCH", body: { termId } },
        )
    ).schedule;
}

export async function processAdvisingSchedule(
    studentId: string,
    termId: string,
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ProcessScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/process`,
            { method: "PATCH", body: { termId } },
        )
    ).schedule;
}

export async function reopenAdvisingSchedule(
    studentId: string,
    termId: string,
    reason: string,
): Promise<AdvisingSchedule> {
    return (
        await apiRequest<ReopenScheduleResponse>(
            `/advising-schedules/${encodeURIComponent(studentId)}/reopen`,
            { method: "PATCH", body: { termId, reason } },
        )
    ).schedule;
}

export function saveDraftCourses(
    studentId: string,
    termId: string,
    changes: {
        expectedUpdatedAt: string;
        mandatoryCourseIds: string[];
        additionalCourseIds: string[];
    },
): Promise<AdvisingScheduleDetails> {
    return apiRequest<AdvisingScheduleDetails>(
        `/advising-schedules/${encodeURIComponent(studentId)}/draft-courses`,
        {
            method: "POST",
            body: { termId, ...changes },
        },
    );
}
export interface AdvisingScheduleListRow {
    studentId: string;
    fullName: string;
    email: string;
    major: string;
    currentSemester: number;
    schedule: {
        id: string;
        status: AdvisingScheduleStatus;
        updatedAt: string;
    } | null;
}

export interface AdvisingScheduleListResponse {
    term: {
        id: string;
        name: string;
        isActive: boolean;
    };
    students: AdvisingScheduleListRow[];
}


export function listAdvisingScheduleStudents(
    search = "",
    termId?: string,
): Promise<AdvisingScheduleListResponse> {
    const params = new URLSearchParams();

    if (search.trim()) {
        params.set("search", search.trim());
    }

    if (termId) {
        params.set("termId", termId);
    }

    const query = params.toString();

    return apiRequest(
        `/advising-schedules${query ? `?${query}` : ""}`,
    );
}

