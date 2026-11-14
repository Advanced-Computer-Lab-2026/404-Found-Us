import { apiRequest } from "./client.ts";

export type SessionType = "lecture" | "tutorial" | "lab";

export interface ScheduleMeeting {
    sourceIndex?: number;
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    instructor?: string | null;
}

export interface ScheduleWeekDay {
    day: string;
    isDayOff: boolean;
}

export interface MissingSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    assigned: number;
    required: number;
}

export interface RequiredSession {
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    slotCount: number;
}

export interface MeetingSlot {
    day: string;
    startTime: string;
    endTime: string;
    location: string;
}

export interface ScheduleRevisionComment {
    body: string;
    createdAt: string;
}

export interface WeeklySchedule {
    bachelorProjects?: {courseCode:string;courseName:string;creditHours:number;season:string;instructors:{fullName:string;email:string}[];arrangement:string}[];
    projectOnly?: boolean;
    student: {
        studentId?: string;
        fullName: string;
        email: string;
        role: string;
        major?: string;
        currentSemester?: number;
    };
    term: {
        id: string;
        name: string;
        academicYear: string;
        season: string;
    };
    kind: "standard" | "advising";
    status: "draft" | "ready_for_review" | "processed";
    statusLabel: string;
    readOnly: boolean;
    canEdit?: boolean;
    canRespond?: boolean;
    revisionComments: ScheduleRevisionComment[];
    week: ScheduleWeekDay[];
    daysOff: string[];
    meetings: ScheduleMeeting[];
    blockingIssues?: string[];
    missingSessions?: MissingSession[];
    requiredSessions?: RequiredSession[];
    offeringDataWarnings?: string[];
    canMarkReadyForReview?: boolean;
    // Req 58: Advisor/Coordinator only; where the draft misses the student's preferences
    preferenceConflicts?: UnmetPreference[];
    advisingWarnings?: string[];
}

export interface ScheduleStudent {
    studentId?: string;
    fullName: string;
    email: string;
    role: string;
    major?: string;
    currentSemester?: number;
    scheduleStatus?: string;
    schedulePhase?: "draft" | "ready_for_review" | "processed" | null;
    visibleToStudent?: boolean;
}

export function getMySchedule(): Promise<WeeklySchedule> {
    return apiRequest("/schedules/me");
}

export function listScheduleStudents(search: string): Promise<{ students: ScheduleStudent[] }> {
    const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
    return apiRequest(`/schedules/students${query}`);
}

export function getStudentSchedule(studentId: string): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}`);
}

export function continueCourseDraftToSlots(studentId: string, termId: string): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/from-course-draft`, {
        method: "POST", body: { termId },
    });
}

export function createAdvisingSchedule(studentId: string): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}`, { method: "POST" });
}

export interface RecommendedCourse {
    courseCode: string;
    courseName: string;
    creditHours: number;
    recommendedSemester: number;
    priority: "failed" | "not_taken";
    missingPrerequisites: string[];
    hasOffering: boolean;
    sessions: ScheduleMeeting[];
}

export function getScheduleRecommendations(
    studentId: string,
): Promise<{ courses: RecommendedCourse[] }> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/recommendations`);
}

export function addScheduleCourse(studentId: string, courseCode: string): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/courses`, {
        method: "POST",
        body: { courseCode },
    });
}

export function acceptMySchedule(): Promise<WeeklySchedule> {
    return apiRequest("/schedules/me/accept", { method: "POST" });
}

export function requestScheduleChange(comment: string): Promise<{
    message: string;
    status: "draft";
    comment: string;
}> {
    return apiRequest("/schedules/me/change-request", {
        method: "POST",
        body: { comment },
    });
}

export function markScheduleReadyForReview(studentId: string): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/ready-for-review`, {
        method: "PATCH",
    });
}

export function updateScheduleMeeting(
    studentId: string,
    meetingIndex: number,
    slot: MeetingSlot,
): Promise<WeeklySchedule> {
    return apiRequest(
        `/schedules/students/${encodeURIComponent(studentId)}/meetings/${meetingIndex}`,
        { method: "PATCH", body: slot },
    );
}

// Req 57: scheduling preferences the advising student submits before the deadline
export type PreferenceCategory =
    | "preferredDays"
    | "avoidedDays"
    | "preferredTimeRanges"
    | "avoidedTimeRanges"
    | "preferredGroups"
    | "desiredDaysOff";

export interface SchedulingPreferencesInput {
    preferredDays: string[];
    avoidedDays: string[];
    preferredTimeRanges: string[];
    avoidedTimeRanges: string[];
    preferredGroups: string[];
    desiredDaysOff: string[];
    priorityOrder: PreferenceCategory[];
    notes: string;
}

export interface SavedSchedulingPreferences extends SchedulingPreferencesInput {
    updatedAt: string;
}

export interface MyPreferences {
    term: {
        id: string;
        name: string;
        academicYear: string;
        season: string;
    };
    advisingDeadline: string | null;
    isOpen: boolean;
    preferences: SavedSchedulingPreferences | null;
    // Avoided days or times the released schedule still uses (empty while hidden)
    unmetPreferences: UnmetPreference[];
}

export interface UnmetPreference {
    preference: "desiredDaysOff" | "avoidedDays" | "avoidedTimeRanges";
    value: string;
    sessions: {
        courseCode: string;
        sessionType: SessionType;
        day: string;
        startTime: string;
        endTime: string;
    }[];
    message: string;
}

export function getMyPreferences(): Promise<MyPreferences> {
    return apiRequest("/schedules/me/preferences");
}

export function saveMyPreferences(
    preferences: SchedulingPreferencesInput,
): Promise<SavedSchedulingPreferences> {
    return apiRequest("/schedules/me/preferences", { method: "PUT", body: preferences });
}

export function addScheduleMeeting(
    studentId: string,
    meeting: MeetingSlot & { courseCode: string; sessionType: SessionType; groupNumber?: number },
): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/meetings`, {
        method: "POST",
        body: meeting,
    });
}
