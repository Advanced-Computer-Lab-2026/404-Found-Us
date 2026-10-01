import { Router } from "express";
import { z } from "zod";
import { Notification } from "./Notification.js";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validate } from "../../middleware/validate.js";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

function formatNotification(n: InstanceType<typeof Notification>) {
    return {
        id: n._id,
        type: n.type,
        title: n.title,
        body: n.body,
        message: n.title ? `${n.title}: ${n.body}` : n.body,
        link: n.link,
        isRead: n.isRead,
        readAt: n.readAt,
        createdAt: n.createdAt,
    };
}

notificationRouter.get("/", async (req, res) => {
    const notifications = await Notification.find({ userId: req.user!._id }).sort({ createdAt: -1 });

    res.json({
        notifications: notifications.map(formatNotification),
    });
});

const idParamSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/),
});

notificationRouter.patch("/:id/read", validate({ params: idParamSchema }), async (req, res) => {
    const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, userId: req.user!._id },
        { isRead: true, readAt: new Date() },
        { returnDocument: "after" },
    );

    if (!notification) {
        res.status(404).json({ error: "Notification not found" });
        return;
    }

    res.json({
        notification: formatNotification(notification),
    });
});
