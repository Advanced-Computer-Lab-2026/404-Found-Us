import { apiRequest } from "./client.ts";

export type SessionType = "lecture" | "tutorial" | "lab";

export interface ScheduleMeeting {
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
    canMarkReadyForReview?: boolean;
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

export function addScheduleMeeting(
    studentId: string,
    meeting: MeetingSlot & { courseCode: string; sessionType: SessionType; groupNumber?: number },
): Promise<WeeklySchedule> {
    return apiRequest(`/schedules/students/${encodeURIComponent(studentId)}/meetings`, {
        method: "POST",
        body: meeting,
    });
}
