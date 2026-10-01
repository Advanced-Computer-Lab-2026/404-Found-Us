import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../test/testServer.js";
import { User } from "../models/User.js";
import { Notification } from "../models/Notification.js";
import { hashSecret } from "../utils/hash.js";

const PASSWORD = "Password123!";

describe("Notifications", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let notificationId: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);
        const owner = await User.create({
            email: "owner@student.guc.edu.eg",
            password,
            fullName: "Owner Student",
            role: "Normal Student",
            studentId: "64-00097",
            major: "CS",
            currentSemester: 1,
        });
        await User.create({
            email: "other@student.guc.edu.eg",
            password,
            fullName: "Other Student",
            role: "Normal Student",
            studentId: "64-00096",
            major: "CS",
            currentSemester: 1,
        });

        const notification = await Notification.create({
            user: owner._id,
            message: "Test notification",
        });
        notificationId = notification._id.toString();
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("lists the owner's notifications", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "owner@student.guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/notifications");
        expect(res.status).toBe(200);
        expect(res.body.notifications).toHaveLength(1);
        expect(res.body.notifications[0].isRead).toBe(false);
    });

    it("marks a notification as read", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "owner@student.guc.edu.eg", password: PASSWORD });

        const res = await agent.patch(`/api/notifications/${notificationId}/read`);
        expect(res.status).toBe(200);
        expect(res.body.notification.isRead).toBe(true);
    });

    it("blocks marking another user's notification as read", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "other@student.guc.edu.eg", password: PASSWORD });

        const res = await agent.patch(`/api/notifications/${notificationId}/read`);
        expect(res.status).toBe(404);
    });
});
