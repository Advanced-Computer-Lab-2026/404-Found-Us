import { env } from "../../../config/env.js";
import { isTokenEncryptionConfigured } from "../tokenCrypto.js";
import {
    CalendarProviderError,
    type CalendarEventPayload,
    type CalendarProvider,
    type ProviderGrant,
    type ProviderTokens,
} from "./types.js";

const AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

// The narrowest scope that works: we may only touch calendars this app created,
// so the student's personal calendars and events stay out of reach. "email" is
// there only to show which account is connected.
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const SCOPES = `openid email ${CALENDAR_SCOPE}`;

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const MAX_BACKOFF_MS = 8_000;
const RATE_LIMIT_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded"]);

function redirectUri(): string {
    return (
        env.GOOGLE_REDIRECT_URI ?? `http://localhost:${env.PORT}/api/calendar/google/callback`
    );
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number, retryAfter: string | null): number {
    const seconds = retryAfter === null ? Number.NaN : Number(retryAfter);
    const wanted = Number.isFinite(seconds) ? seconds * 1000 : 500 * 2 ** attempt;
    return Math.min(wanted, MAX_BACKOFF_MS);
}

async function send(url: string, init: RequestInit): Promise<Response> {
    try {
        return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
        throw new CalendarProviderError("unavailable", "Could not reach Google Calendar.");
    }
}

function errorReason(body: unknown): string | undefined {
    const error = (body as { error?: { errors?: { reason?: string }[] } } | null)?.error;
    return error?.errors?.[0]?.reason;
}

/**
 * One Calendar API call. Rate limits and provider-side errors are retried with
 * backoff; everything else maps straight to a CalendarProviderError.
 */
async function calendarRequest(
    accessToken: string,
    method: string,
    path: string,
    body?: unknown,
): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
        const response = await send(`${CALENDAR_API}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${accessToken}`,
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

        if (response.ok) {
            return response.status === 204 ? null : await response.json().catch(() => null);
        }

        const parsed: unknown = await response.json().catch(() => null);
        const rateLimited =
            response.status === 429 ||
            (response.status === 403 && RATE_LIMIT_REASONS.has(errorReason(parsed) ?? ""));

        if (rateLimited || response.status >= 500) {
            if (attempt + 1 < MAX_ATTEMPTS) {
                await sleep(backoffMs(attempt, response.headers.get("retry-after")));
                continue;
            }
            throw rateLimited
                ? new CalendarProviderError(
                      "rate_limited",
                      "Google Calendar is limiting requests right now. Please try again in a few minutes.",
                  )
                : new CalendarProviderError("unavailable", "Google Calendar is unavailable.");
        }

        switch (response.status) {
            case 401:
                throw new CalendarProviderError("expired", "Google refused the access token.");
            case 403:
                throw new CalendarProviderError(
                    "revoked",
                    "Google no longer allows access to your calendar.",
                );
            case 404:
            case 410:
                throw new CalendarProviderError("not_found", "Not found on Google Calendar.");
            case 409:
                throw new CalendarProviderError("conflict", "That event already exists.");
            default:
                throw new CalendarProviderError("unavailable", "Google Calendar rejected the request.");
        }
    }
}

function toGoogleEvent(eventId: string, event: CalendarEventPayload) {
    return {
        id: eventId,
        summary: event.summary,
        description: event.description,
        location: event.location,
        start: { dateTime: event.startLocal, timeZone: event.timeZone },
        end: { dateTime: event.endLocal, timeZone: event.timeZone },
        recurrence: event.recurrence,
        // Restores an event the student deleted, which Google keeps as cancelled.
        status: "confirmed",
    };
}

interface TokenResponse {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
    error?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
    const response = await send(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: env.GOOGLE_CLIENT_ID ?? "",
            client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
            ...params,
        }),
    });

    const body = (await response.json().catch(() => ({}))) as TokenResponse;
    if (response.ok && body.access_token) return body;

    if (body.error === "invalid_grant") {
        throw new CalendarProviderError("revoked", "Google no longer accepts this authorization.");
    }
    throw new CalendarProviderError("unavailable", "Could not get a token from Google.");
}

function toTokens(body: TokenResponse): ProviderTokens {
    return {
        accessToken: body.access_token!,
        ...(body.refresh_token ? { refreshToken: body.refresh_token } : {}),
        expiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000),
        ...(body.scope ? { scope: body.scope } : {}),
    };
}

/** The id token came straight from Google's token endpoint over TLS, so it is trusted as is. */
function emailFromIdToken(idToken: string | undefined): string | undefined {
    const payload = idToken?.split(".")[1];
    if (!payload) return undefined;
    try {
        const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
            email?: unknown;
        };
        return typeof claims.email === "string" ? claims.email : undefined;
    } catch {
        return undefined;
    }
}

export const googleCalendarProvider: CalendarProvider = {
    id: "google",
    label: "Google Calendar",

    isConfigured() {
        return Boolean(
            env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && isTokenEncryptionConfigured(),
        );
    },

    buildAuthorizationUrl({ state, codeChallenge }) {
        const params = new URLSearchParams({
            client_id: env.GOOGLE_CLIENT_ID ?? "",
            redirect_uri: redirectUri(),
            response_type: "code",
            scope: SCOPES,
            // Offline access with a forced consent screen, so we always get a
            // refresh token and can sync after the access token expires.
            access_type: "offline",
            prompt: "consent",
            state,
            code_challenge: codeChallenge,
            code_challenge_method: "S256",
        });
        return `${AUTHORIZATION_URL}?${params.toString()}`;
    },

    async exchangeCode({ code, codeVerifier }): Promise<ProviderGrant> {
        const body = await tokenRequest({
            grant_type: "authorization_code",
            code,
            code_verifier: codeVerifier,
            redirect_uri: redirectUri(),
        });

        // Google's consent screen lets people untick individual permissions.
        if (!(body.scope ?? "").split(" ").includes(CALENDAR_SCOPE)) {
            throw new CalendarProviderError(
                "revoked",
                "Calendar access was not granted on the Google consent screen.",
            );
        }

        const accountEmail = emailFromIdToken(body.id_token);
        return { ...toTokens(body), ...(accountEmail ? { accountEmail } : {}) };
    },

    async refreshAccessToken(refreshToken) {
        return toTokens(
            await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken }),
        );
    },

    async revokeToken(token) {
        const response = await send(REVOKE_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ token }),
        });
        // Google answers 400 for a token that is already invalid, which is the goal anyway.
        if (!response.ok && response.status !== 400) {
            throw new CalendarProviderError("unavailable", "Could not revoke the Google token.");
        }
    },

    async createCalendar(accessToken, { name, timeZone }) {
        const created = (await calendarRequest(accessToken, "POST", "/calendars", {
            summary: name,
            timeZone,
        })) as { id?: string } | null;
        if (!created?.id) {
            throw new CalendarProviderError("unavailable", "Google did not return a calendar.");
        }
        return created.id;
    },

    async calendarExists(accessToken, calendarId) {
        try {
            await calendarRequest(
                accessToken,
                "GET",
                `/calendars/${encodeURIComponent(calendarId)}`,
            );
            return true;
        } catch (error) {
            if (error instanceof CalendarProviderError && error.kind === "not_found") return false;
            throw error;
        }
    },

    async deleteCalendar(accessToken, calendarId) {
        try {
            await calendarRequest(
                accessToken,
                "DELETE",
                `/calendars/${encodeURIComponent(calendarId)}`,
            );
        } catch (error) {
            if (error instanceof CalendarProviderError && error.kind === "not_found") return;
            throw error;
        }
    },

    async createEvent(accessToken, calendarId, eventId, event) {
        await calendarRequest(
            accessToken,
            "POST",
            `/calendars/${encodeURIComponent(calendarId)}/events`,
            toGoogleEvent(eventId, event),
        );
    },

    async updateEvent(accessToken, calendarId, eventId, event) {
        await calendarRequest(
            accessToken,
            "PUT",
            `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
            toGoogleEvent(eventId, event),
        );
    },

    async deleteEvent(accessToken, calendarId, eventId) {
        try {
            await calendarRequest(
                accessToken,
                "DELETE",
                `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
            );
        } catch (error) {
            if (error instanceof CalendarProviderError && error.kind === "not_found") return;
            throw error;
        }
    },
};
