import { apiRequest } from "./client.ts";

export type PlanSeason = "Winter" | "Spring" | "Summer";

export interface PlannedCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    courseType: string;
    prerequisites: string[];
    recommendedSemester: number;
    offeringSeason: string;
    failed: boolean;
    /** Term keys this course can be moved to. */
    offeredIn: string[];
    /** A regular course of that semester; only failed courses can be moved. */
    fixed: boolean;
}

export interface PlanTerm {
    key: string;
    season: PlanSeason;
    academicYear: string;
    /** The student's semester in this planning term. */
    semester: number;
    termId: string | null;
    offeringsSource: "offerings" | "catalogue";
    creditLimit: number;
    totalCredits: number;
    courses: PlannedCourse[];
}

export interface UnassignedCourse extends PlannedCourse {
    reason: string;
}

export interface PlanViolation {
    courseCode: string | null;
    termKey: string | null;
    message: string;
}

export interface GraduationPlan {
    terms: PlanTerm[];
    academicYears: Record<string, Record<PlanSeason, PlannedCourse[]>>;
    unassigned: UnassignedCourse[];
    violations: PlanViolation[];
    complete: boolean;
    exitExam?: {
        requestId: string;
        course: UnassignedCourse;
        responseNote: string;
        approvedAt: string;
    };
    summary: {
        remainingCourses: number;
        remainingCredits: number;
        assignedCourses: number;
        assignedCredits: number;
    };
    ux_warnings: string[];
}

export interface PlanStudent {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    academicStanding: string;
}

/** The advisor's stored plan: a private draft, or submitted and read-only. */
export interface SavedPlan {
    id: string;
    status: "draft" | "submitted" | "accepted";
    savedAt: string;
    submittedAt: string | null;
    submissionCount: number;
    lastReview: {
        decision: "accepted" | "rejected";
        responseNote: string;
        decidedAt: string | null;
    } | null;
}

export interface ExitExamContext {
    eligibility: {
        eligible: boolean;
        reason: string;
        course: {
            courseCode: string;
            courseName: string;
            creditHours: number;
        } | null;
    };
    request: {
        id: string;
        courseCode: string;
        status: "pending" | "approved" | "rejected";
        justification: string;
        responseNote: string | null;
        createdAt: string;
        decidedAt: string | null;
    } | null;
}

export interface GraduationPlanResponse {
    student: PlanStudent;
    saved?: SavedPlan | null;
    plan: GraduationPlan;
    exitExam: ExitExamContext;
}

export interface Placement {
    courseCode: string;
    termKey: string | null;
}

function path(studentId: string): string {
    return `/graduation-plans/students/${encodeURIComponent(studentId)}`;
}

export function getGraduationPlan(studentId: string): Promise<GraduationPlanResponse> {
    return apiRequest(path(studentId));
}

/** Without placements, returns a freshly generated proposal. */
export function previewGraduationPlan(
    studentId: string,
    placements?: Placement[],
): Promise<GraduationPlanResponse> {
    return apiRequest(`${path(studentId)}/preview`, {
        method: "POST",
        body: placements ? { placements } : {},
    });
}

export function saveGraduationPlan(
    studentId: string,
    placements: Placement[],
): Promise<GraduationPlanResponse> {
    return apiRequest(path(studentId), { method: "PUT", body: { placements } });
}

/** Req 105: only a draft can be deleted. */
export function deleteGraduationPlan(studentId: string): Promise<{ deleted: boolean }> {
    return apiRequest(path(studentId), { method: "DELETE" });
}

/** Req 107: allowed only when every failed course is assigned and no rule is broken. */
export function submitGraduationPlan(
    studentId: string,
    placements: Placement[],
): Promise<GraduationPlanResponse> {
    return apiRequest(`${path(studentId)}/submit`, { method: "POST", body: { placements } });
}

/**
 * Every failed course with the term it is in now, or null. Regular semester
 * courses are not placements; the server adds them itself.
 */
export function placementsOf(plan: GraduationPlan): Placement[] {
    return [
        ...plan.terms.flatMap((term) =>
            term.courses
                .filter((course) => !course.fixed)
                .map((course) => ({ courseCode: course.courseCode, termKey: term.key })),
        ),
        ...plan.unassigned.map((course) => ({ courseCode: course.courseCode, termKey: null })),
    ];
}

export interface GraduationPlanListItem {
    id: string;
    status: "draft" | "submitted" | "accepted";
    student: { studentId: string; fullName: string; major: string };
    advisor: { id: string; fullName: string; email: string };
    submittedAt: string | null;
    savedAt: string;
    submissionCount: number;
    lastReview: {
        decision: "accepted" | "rejected";
        responseNote: string;
        decidedAt: string | null;
        coordinator: { id: string; fullName: string } | null;
    } | null;
}

export interface GraduationPlanListResponse {
    items: GraduationPlanListItem[];
    total: number;
    page: number;
    pageSize: number;
    advisorOptions: { id: string; fullName: string; email: string }[];
}

export interface GraduationPlanFilters {
    scope?: "drafts" | "submitted";
    status?: "submitted" | "accepted";
    advisor?: string;
    submittedFrom?: string;
    submittedTo?: string;
    search?: string;
    page?: number;
    pageSize?: number;
}

export function listGraduationPlans(filters: GraduationPlanFilters = {}) {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== "") params.set(key, String(value));
    });
    const query = params.toString();
    return apiRequest<GraduationPlanListResponse>(`/graduation-plans${query ? `?${query}` : ""}`);
}

export interface GraduationPlanDetail {
    id: string;
    status: "draft" | "submitted" | "accepted";
    student: PlanStudent;
    advisor: { id: string; fullName: string; email: string };
    submittedAt: string | null;
    submissionCount: number;
    plan: GraduationPlan;
    reviewHistory: {
        decision: "accepted" | "rejected";
        responseNote: string;
        decidedAt: string;
        submissionNumber: number;
        coordinator: { id: string; fullName: string; email: string } | null;
    }[];
}

export function getGraduationPlanDetail(planId: string) {
    return apiRequest<GraduationPlanDetail>(`/graduation-plans/${encodeURIComponent(planId)}`);
}

export function decideGraduationPlan(
    planId: string,
    decision: "accepted" | "rejected",
    responseNote: string,
) {
    return apiRequest<{
        id: string;
        status: "draft" | "accepted";
        decision: "accepted" | "rejected";
        responseNote: string;
        decidedAt: string;
    }>(`/graduation-plans/${encodeURIComponent(planId)}/decision`, {
        method: "POST",
        body: { decision, responseNote },
    });
}
