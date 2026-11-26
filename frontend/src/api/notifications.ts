import { apiRequest } from "./client.ts";

export const NOTIFICATION_TYPES = ["SCHEDULE", "REQUEST", "PAYMENT", "SYSTEM"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface Notification {
    id: string;
    type: NotificationType;
    title: string;
    body: string;
    isRead: boolean;
    /** What the notification is about; see utils/notificationPath.ts. */
    link?: { kind: string; id: string };
    createdAt: string;
}

export function listNotifications(): Promise<{ notifications: Notification[] }> {
    return apiRequest("/notifications");
}

export function markNotificationRead(id: string): Promise<{ notification: Notification }> {
    return apiRequest(`/notifications/${id}/read`, { method: "PATCH" });
}
