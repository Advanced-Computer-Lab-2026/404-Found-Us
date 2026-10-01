import mongoose, { type HydratedDocument } from "mongoose";

export interface INotification {
    user: mongoose.Types.ObjectId;
    message: string;
    isRead: boolean;
    readAt?: Date;
    createdAt: Date;
}

export type NotificationDocument = HydratedDocument<INotification>;

const notificationSchema = new mongoose.Schema<INotification>(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        message: {
            type: String,
            required: true,
        },
        isRead: {
            type: Boolean,
            default: false,
        },
        readAt: {
            type: Date,
        },
    },
    { timestamps: true },
);

export const Notification = mongoose.model<INotification>("Notification", notificationSchema);
