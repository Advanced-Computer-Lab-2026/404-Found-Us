import type mongoose from "mongoose";
import { Notification, type INotificationLink, type NotificationType } from "./Notification.js";
import { User } from "../users/User.js";

type UserId = mongoose.Types.ObjectId | string;

export interface NotificationMessage {
    type: NotificationType;
    title: string;
    body: string;
    link?: INotificationLink;
    /**
     * Identifies the event (for example `extra-hours-decision:<requestId>`).
     * The recipient's id is appended, so a repeated call for the same event
     * never gives the same person a second notification.
     */
    event: string;
}

/**
 * Sends one in-app notification to each recipient (Req 117, 119, 120).
 *
 * A notification is a side effect of an action that has already happened, so
 * a failure here is logged and never thrown: the caller's request must not
 * fail because a notification could not be stored. Call it after the action
 * is saved (and after any transaction has committed).
 */
export async function notify(
    recipients: UserId | UserId[],
    message: NotificationMessage,
): Promise<void> {
    const ids = [...new Set((Array.isArray(recipients) ? recipients : [recipients]).map(String))];
    if (ids.length === 0) return;

    try {
        await Notification.bulkWrite(
            ids.map((userId) => ({
                updateOne: {
                    filter: { dedupeKey: `${message.event}:${userId}` },
                    update: {
                        $setOnInsert: {
                            userId,
                            type: message.type,
                            title: message.title,
                            body: message.body,
                            ...(message.link ? { link: message.link } : {}),
                            isRead: false,
                        },
                    },
                    upsert: true,
                },
            })),
            { ordered: false },
        );
    } catch (error) {
        console.error(`[notifications] Could not store "${message.event}"`, error);
    }
}

/** Sends the notification to every active Coordinator (Req 120). */
export async function notifyCoordinators(message: NotificationMessage): Promise<void> {
    try {
        const coordinators = await User.find({ role: "Coordinator", isActive: true }).distinct("_id");
        await notify(coordinators, message);
    } catch (error) {
        console.error(`[notifications] Could not notify coordinators of "${message.event}"`, error);
    }
}

/** "Name (64-12345)", the way a student is named in staff notifications. */
export async function studentLabel(studentId: UserId): Promise<string> {
    try {
        const student = await User.findById(studentId).select("fullName student.studentId");
        if (student) return `${student.fullName} (${student.student?.studentId ?? "unknown"})`;
    } catch (error) {
        console.error("[notifications] Could not load the student's name", error);
    }
    return "A student";
}

/** "1,250.00 EGP" from an amount in piasters. */
export function formatEgp(amountCents: number): string {
    return `${(amountCents / 100).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })} EGP`;
}
