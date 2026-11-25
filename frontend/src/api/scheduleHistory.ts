import { API_BASE_URL, ApiError, apiRequest } from "./client.ts";
import type { SessionType } from "./schedules.ts";

// Req 123-126: history of schedule processing and reopening actions
// (Coordinator and Administrator only).
export type ScheduleHistoryAction = "Processed" | "Reopened";

export interface ScheduleHistoryEntry {
    id: string;
    studentId: string;
    action: ScheduleHistoryAction;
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
    sessionType: SessionType;
    groupNumber: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    /** Not kept in past versions; the live schedule has it. */
    instructor?: string | null;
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
    // How many of the student's entries match the search and filters.
    entryCount: number;
    // True when the search matched a staff member in the history.
    matchedStaff: boolean;
    // The student's most recent entry that matches the search and filters.
    latest: ScheduleHistoryEntry;
}

// Req 124 and 125: the search text, the action type and an inclusive date
// range (yyyy-mm-dd). Empty values mean "no filter".
export interface ScheduleHistoryFilters {
    search?: string;
    action?: ScheduleHistoryAction | "";
    from?: string;
    to?: string;
}

interface ScheduleHistoryQuery extends ScheduleHistoryFilters {
    page?: number;
    pageSize?: number;
    studentId?: string;
    timeZone?: string;
}

const BASE = "/advising-schedules/schedule-history";

function queryString(query: ScheduleHistoryQuery): string {
    const params = new URLSearchParams();
    if (query.search?.trim()) params.set("search", query.search.trim());
    if (query.action) params.set("action", query.action);
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    if (query.studentId) params.set("studentId", query.studentId);
    if (query.timeZone) params.set("timeZone", query.timeZone);
    const text = params.toString();
    return text ? `?${text}` : "";
}

// One row per advising student, with their most recent matching entry.
export function getScheduleHistory(
    query: ScheduleHistoryFilters & { page?: number; pageSize?: number } = {},
): Promise<{
    students: ScheduleHistoryStudent[];
    pagination: ScheduleHistoryPagination;
}> {
    return apiRequest(`${BASE}${queryString(query)}`);
}

// One student's versions, newest first, each with the schedule at that time.
export function getStudentScheduleHistory(
    studentId: string,
    query: ScheduleHistoryFilters & { page?: number; pageSize?: number } = {},
): Promise<{
    student: { studentId: string; fullName: string; email: string };
    // The student's newest entry overall, whatever the search, filters or page.
    latestEntryId: string | null;
    entries: ScheduleHistoryVersion[];
    pagination: ScheduleHistoryPagination;
}> {
    return apiRequest(`${BASE}/students/${encodeURIComponent(studentId)}${queryString(query)}`);
}

// Req 126: download every entry that matches the search and filters as a PDF,
// one line per action. With a studentId it is that student's versions.
export async function downloadScheduleHistoryPdf(
    filters: ScheduleHistoryFilters & { studentId?: string },
): Promise<void> {
    // The viewer's time zone, so the times in the PDF match the ones on screen.
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const res = await fetch(`${API_BASE_URL}${BASE}/export${queryString({ ...filters, timeZone })}`, {
        credentials: "include",
    });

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

    const named = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");

    link.href = url;
    link.download = named?.[1] ?? "schedule-history.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
