import { Router } from "express";
import { z } from "zod";
import { Notification } from "../models/Notification.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";

export const notificationRouter = Router();

notificationRouter.use(requireAuth);

notificationRouter.get("/", async (req, res) => {
    // requireAuth guarantees req.user is set before any handler below runs.
    const notifications = await Notification.find({ user: req.user!._id }).sort({ createdAt: -1 });

    res.json({
        notifications: notifications.map((n) => ({
            id: n._id,
            message: n.message,
            isRead: n.isRead,
            createdAt: n.createdAt,
        })),
    });
});

const idParamSchema = z.object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/),
});

notificationRouter.patch("/:id/read", validate({ params: idParamSchema }), async (req, res) => {
    const notification = await Notification.findOneAndUpdate(
        { _id: req.params.id, user: req.user!._id },
        { isRead: true, readAt: new Date() },
        { returnDocument: "after" },
    );

    if (!notification) {
        res.status(404).json({ error: "Notification not found" });
        return;
    }

    res.json({
        notification: {
            id: notification._id,
            message: notification.message,
            isRead: notification.isRead,
            createdAt: notification.createdAt,
        },
    });
});
