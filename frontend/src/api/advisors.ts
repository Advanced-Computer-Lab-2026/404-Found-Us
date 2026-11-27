
import { API_BASE_URL, ApiError, apiRequest } from "./client.ts";

export interface AssignedAdvisor {
    id: string;
    fullName: string;
    email: string;
}

export interface AdvisingStudent {
    studentId: string;
    fullName: string;
    email: string;
    major: "CS" | "DMET";
    currentSemester: number;
    advisingReasons: string[];
    assignedAdvisor: AssignedAdvisor | null;
    workflowStatus: string;
    blockingStep: string;
    lastUpdated: string;
}

// Req 59: Credit-hour allowance returned by the backend
export interface CreditAllowance {
    standardHours: number;
    allowedHours: number;
    isOnProbation: boolean;
}
export interface BachelorProjectEligibility {
    eligible: boolean;
    completedRequiredCourses: boolean;
    englishCoursesCompleted: boolean;
    unresolvedFailedCourses: number;
    missingCourses: string[];
    missingEnglishCourses: string[];
    reason: string;
}

export interface AdvisingStudentDetails extends AdvisingStudent {
    academicStanding: "Good Academic Standing" | "Probation";
    pendingRequestTypes: string[];

    // Req 59: Credit-hour allowance
    creditAllowance: CreditAllowance | null;
    creditAllowanceError: string | null;

    // Req 59: Schedule status
    scheduleStatus: string;

    // Req 59: Bachelor Project Eligibility
    bachelorProjectEligibility: BachelorProjectEligibility;
}


export interface AdvisingStudentFilters {
    search?: string;
    advisor?: string;
    major?: "CS" | "DMET";
    advisingReason?: string;
    scheduleStatus?: string;
    pendingRequestType?: string;
}

export function getAdvisingStudents(
    filters: AdvisingStudentFilters = {},
): Promise<AdvisingStudent[]> {
    const params = new URLSearchParams();

    if (filters.search) {
        params.set("search", filters.search);
    }

    if (filters.advisor) {
        params.set("advisor", filters.advisor);
    }

    if (filters.major) {
        params.set("major", filters.major);
    }

    if (filters.advisingReason) {
        params.set("advisingReason", filters.advisingReason);
    }

    if (filters.scheduleStatus) {
        params.set("scheduleStatus", filters.scheduleStatus);
    }

    if (filters.pendingRequestType) {
        params.set("pendingRequestType", filters.pendingRequestType);
    }

    const query = params.toString();

    return apiRequest(`/advisors/advising-students${query ? `?${query}` : ""}`);
}

export function getAdvisingStudent(studentId: string): Promise<AdvisingStudentDetails> {
    return apiRequest(`/advisors/advising-students/${encodeURIComponent(studentId)}`);
}

export interface Advisor {
    id: string;
    fullName: string;
    email: string;
}

export function getAdvisors(): Promise<Advisor[]> {
    return apiRequest("/advisors");
}

export interface SchedulingPreferences {
    preferredDays: string[];
    avoidedDays: string[];
    preferredTimeRanges: string[];
    avoidedTimeRanges: string[];
    preferredGroups: string[];
    desiredDaysOff: string[];
    priorityOrder: string[];
    notes: string;
    updatedAt: string;
}

// Req 58: latest submitted preferences, or null if none were submitted
export function getAdvisingStudentPreferences(
    studentId: string,
): Promise<SchedulingPreferences | null> {
    return apiRequest(`/advisors/advising-students/${encodeURIComponent(studentId)}/preferences`);
}

export type MandatoryCourseRemovalStatus = "Pending" | "Approved" | "Rejected";

export interface MandatoryCourseCandidate {
    courseId: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    status: "failed" | "unattended";
    hasPendingRemovalRequest?: boolean;
    removalRequestStatus: MandatoryCourseRemovalStatus | null;
}

// Req 61: failed and unattended courses as mandatory-course candidates
export function getMandatoryCourseCandidates(
    studentId: string,
): Promise<MandatoryCourseCandidate[]> {
    return apiRequest(
        `/advisors/advising-students/${encodeURIComponent(studentId)}/mandatory-courses`,
    );
}

export function getMandatoryCourseRemovalReasons(studentId: string, courseId: string) {
    return apiRequest<{ reasons: string[] }>(
        `/advisors/advising-students/${encodeURIComponent(studentId)}/mandatory-courses/${encodeURIComponent(courseId)}/removal-reasons`,
    );
}

export async function requestMandatoryCourseRemoval(
    studentId: string,
    payload: {
        courseId: string;
        reason: string;
        explanation?: string;
        otherReason?: string;
    },
): Promise<void> {
   await apiRequest(
    `/advisors/advising-students/${encodeURIComponent(studentId)}/mandatory-course-removal-requests`,
    {
        method: "POST",
        body: payload,
    },
);
}

export interface AcademicHistoryCompletedCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    termName: string | null;
    grade: string | null;
}

export interface AcademicHistoryCurrentCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
}

export interface AcademicHistoryRemainingCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    prerequisites: string[];
    offeringSeason: "Winter" | "Spring" | "Summer";
}

export interface AdvisingStudentAcademicHistory {
    studentId: string;
    fullName: string;
    major: "CS" | "DMET";
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
    assignedAdvisor: AssignedAdvisor | null;
    completedCourses: AcademicHistoryCompletedCourse[];
    currentCourses: AcademicHistoryCurrentCourse[];
    remainingCourses: AcademicHistoryRemainingCourse[];
    // Failed or unattended and not passed since
    failedCourses: AcademicHistoryFailedCourse[];
}

export interface AcademicHistoryFailedCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    termName: string | null;
    grade: string | null;
    status: "failed" | "unattended";
}

// Req 54: completed, current, and remaining courses for an advising student
export function getAdvisingStudentAcademicHistory(
    studentId: string,
): Promise<AdvisingStudentAcademicHistory> {
    return apiRequest(
        `/advisors/advising-students/${encodeURIComponent(studentId)}/academic-history`,
    );
}

export interface AdvisingStudentHistoryListItem {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
}

export function getAdvisingStudentsForHistory(): Promise<AdvisingStudentHistoryListItem[]> {
    return apiRequest("/advisors/advising-history");
}

export interface TranscriptCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    grade: string | null;
    status: string;
}

export interface TranscriptTerm {
    season: "Winter" | "Spring" | "Summer" | "First Makeup" | "Second Makeup";
    termName: string;
    courses: TranscriptCourse[];
}

export interface AdvisingStudentTranscript {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;

    assignedAdvisor: {
        _id: string;
        fullName: string;
        email: string;
    } | null;

    academicYears: string[];
    selectedAcademicYear: string | null;
    terms: TranscriptTerm[];
}

export function getAdvisingStudentTranscript(
    studentId: string,
    academicYear?: string,
): Promise<AdvisingStudentTranscript> {
    const query = academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : "";

    return apiRequest(
        `/advisors/advising-students/${encodeURIComponent(studentId)}/transcript${query}`,
    );
}

// Req 56: download one academic year of the transcript as a PDF
export async function downloadAdvisingStudentTranscriptPdf(
    studentId: string,
    academicYear: string,
): Promise<void> {
    const res = await fetch(
        `${API_BASE_URL}/advisors/advising-students/${encodeURIComponent(
            studentId,
        )}/transcript/pdf?academicYear=${encodeURIComponent(academicYear)}`,
        { credentials: "include" },
    );

    if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);
        const message =
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
                ? data.error
                : `Request failed with status ${res.status}`;
        throw new ApiError(res.status, message);
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `transcript-${studentId}-${academicYear.replace("/", "-")}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
export interface MandatoryCourseRemovalRequestDetails {
    id: string;
    course: {
        courseId: string;
        courseCode: string;
        courseName: string;
    };
    reason:
        | "FIRST_MAKEUP_ELIGIBILITY"
        | "SECOND_MAKEUP_ELIGIBILITY"
        | "CREDIT_HOUR_DEFERRAL"
        | "RESTRICTED_COURSE_PAIR"
        | "OTHER";
    explanation: string;
    status: MandatoryCourseRemovalStatus;
    responseNote: string | null;
    createdAt: string;
}

export function getMandatoryCourseRemovalRequest(
    studentId: string,
    courseId: string,
): Promise<MandatoryCourseRemovalRequestDetails> {
    return apiRequest(
        `/advisors/advising-students/${encodeURIComponent(studentId)}` +
        `/mandatory-course-removal-requests/${encodeURIComponent(courseId)}`,
    );
}
