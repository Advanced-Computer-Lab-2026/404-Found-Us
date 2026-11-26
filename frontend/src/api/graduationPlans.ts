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
    /**
     * Set on a prerequisite the student never completed that a failed course
     * needs first (TA's rule): the failed courses it unlocks.
     */
    prerequisiteFor?: string[];
    /**
     * Set on a regular course freed from its semester because it needs a course
     * still to be placed: its usual semester, and what it has to follow.
     */
    regularSemester?: number;
    waitsFor?: string[];
    /** Term keys where this course is offered. */
    offeredIn: string[];
    /**
     * Term keys where it can be dropped: offered there and its prerequisites
     * done or placed earlier, given the rest of the plan (Req 103).
     */
    placeableIn?: string[];
    /** Set on a regular course: its own semester's term. It moves between terms but never out of the plan. */
    defaultTermKey?: string;
    /** A regular course of a plan semester (it can still be moved between terms). */
    fixed: boolean;
}

export interface PlanTerm {
    key: string;
    season: PlanSeason;
    academicYear: string;
    /** The student's semester then; the Summer is the one after semester 8. */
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
    summary: {
        remainingCourses: number;
        remainingCredits: number;
        assignedCourses: number;
        assignedCredits: number;
    };
    ux_warnings: string[];
    /** Req 107-109: the failed course an approved exit exam stands in for. */
    exitExam?: {
        requestId: string;
        course: UnassignedCourse;
        responseNote: string;
        approvedAt: string;
    };
}

/** Req 108: whether an exit exam can be requested for this plan, and the latest request. */
export interface ExitExamContext {
    eligibility: {
        eligible: boolean;
        reason: string;
        course: { courseCode: string; courseName: string; creditHours: number } | null;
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

export interface PlanStudent {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    academicStanding: string;
}

/** The advisor's stored plan: a private draft, or submitted and read-only. */
/** Req 113: a Coordinator's decision and response note. */
export interface PlanReview {
    outcome: "accepted" | "rejected";
    note: string;
    reviewerName: string;
    reviewedAt: string;
}

/**
 * The advisor's stored plan: a private draft (also what a rejected plan
 * becomes), submitted and awaiting a decision, or accepted.
 */
export interface SavedPlan {
    status: "draft" | "submitted" | "accepted";
    savedAt: string;
    submittedAt: string | null;
    /** The latest decision, if there has been one. */
    lastReview?: PlanReview | null;
}

export interface GraduationPlanResponse {
    student: PlanStudent;
    saved?: SavedPlan | null;
    plan: GraduationPlan;
    /** Sent with the Advisor's own plan; absent on a Coordinator's view. */
    exitExam?: ExitExamContext;
}

export interface Placement {
    courseCode: string;
    termKey: string | null;
}

/**
 * Badge text and color for a stored plan, everywhere it is shown. A draft the
 * Coordinator rejected reads "Returned" so the Advisor knows to fix it.
 */
export function planStatusLabel(saved: Pick<SavedPlan, "status" | "lastReview">): string {
    switch (saved.status) {
        case "draft":
            return saved.lastReview?.outcome === "rejected" ? "Returned" : "Draft";
        case "submitted":
            return "Awaiting decision";
        case "accepted":
            return "Accepted";
        default:
            return String(saved.status);
    }
}

/** Req 111: the statuses a submitted plan can have. */
export const SUBMITTED_PLAN_STATUS_OPTIONS = [
    { value: "submitted", label: "Awaiting decision" },
    { value: "accepted", label: "Accepted" },
];

export interface PlanPerson {
    id: string;
    fullName: string;
    email: string;
}

/** Req 110: a submitted plan in the Advisor's or Coordinator's list. */
export interface SubmittedPlanSummary {
    id: string;
    status: SavedPlan["status"];
    submittedAt: string | null;
    student: (PlanStudent & { email: string }) | null;
    advisor: PlanPerson | null;
    failedCourses: number | null;
    failedCredits: number | null;
    lastReview: PlanReview | null;
}

/** Req 111-112: every field is optional; dates are ISO strings, both ends included. */
export interface SubmittedPlanFilters {
    status?: string;
    advisor?: string;
    from?: string;
    to?: string;
    search?: string;
}

/** Req 110: one submitted plan, exactly as it was submitted. */
export interface SubmittedPlanResponse {
    id: string;
    student: PlanStudent | null;
    advisor: PlanPerson | null;
    saved: SavedPlan;
    plan: GraduationPlan;
}

/** Advisors get the plans they submitted; Coordinators get every submitted plan. */
export function getSubmittedGraduationPlans(
    filters: SubmittedPlanFilters = {},
): Promise<SubmittedPlanSummary[]> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        if (value) params.set(key, value);
    }
    const query = params.toString();
    return apiRequest(`/graduation-plans/submitted${query ? `?${query}` : ""}`);
}

function submittedPath(planId: string): string {
    return `/graduation-plans/submitted/${encodeURIComponent(planId)}`;
}

export function getSubmittedGraduationPlan(planId: string): Promise<SubmittedPlanResponse> {
    return apiRequest(submittedPath(planId));
}

/** Req 114: the signed-in student's own plan, once the Coordinator has accepted it. */
export function getMyGraduationPlan(): Promise<SubmittedPlanResponse> {
    return apiRequest("/graduation-plans/mine");
}

/** Req 113: the student can complete the remaining requirements within one year. */
export function acceptGraduationPlan(
    planId: string,
    note: string,
): Promise<{ id: string; saved: SavedPlan }> {
    return apiRequest(`${submittedPath(planId)}/accept`, { method: "POST", body: { note } });
}

/** Req 113: back to its Advisor as a private draft to correct and resubmit. */
export function rejectGraduationPlan(
    planId: string,
    note: string,
): Promise<{ id: string; saved: SavedPlan }> {
    return apiRequest(`${submittedPath(planId)}/reject`, { method: "POST", body: { note } });
}

/** One of the advisor's 8th-semester students, as listed on the Graduation plans page. */
export interface PlanListStudent {
    studentId: string;
    fullName: string;
    email: string;
    major: string;
    currentSemester: number;
    saved: SavedPlan | null;
}

/** What is left on a plan the Advisor still edits (no plan yet, or a draft). */
export interface PlanProgress {
    studentId: string;
    toPlace: number;
    problems: number;
    complete: boolean;
}

export function getGraduationPlanStudents(): Promise<PlanListStudent[]> {
    return apiRequest("/graduation-plans/students");
}

/** Slower than the list (each plan is worked out in full), so it loads after it. */
export function getGraduationPlanProgress(): Promise<PlanProgress[]> {
    return apiRequest("/graduation-plans/progress");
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
