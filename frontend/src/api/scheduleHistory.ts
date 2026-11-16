import { apiRequest } from "./client.ts";

// Req 123: history of schedule processing and reopening actions
// (Coordinator and Administrator only).
export interface ScheduleHistoryEntry {
    id: string;
    studentId: string;
    action: "Processed" | "Reopened";
    scheduleVersion: number;
    reason: string | null;
    staffFullName: string;
    staffEmail: string;
    staffRole: "Advisor" | "Coordinator";
    dateTime: string;
}

export interface ScheduleHistoryMeeting {
    courseCode: string;
    courseName: string;
    sessionType: string;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
}

export interface ScheduleHistoryVersion extends ScheduleHistoryEntry {
    // null when the entry was recorded before the schedule copy was kept.
    schedule: {
        registeredCourses: { courseCode: string; courseName: string; creditHours: number }[];
        meetings: ScheduleHistoryMeeting[];
    } | null;
}

export interface ScheduleHistoryPagination {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}

export interface ScheduleHistoryStudent {
    studentId: string;
    fullName: string | null;
    email: string | null;
    entryCount: number;
    // True when the search matched a staff member somewhere in the history.
    matchedStaff: boolean;
    latest: ScheduleHistoryEntry;
}

interface ScheduleHistoryQuery {
    search?: string;
    page?: number;
    pageSize?: number;
}

const BASE = "/advising-schedules/schedule-history";

function queryString({ search, page, pageSize }: ScheduleHistoryQuery): string {
    const params = new URLSearchParams();
    if (search?.trim()) params.set("search", search.trim());
    if (page) params.set("page", String(page));
    if (pageSize) params.set("pageSize", String(pageSize));
    const query = params.toString();
    return query ? `?${query}` : "";
}

// One row per advising student, with their most recent history entry.
export function getScheduleHistory(query: ScheduleHistoryQuery = {}): Promise<{
    students: ScheduleHistoryStudent[];
    pagination: ScheduleHistoryPagination;
}> {
    return apiRequest(`${BASE}${queryString(query)}`);
}

// One student's versions, newest first, each with the schedule at that time.
export function getStudentScheduleHistory(
    studentId: string,
    query: ScheduleHistoryQuery = {},
): Promise<{
    student: { studentId: string; fullName: string; email: string };
    // The student's newest entry overall, whatever the search or page.
    latestEntryId: string | null;
    entries: ScheduleHistoryVersion[];
    pagination: ScheduleHistoryPagination;
}> {
    return apiRequest(`${BASE}/students/${encodeURIComponent(studentId)}${queryString(query)}`);
}
