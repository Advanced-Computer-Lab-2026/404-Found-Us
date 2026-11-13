import mongoose, { type HydratedDocument } from "mongoose";

// Coarse categories covering the notification-triggering events in Req 117-121
// (schedule/swap activity, pending requests, extra-hours/wallet payments) plus a
// catch-all for generic messages. Deliberately coarse rather than one value per
// triggering event — almost none of those event sources are built yet, so a finer
// taxonomy would be speculative. Drives both the UI icon and the Schedule/
// Requests/Payments filter chips in the Figma design (SYSTEM has no chip, only
// shows under "All").
export const NOTIFICATION_TYPES = ["SCHEDULE", "REQUEST", "PAYMENT", "SYSTEM"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotificationLink {
    kind: string;
    id: string;
}

export interface INotification {
    userId: mongoose.Types.ObjectId;
    type: NotificationType;
    title: string;
    body: string;
    link?: INotificationLink;
    isRead: boolean;
    readAt?: Date;
    dedupeKey?: string;
    // Set when the same reminder was also sent by email (Req 121), so it is emailed once.
    emailedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<INotification>;

const notificationLinkSchema = new mongoose.Schema<INotificationLink>(
    {
        kind: { type: String, required: true },
        id: { type: String, required: true },
    },
    { _id: false },
);

const notificationSchema = new mongoose.Schema<INotification>(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        type: {
            type: String,
            enum: NOTIFICATION_TYPES,
            default: "SYSTEM",
            required: true,
        },
        title: {
            type: String,
            required: true,
        },
        body: {
            type: String,
            required: true,
        },
        link: {
            type: notificationLinkSchema,
        },
        isRead: {
            type: Boolean,
            default: false,
            index: true,
        },
        readAt: {
            type: Date,
        },
        dedupeKey: {
            type: String,
            sparse: true,
            index: true,
        },
        emailedAt: {
            type: Date,
        },
    },
    { timestamps: true },
);

export const Notification = mongoose.model<INotification>("Notification", notificationSchema);
