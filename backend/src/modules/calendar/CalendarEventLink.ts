import mongoose, { type HydratedDocument } from "mongoose";

/**
 * Ties one recurring session of a student's schedule to the event that
 * represents it on their external calendar. Comparing these against the current
 * schedule is how a sync knows what to create, update or remove.
 */
export interface ICalendarEventLink {
    connectionId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    termId: mongoose.Types.ObjectId;
    // Stable identity of the session: term, course, type, group, day and start time.
    meetingKey: string;
    externalEventId: string;
    // Fingerprint of what was last written, so unchanged events are left alone.
    contentHash: string;
    createdAt: Date;
    updatedAt: Date;
}

export type CalendarEventLinkDocument = HydratedDocument<ICalendarEventLink>;

const calendarEventLinkSchema = new mongoose.Schema<ICalendarEventLink>(
    {
        connectionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "CalendarConnection",
            required: true,
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        termId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "AcademicTerm",
            required: true,
        },
        meetingKey: { type: String, required: true },
        externalEventId: { type: String, required: true },
        contentHash: { type: String, required: true },
    },
    { timestamps: true },
);

// One external event per session per connection, whatever happens during a sync.
calendarEventLinkSchema.index({ connectionId: 1, meetingKey: 1 }, { unique: true });

export const CalendarEventLink = mongoose.model<ICalendarEventLink>(
    "CalendarEventLink",
    calendarEventLinkSchema,
);
