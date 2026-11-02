/**
 * What the sync needs from an external calendar. Adding Microsoft Outlook means
 * writing one more implementation of CalendarProvider and registering it in
 * providers/index.ts; the routes, models and sync logic stay as they are.
 */
export interface CalendarEventPayload {
    summary: string;
    description: string;
    location: string;
    /** Wall-clock time in `timeZone`, e.g. 2026-10-04T08:15:00. */
    startLocal: string;
    endLocal: string;
    timeZone: string;
    recurrence: string[];
}

export interface ProviderTokens {
    accessToken: string;
    /** Providers may leave this out on refresh, which keeps the existing one. */
    refreshToken?: string;
    expiresAt: Date;
    scope?: string;
}

export interface ProviderGrant extends ProviderTokens {
    accountEmail?: string;
}

/**
 * - expired: the access token was refused; a refresh may fix it.
 * - revoked: the student's permission is gone; they have to reconnect.
 * - not_found: the event or calendar no longer exists.
 * - conflict: an event with this id already exists.
 * - rate_limited: still throttled after retrying.
 * - unavailable: network failure or a provider-side error.
 */
export type ProviderErrorKind =
    | "expired"
    | "revoked"
    | "not_found"
    | "conflict"
    | "rate_limited"
    | "unavailable";

/** Carries no provider response text, so tokens and account data cannot leak into logs. */
export class CalendarProviderError extends Error {
    constructor(
        readonly kind: ProviderErrorKind,
        message: string,
    ) {
        super(message);
        this.name = "CalendarProviderError";
    }
}

export interface CalendarProvider {
    readonly id: string;
    readonly label: string;
    isConfigured(): boolean;

    buildAuthorizationUrl(input: { state: string; codeChallenge: string }): string;
    /** Throws "revoked" when the required calendar permission was not granted. */
    exchangeCode(input: { code: string; codeVerifier: string }): Promise<ProviderGrant>;
    refreshAccessToken(refreshToken: string): Promise<ProviderTokens>;
    revokeToken(token: string): Promise<void>;

    createCalendar(accessToken: string, input: { name: string; timeZone: string }): Promise<string>;
    calendarExists(accessToken: string, calendarId: string): Promise<boolean>;
    deleteCalendar(accessToken: string, calendarId: string): Promise<void>;

    createEvent(
        accessToken: string,
        calendarId: string,
        eventId: string,
        event: CalendarEventPayload,
    ): Promise<void>;
    updateEvent(
        accessToken: string,
        calendarId: string,
        eventId: string,
        event: CalendarEventPayload,
    ): Promise<void>;
    /** Succeeds when the event is already gone. */
    deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void>;
}
