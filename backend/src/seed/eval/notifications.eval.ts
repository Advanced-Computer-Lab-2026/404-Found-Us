import type { UserDocument } from "../../modules/users/User.js";
import { Notification, type NotificationType } from "../../modules/notifications/Notification.js";

type SeedNotificationInput = {
    type: NotificationType;
    title: string;
    body: string;
    isRead: boolean;
    readAt?: Date;
};

async function seedNotificationsIfNone(
    user: UserDocument,
    items: SeedNotificationInput[],
): Promise<void> {
    const existingCount = await Notification.countDocuments({
        userId: user._id,
    });

    if (existingCount > 0) {
        return;
    }

    await Notification.create(
        items.map((item) => ({
            userId: user._id,
            type: item.type,
            title: item.title,
            body: item.body,
            isRead: item.isRead,
            readAt: item.readAt,
        })),
    );
}

export async function seedEvalNotifications(
    advising1: UserDocument,
    normal1: UserDocument,
): Promise<void> {
        await seedNotificationsIfNone(advising1, [
            {
                type: "SCHEDULE",
                title: "Draft Schedule Available",
                body: "Your advisor has created a draft schedule for you.",
                isRead: false,
            },
            {
                type: "REQUEST",
                title: "Slot-Change Request Pending",
                body: "Your request to change a tutorial slot is awaiting your advisor's decision.",
                isRead: false,
            },
            {
                type: "PAYMENT",
                title: "Extra-Hours Request Approved",
                body: "The coordinator approved your extra-hours request. Choose how to settle it.",
                isRead: true,
                readAt: new Date(),
            },
            {
                type: "SYSTEM",
                title: "Welcome",
                body: "Welcome to the University Schedule Management System.",
                isRead: true,
                readAt: new Date(),
            },
        ]);

        await seedNotificationsIfNone(normal1, [
            {
                type: "SCHEDULE",
                title: "Group Swap Opened",
                body: "A whole-schedule swap request is open for your group.",
                isRead: false,
            },
            {
                type: "SYSTEM",
                title: "Welcome",
                body: "Welcome to the University Schedule Management System.",
                isRead: true,
                readAt: new Date(),
            },
        ]);
}
