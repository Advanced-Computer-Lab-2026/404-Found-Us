import type { Types } from "mongoose";
import { applyAssignedStandardSchedule } from "../schedules/applyAssignedStandardSchedule.js";
import { syncAdvisingScheduleFromOfferings } from "../schedules/schedule.route.js";
import { loadOwnVisibleSchedule } from "../schedules/scheduleQueries.js";
import type { AcademicTermDocument } from "../terms/AcademicTerm.js";
import type { UserDocument } from "../users/User.js";
import {
    buildDesiredEvents,
    externalEventId,
    scheduleHash,
    type DesiredEvent,
} from "./calendarEvents.js";
import { CalendarConnection, type CalendarConnectionDocument } from "./CalendarConnection.js";
import { CalendarEventLink } from "./CalendarEventLink.js";
import { decryptToken, encryptToken } from "./tokenCrypto.js";
import { CalendarProviderError, type CalendarProvider } from "./providers/types.js";

const CALENDAR_NAME = "University schedule";
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
// A crashed sync must not lock a student out for good.
export const SYNC_LOCK_STALE_MS = 10 * 60_000;

/** The schedule cannot be synced yet; nothing was attempted against the provider. */
export class CalendarSyncRefusal extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "CalendarSyncRefusal";
    }
}

export interface SyncableSchedule {
    term: AcademicTermDocument;
    events: DesiredEvent[];
    hash: string;
}

/**
 * The events the student's processed schedule should produce. Goes through the
 * same lookup as the student's own schedule view, so it reads the same meetings
 * they see, including those from an assigned standard schedule.
 */
export async function loadSyncableSchedule(student: UserDocument): Promise<SyncableSchedule> {
    const lookup = await loadOwnVisibleSchedule(student);
    if (!lookup.ok) throw new CalendarSyncRefusal(lookup.status, lookup.error);

    const { term, schedule } = lookup;
    if (schedule.status !== "processed") {
        throw new CalendarSyncRefusal(
            409,
            "Only a processed schedule can be synced. Yours is not final yet.",
        );
    }
    if (!term.teachingStart || !term.teachingEnd) {
        throw new CalendarSyncRefusal(
            409,
            "The teaching period for this term has not been set yet.",
        );
    }

    // Same one-time rebuild GET /schedules/me does, so both show the same sessions.
    if (
        student.role === "Advising Student" &&
        schedule.kind === "advising" &&
        !schedule.meetingsSourcedFromOfferings
    ) {
        await syncAdvisingScheduleFromOfferings(schedule, term._id);
    }

    try {
        await applyAssignedStandardSchedule(schedule, student, term);
    } catch (error) {
        // The assigned template was unpublished or its slots no longer resolve.
        throw new CalendarSyncRefusal(
            409,
            error instanceof Error ? error.message : "Your schedule could not be loaded.",
        );
    }

    const events = buildDesiredEvents({
        termId: term._id,
        teachingStart: term.teachingStart,
        teachingEnd: term.teachingEnd,
        meetings: schedule.meetings,
    });
    // Never read an empty schedule as "remove everything from the calendar".
    if (events.length === 0) {
        throw new CalendarSyncRefusal(409, "Your processed schedule has no sessions to sync yet.");
    }

    return { term, events, hash: scheduleHash(events) };
}

function withTokens(connectionId: Types.ObjectId) {
    return CalendarConnection.findById(connectionId).select("+accessTokenEnc +refreshTokenEnc");
}

async function refreshTokens(
    connection: CalendarConnectionDocument,
    provider: CalendarProvider,
): Promise<string> {
    let refreshToken: string;
    try {
        if (!connection.refreshTokenEnc) throw new Error("No refresh token stored");
        refreshToken = decryptToken(connection.refreshTokenEnc);
    } catch {
        // Missing, or encrypted under a key we no longer have.
        throw new CalendarProviderError("revoked", "Your calendar connection has to be renewed.");
    }

    const tokens = await provider.refreshAccessToken(refreshToken);
    connection.accessTokenEnc = encryptToken(tokens.accessToken);
    connection.accessTokenExpiresAt = tokens.expiresAt;
    if (tokens.refreshToken) connection.refreshTokenEnc = encryptToken(tokens.refreshToken);
    await connection.save();
    return tokens.accessToken;
}

async function currentAccessToken(
    connection: CalendarConnectionDocument,
    provider: CalendarProvider,
): Promise<string> {
    const expiresAt = connection.accessTokenExpiresAt?.getTime() ?? 0;
    if (connection.accessTokenEnc && expiresAt > Date.now() + TOKEN_EXPIRY_MARGIN_MS) {
        try {
            return decryptToken(connection.accessTokenEnc);
        } catch {
            // Fall through: a refresh replaces a token we cannot read.
        }
    }
    return refreshTokens(connection, provider);
}

/** Runs one provider call, refreshing once if the access token turns out to be expired. */
function callerFor(connection: CalendarConnectionDocument, provider: CalendarProvider) {
    return async <T>(call: (accessToken: string) => Promise<T>): Promise<T> => {
        const accessToken = await currentAccessToken(connection, provider);
        try {
            return await call(accessToken);
        } catch (error) {
            if (!(error instanceof CalendarProviderError) || error.kind !== "expired") throw error;
        }

        const refreshed = await refreshTokens(connection, provider);
        try {
            return await call(refreshed);
        } catch (error) {
            if (error instanceof CalendarProviderError && error.kind === "expired") {
                throw new CalendarProviderError(
                    "revoked",
                    "Your calendar connection has to be renewed.",
                );
            }
            throw error;
        }
    };
}

async function reconcileEvents(
    connection: CalendarConnectionDocument,
    provider: CalendarProvider,
    syncable: SyncableSchedule,
    call: ReturnType<typeof callerFor>,
    calendarId: string,
): Promise<void> {
    const links = await CalendarEventLink.find({ connectionId: connection._id });
    const wanted = new Map(syncable.events.map((event) => [event.meetingKey, event]));

    // Removed or cancelled sessions, including anything left from an earlier term.
    for (const link of links) {
        if (wanted.has(link.meetingKey)) continue;
        await call((token) => provider.deleteEvent(token, calendarId, link.externalEventId));
        await link.deleteOne();
    }

    const linkByKey = new Map(links.map((link) => [link.meetingKey, link]));
    for (const event of syncable.events) {
        const link = linkByKey.get(event.meetingKey);
        if (link?.contentHash === event.contentHash) continue;

        const eventId = link?.externalEventId ?? externalEventId(connection._id, event.meetingKey);

        if (link) {
            try {
                await call((token) =>
                    provider.updateEvent(token, calendarId, eventId, event.payload),
                );
            } catch (error) {
                if (!(error instanceof CalendarProviderError) || error.kind !== "not_found") {
                    throw error;
                }
                await call((token) =>
                    provider.createEvent(token, calendarId, eventId, event.payload),
                );
            }
        } else {
            try {
                await call((token) =>
                    provider.createEvent(token, calendarId, eventId, event.payload),
                );
            } catch (error) {
                // Created by a sync that died before recording it: take it over.
                if (!(error instanceof CalendarProviderError) || error.kind !== "conflict") {
                    throw error;
                }
                await call((token) =>
                    provider.updateEvent(token, calendarId, eventId, event.payload),
                );
            }
        }

        // Saved after each event, so a failed sync resumes where it stopped.
        await CalendarEventLink.updateOne(
            { connectionId: connection._id, meetingKey: event.meetingKey },
            {
                $set: {
                    userId: connection.userId,
                    termId: syncable.term._id,
                    externalEventId: eventId,
                    contentHash: event.contentHash,
                },
            },
            { upsert: true },
        );
    }
}

/** The dedicated calendar, recreated if the student deleted it from their account. */
async function ensureCalendar(
    connection: CalendarConnectionDocument,
    provider: CalendarProvider,
    syncable: SyncableSchedule,
    call: ReturnType<typeof callerFor>,
): Promise<string> {
    const existing = connection.externalCalendarId;
    if (existing && (await call((token) => provider.calendarExists(token, existing)))) {
        return existing;
    }

    const calendarId = await call((token) =>
        provider.createCalendar(token, {
            name: CALENDAR_NAME,
            timeZone: syncable.events[0]!.payload.timeZone,
        }),
    );
    // Its events went with the old calendar, so nothing we recorded still holds.
    await CalendarEventLink.deleteMany({ connectionId: connection._id });
    connection.externalCalendarId = calendarId;
    await connection.save();
    return calendarId;
}

function failureMessage(error: unknown): string {
    if (error instanceof CalendarProviderError) return error.message;
    return "Something went wrong while syncing your schedule.";
}

export class CalendarSyncInProgress extends Error {}

/**
 * Makes the external calendar match the processed schedule: creates what is
 * missing, updates what changed, removes what is gone and leaves the rest alone,
 * so running it repeatedly never produces duplicates.
 */
export async function syncConnection(
    student: UserDocument,
    connectionId: Types.ObjectId,
    provider: CalendarProvider,
): Promise<CalendarConnectionDocument> {
    const syncable = await loadSyncableSchedule(student);

    const now = new Date();
    const locked = await CalendarConnection.findOneAndUpdate(
        {
            _id: connectionId,
            $or: [
                { syncStartedAt: null },
                { syncStartedAt: { $lt: new Date(now.getTime() - SYNC_LOCK_STALE_MS) } },
            ],
        },
        { $set: { syncStartedAt: now } },
    );
    if (!locked) throw new CalendarSyncInProgress("A sync is already running");

    const connection = (await withTokens(connectionId))!;
    connection.lastSyncAttemptAt = now;

    try {
        const call = callerFor(connection, provider);
        const calendarId = await ensureCalendar(connection, provider, syncable, call);
        await reconcileEvents(connection, provider, syncable, call, calendarId);

        connection.lastSyncStatus = "success";
        connection.lastSyncedAt = new Date();
        connection.lastSyncError = null;
        connection.syncedScheduleHash = syncable.hash;
    } catch (error) {
        connection.lastSyncStatus = "failed";
        connection.lastSyncError = failureMessage(error);
        // Tokens the provider no longer accepts are useless, so they are deleted.
        if (error instanceof CalendarProviderError && error.kind === "revoked") {
            connection.needsReconnect = true;
            connection.accessTokenEnc = null;
            connection.refreshTokenEnc = null;
            connection.accessTokenExpiresAt = null;
            connection.lastSyncError =
                "Your calendar permission has expired or was revoked. Please reconnect.";
        }
    }

    connection.syncStartedAt = null;
    await connection.save();
    return connection;
}

/**
 * Removes the integration. The dedicated calendar and the tokens are removed at
 * the provider when possible, but our own records always go, so disconnecting
 * works even if the student already revoked access on the provider's side.
 */
export async function disconnectConnection(
    connectionId: Types.ObjectId,
    provider: CalendarProvider,
): Promise<{ calendarRemoved: boolean; tokenRevoked: boolean }> {
    const connection = (await withTokens(connectionId))!;
    let calendarRemoved = !connection.externalCalendarId;
    let tokenRevoked = false;

    try {
        const calendarId = connection.externalCalendarId;
        if (calendarId && provider.isConfigured() && !connection.needsReconnect) {
            await callerFor(connection, provider)((token) =>
                provider.deleteCalendar(token, calendarId),
            );
            calendarRemoved = true;
        }
    } catch {
        // Reported to the student through calendarRemoved.
    }

    try {
        // Revoking the refresh token also ends the access tokens issued from it.
        const stored = connection.refreshTokenEnc ?? connection.accessTokenEnc;
        if (stored) {
            await provider.revokeToken(decryptToken(stored));
            tokenRevoked = true;
        }
    } catch {
        // The stored copy is deleted below either way.
    }

    await CalendarEventLink.deleteMany({ connectionId });
    await CalendarConnection.deleteOne({ _id: connectionId });
    return { calendarRemoved, tokenRevoked };
}
