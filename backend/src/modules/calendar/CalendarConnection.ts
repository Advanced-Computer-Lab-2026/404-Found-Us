import mongoose, { type HydratedDocument } from "mongoose";

export const CALENDAR_SYNC_STATUSES = ["never", "success", "failed"] as const;
export type CalendarSyncStatus = (typeof CALENDAR_SYNC_STATUSES)[number];

/**
 * A student's link to an external calendar account (Req 116).
 *
 * Only the OAuth tokens and the account's email address are kept, never a
 * calendar password. Tokens are AES-256-GCM encrypted (see tokenCrypto.ts) and
 * left out of queries unless asked for with .select("+accessTokenEnc ...").
 */
export interface ICalendarConnection {
    userId: mongoose.Types.ObjectId;
    provider: string;
    accountEmail?: string;
    accessTokenEnc?: string | null;
    refreshTokenEnc?: string | null;
    accessTokenExpiresAt?: Date | null;
    grantedScope?: string;
    // The calendar we created on the student's account for their schedule.
    externalCalendarId?: string | null;
    // True when the provider no longer accepts our tokens, so the student must reconnect.
    needsReconnect: boolean;
    lastSyncStatus: CalendarSyncStatus;
    lastSyncAttemptAt?: Date | null;
    lastSyncedAt?: Date | null;
    lastSyncError?: string | null;
    // Fingerprint of the schedule at the last successful sync, to spot later changes.
    syncedScheduleHash?: string | null;
    // Set while a sync runs, so two syncs for one student cannot overlap.
    syncStartedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

export type CalendarConnectionDocument = HydratedDocument<ICalendarConnection>;

const calendarConnectionSchema = new mongoose.Schema<ICalendarConnection>(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        provider: { type: String, required: true, trim: true },
        accountEmail: { type: String, trim: true },
        accessTokenEnc: { type: String, select: false },
        refreshTokenEnc: { type: String, select: false },
        accessTokenExpiresAt: { type: Date },
        grantedScope: { type: String },
        externalCalendarId: { type: String },
        needsReconnect: { type: Boolean, default: false, required: true },
        lastSyncStatus: {
            type: String,
            enum: CALENDAR_SYNC_STATUSES,
            default: "never",
            required: true,
        },
        lastSyncAttemptAt: { type: Date },
        lastSyncedAt: { type: Date },
        lastSyncError: { type: String },
        syncedScheduleHash: { type: String },
        syncStartedAt: { type: Date },
    },
    { timestamps: true },
);

calendarConnectionSchema.index({ userId: 1, provider: 1 }, { unique: true });

export const CalendarConnection = mongoose.model<ICalendarConnection>(
    "CalendarConnection",
    calendarConnectionSchema,
);
