
import { ApiError, apiRequest } from "./client.ts";

export type AdvisingScheduleStatus =
    | "draft"
    | "ready_for_review"
    | "processed";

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

// Req 60: Courses selected as Bachelor Project companions.
export interface BachelorProjectCompanion {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    addedBy: string;
    addedAt: string;
}

export interface BachelorProjectOptions {
    eligibility: {
        eligible: boolean;
        reason?: string;
    };
    seasons: ("Winter" | "Spring")[];
    current: BachelorProject | null;
    projectCourses: {
        _id: string;
        courseCode: string;
        courseName: string;
        creditHours: number;
    }[];
}

export interface AdvisingSchedule {
    _id: string;
    studentId: string;
    termId: string;
    status: AdvisingScheduleStatus;
    version: number;
    mandatoryCourses: (
        ScheduleCourse & {
            mandatoryReason: "failed" | "unattended";
        }
    )[];
    additionalCourses: ScheduleCourse[];
    bachelorProject?: BachelorProject | null;
    bachelorProjectCompanions?: BachelorProjectCompanion[];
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

export async function getAdvisingScheduleDetails(
    studentId: string,
    termId?: string,
): Promise<AdvisingScheduleDetails | null> {
    const query = termId
        ? `?termId=${encodeURIComponent(termId)}`
        : "";

    try {
        return await apiRequest<AdvisingScheduleDetails>(
            `/advising-schedules/${encodeURIComponent(studentId)}${query}`,
        );
    } catch (error) {
        if (
            error instanceof ApiError &&
            error.status === 404 &&
            error.message ===
                "No advising schedule exists for this student and term"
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

// Req 60: Load Bachelor Project eligibility, seasons and available project courses.
export async function getBachelorProjectOptions(
    studentId: string,
    termId: string,
): Promise<BachelorProjectOptions> {
    return apiRequest<BachelorProjectOptions>(
        `/bachelor-project/${encodeURIComponent(studentId)}/options?termId=${encodeURIComponent(termId)}`,
    );
}

// Req 60: Add Bachelor Project to the advising draft.
export async function addBachelorProject(
    studentId: string,
    termId: string,
    courseId: string,
    season: "Winter" | "Spring",
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/bachelor-project/${encodeURIComponent(studentId)}`,
        {
            method: "POST",
            body: { termId, courseId, season },
        },
    );

    return data.schedule;
}

// Req 60: Remove Bachelor Project from the advising draft.
export async function removeBachelorProject(
    studentId: string,
    termId: string,
): Promise<AdvisingSchedule> {
    const data = await apiRequest<ScheduleResponse>(
        `/bachelor-project/${encodeURIComponent(studentId)}?termId=${encodeURIComponent(termId)}`,
        { method: "DELETE" },
    );

    return data.schedule;
}
