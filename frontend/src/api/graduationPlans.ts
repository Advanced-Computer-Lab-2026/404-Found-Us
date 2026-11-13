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
    status: "draft" | "submitted";
    savedAt: string;
    submittedAt: string | null;
}

export interface GraduationPlanResponse {
    student: PlanStudent;
    saved?: SavedPlan | null;
    plan: GraduationPlan;
}

export interface Placement {
    courseCode: string;
    termKey: string | null;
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

export function getGraduationPlanStudents(): Promise<PlanListStudent[]> {
    return apiRequest("/graduation-plans/students");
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
