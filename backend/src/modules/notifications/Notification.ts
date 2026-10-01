import mongoose, { type HydratedDocument } from "mongoose";

export interface INotificationLink {
    kind: string;
    id: string;
}

export interface INotification {
    userId: mongoose.Types.ObjectId;
    type: string;
    title: string;
    body: string;
    link?: INotificationLink;
    isRead: boolean;
    readAt?: Date;
    dedupeKey?: string;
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
            default: "GENERAL",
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
    },
    { timestamps: true },
);

export const Notification = mongoose.model<INotification>("Notification", notificationSchema);
