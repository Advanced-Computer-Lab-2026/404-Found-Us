import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { env } from "../../config/env.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { UNIVERSITY_TIME_ZONE } from "../terms/term.utils.js";
import { User, isStudentRole, type UserDocument } from "../users/User.js";
import { CalendarConnection, type CalendarConnectionDocument } from "./CalendarConnection.js";
import { CalendarEventLink } from "./CalendarEventLink.js";
import {
    CalendarSyncInProgress,
    CalendarSyncRefusal,
    SYNC_LOCK_STALE_MS,
    disconnectConnection,
    loadSyncableSchedule,
    syncConnection,
    type SyncableSchedule,
} from "./calendarSync.js";
import { PLANNED_PROVIDERS, findProvider, listProviders } from "./providers/index.js";
import { CalendarProviderError, type CalendarProvider } from "./providers/types.js";
import { encryptToken } from "./tokenCrypto.js";

export const calendarRouter = Router();

const OAUTH_ATTEMPT_TTL_MS = 10 * 60_000;
const STUDENTS_ONLY = "Only students can connect a calendar";
const NOT_SET_UP = "This calendar provider has not been set up on the server yet";
const RECONNECT = "Your calendar permission has expired or was revoked. Please reconnect.";

function isStudent(user: UserDocument): boolean {
    return isStudentRole(user.role) && Boolean(user.student);
}

/** Answers 404 for an unknown provider, so the handlers can rely on it existing. */
function providerFor(req: Request, res: Response): CalendarProvider | null {
    const provider = findProvider(String(req.params.provider));
    if (!provider) res.status(404).json({ error: "Unknown calendar provider" });
    return provider ?? null;
}

function isSyncRunning(connection: CalendarConnectionDocument): boolean {
    const startedAt = connection.syncStartedAt?.getTime() ?? 0;
    return startedAt > Date.now() - SYNC_LOCK_STALE_MS;
}

function presentConnection(
    connection: CalendarConnectionDocument,
    eventCount: number,
    currentHash: string | null,
) {
    return {
        accountEmail: connection.accountEmail ?? null,
        needsReconnect: connection.needsReconnect,
        lastSyncStatus: connection.lastSyncStatus,
        lastSyncedAt: connection.lastSyncedAt ?? null,
        lastSyncAttemptAt: connection.lastSyncAttemptAt ?? null,
        lastSyncError: connection.lastSyncError ?? null,
        syncing: isSyncRunning(connection),
        eventCount,
        // Null when the current schedule cannot be read, so the UI claims nothing.
        upToDate:
            currentHash === null
                ? null
                : connection.lastSyncStatus === "success" &&
                  connection.syncedScheduleHash === currentHash,
    };
}

/** Everything the Calendar integration page shows. Tokens are never part of it. */
calendarRouter.get("/", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudent(viewer)) {
            res.status(403).json({ error: STUDENTS_ONLY });
            return;
        }

        let schedule: SyncableSchedule | null = null;
        let scheduleMessage: string | null = null;
        try {
            schedule = await loadSyncableSchedule(viewer);
        } catch (error) {
            if (!(error instanceof CalendarSyncRefusal)) throw error;
            scheduleMessage = error.message;
        }

        const connections = await CalendarConnection.find({ userId: viewer._id });
        const providers = await Promise.all(
            listProviders().map(async (provider) => {
                const connection = connections.find((item) => item.provider === provider.id);
                return {
                    id: provider.id,
                    label: provider.label,
                    available: provider.isConfigured(),
                    comingSoon: false,
                    connection: connection
                        ? presentConnection(
                              connection,
                              await CalendarEventLink.countDocuments({
                                  connectionId: connection._id,
                              }),
                              schedule?.hash ?? null,
                          )
                        : null,
                };
            }),
        );

        res.json({
            timeZone: UNIVERSITY_TIME_ZONE,
            schedule: {
                syncable: schedule !== null,
                message: scheduleMessage,
                termName: schedule?.term.name ?? null,
                teachingStart: schedule?.term.teachingStart ?? null,
                teachingEnd: schedule?.term.teachingEnd ?? null,
                sessionCount: schedule?.events.length ?? 0,
            },
            providers: [
                ...providers,
                ...PLANNED_PROVIDERS.map((provider) => ({
                    ...provider,
                    available: false,
                    comingSoon: true,
                    connection: null,
                })),
            ],
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/calendar/:provider/connect
 *
 * Starts the provider's OAuth flow. The browser is sent to the provider's own
 * sign-in page, so a calendar password never passes through this platform. The
 * state value ties the callback to this session (CSRF) and PKCE ties the
 * authorization code to this attempt.
 */
calendarRouter.post("/:provider/connect", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudent(viewer)) {
            res.status(403).json({ error: STUDENTS_ONLY });
            return;
        }

        const provider = providerFor(req, res);
        if (!provider) return;
        if (!provider.isConfigured()) {
            res.status(503).json({ error: NOT_SET_UP });
            return;
        }

        const existing = await CalendarConnection.findOne({
            userId: viewer._id,
            provider: provider.id,
        });
        if (existing && !existing.needsReconnect) {
            res.status(409).json({ error: `${provider.label} is already connected` });
            return;
        }

        const state = randomBytes(32).toString("base64url");
        const codeVerifier = randomBytes(48).toString("base64url");
        const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

        req.session.calendarOAuth = {
            provider: provider.id,
            state,
            codeVerifier,
            startedAt: Date.now(),
        };

        res.json({ authorizationUrl: provider.buildAuthorizationUrl({ state, codeChallenge }) });
    } catch (error) {
        next(error);
    }
});

function statesMatch(expected: string, received: unknown): boolean {
    if (typeof received !== "string") return false;
    const left = Buffer.from(expected);
    const right = Buffer.from(received);
    return left.length === right.length && timingSafeEqual(left, right);
}

function backToPage(res: Response, outcome: { connected: string } | { error: string }): void {
    const base = env.CLIENT_URL ?? "http://localhost:5173";
    const query =
        "connected" in outcome
            ? `calendarConnected=${encodeURIComponent(outcome.connected)}`
            : `calendarError=${encodeURIComponent(outcome.error)}`;
    res.redirect(`${base.replace(/\/$/, "")}/calendar-integration?${query}`);
}

/**
 * GET /api/calendar/:provider/callback
 *
 * The provider redirects the browser here, so every outcome redirects back to
 * the page with a short code rather than answering in JSON.
 */
calendarRouter.get("/:provider/callback", async (req, res, next) => {
    try {
        const user = req.session.userId ? await User.findById(req.session.userId) : null;
        if (!user?.isActive || !isStudent(user)) {
            backToPage(res, { error: "session" });
            return;
        }

        const provider = findProvider(String(req.params.provider));
        const attempt = req.session.calendarOAuth;
        // Single use: a replayed callback finds nothing to match against.
        delete req.session.calendarOAuth;

        if (
            !provider ||
            !attempt ||
            attempt.provider !== provider.id ||
            Date.now() - attempt.startedAt > OAUTH_ATTEMPT_TTL_MS ||
            !statesMatch(attempt.state, req.query.state)
        ) {
            backToPage(res, { error: "state" });
            return;
        }

        if (req.query.error || typeof req.query.code !== "string") {
            backToPage(res, { error: "denied" });
            return;
        }

        const grant = await provider.exchangeCode({
            code: req.query.code,
            codeVerifier: attempt.codeVerifier,
        });
        if (!grant.refreshToken) {
            backToPage(res, { error: "failed" });
            return;
        }

        // Reconnecting keeps the calendar and event links, so a later sync
        // carries on with the same events instead of creating them again.
        await CalendarConnection.findOneAndUpdate(
            { userId: user._id, provider: provider.id },
            {
                $set: {
                    ...(grant.accountEmail ? { accountEmail: grant.accountEmail } : {}),
                    accessTokenEnc: encryptToken(grant.accessToken),
                    refreshTokenEnc: encryptToken(grant.refreshToken),
                    accessTokenExpiresAt: grant.expiresAt,
                    ...(grant.scope ? { grantedScope: grant.scope } : {}),
                    needsReconnect: false,
                    lastSyncError: null,
                },
            },
            { upsert: true, setDefaultsOnInsert: true },
        );

        backToPage(res, { connected: provider.id });
    } catch (error) {
        if (error instanceof CalendarProviderError) {
            backToPage(res, { error: error.kind === "revoked" ? "scope" : "failed" });
            return;
        }
        next(error);
    }
});

/** POST /api/calendar/:provider/sync: makes the external calendar match the schedule. */
calendarRouter.post("/:provider/sync", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudent(viewer)) {
            res.status(403).json({ error: STUDENTS_ONLY });
            return;
        }

        const provider = providerFor(req, res);
        if (!provider) return;
        if (!provider.isConfigured()) {
            res.status(503).json({ error: NOT_SET_UP });
            return;
        }

        const connection = await CalendarConnection.findOne({
            userId: viewer._id,
            provider: provider.id,
        });
        if (!connection) {
            res.status(404).json({ error: `${provider.label} is not connected` });
            return;
        }
        if (connection.needsReconnect) {
            res.status(409).json({ error: RECONNECT });
            return;
        }

        const synced = await syncConnection(viewer, connection._id, provider);
        if (synced.lastSyncStatus === "failed") {
            res.status(502).json({ error: synced.lastSyncError });
            return;
        }

        const eventCount = await CalendarEventLink.countDocuments({ connectionId: synced._id });
        res.json({
            connection: presentConnection(synced, eventCount, synced.syncedScheduleHash ?? null),
        });
    } catch (error) {
        if (error instanceof CalendarSyncRefusal) {
            res.status(error.status).json({ error: error.message });
            return;
        }
        if (error instanceof CalendarSyncInProgress) {
            res.status(409).json({ error: "A sync is already running for this calendar" });
            return;
        }
        next(error);
    }
});

/** DELETE /api/calendar/:provider/connection: removes the integration and its tokens. */
calendarRouter.delete("/:provider/connection", requireAuth, async (req, res, next) => {
    try {
        const viewer = req.user!;
        if (!isStudent(viewer)) {
            res.status(403).json({ error: STUDENTS_ONLY });
            return;
        }

        const provider = providerFor(req, res);
        if (!provider) return;

        const connection = await CalendarConnection.findOne({
            userId: viewer._id,
            provider: provider.id,
        });
        if (!connection) {
            res.status(404).json({ error: `${provider.label} is not connected` });
            return;
        }
        if (isSyncRunning(connection)) {
            res.status(409).json({ error: "Wait for the running sync to finish first" });
            return;
        }

        res.json(await disconnectConnection(connection._id, provider));
    } catch (error) {
        next(error);
    }
});
