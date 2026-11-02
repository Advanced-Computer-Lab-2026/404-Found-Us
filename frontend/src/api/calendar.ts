import { apiRequest } from "./client.ts";

export interface CalendarConnectionStatus {
    accountEmail: string | null;
    needsReconnect: boolean;
    lastSyncStatus: "never" | "success" | "failed";
    lastSyncedAt: string | null;
    lastSyncAttemptAt: string | null;
    lastSyncError: string | null;
    syncing: boolean;
    eventCount: number;
    /** Null when the current schedule cannot be read. */
    upToDate: boolean | null;
}

export interface CalendarProviderStatus {
    id: string;
    label: string;
    /** False when the server has no credentials for it yet. */
    available: boolean;
    comingSoon: boolean;
    connection: CalendarConnectionStatus | null;
}

export interface CalendarIntegrationStatus {
    timeZone: string;
    schedule: {
        syncable: boolean;
        message: string | null;
        termName: string | null;
        teachingStart: string | null;
        teachingEnd: string | null;
        sessionCount: number;
    };
    providers: CalendarProviderStatus[];
}

export function getCalendarStatus(): Promise<CalendarIntegrationStatus> {
    return apiRequest("/calendar");
}

export function startCalendarConnection(provider: string): Promise<{ authorizationUrl: string }> {
    return apiRequest(`/calendar/${provider}/connect`, { method: "POST" });
}

export function syncCalendar(provider: string): Promise<{ connection: CalendarConnectionStatus }> {
    return apiRequest(`/calendar/${provider}/sync`, { method: "POST" });
}

export function disconnectCalendar(
    provider: string,
): Promise<{ calendarRemoved: boolean; tokenRevoked: boolean }> {
    return apiRequest(`/calendar/${provider}/connection`, { method: "DELETE" });
}
