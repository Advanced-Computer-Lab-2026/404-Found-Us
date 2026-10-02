import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { Notification } from "./Notification.js";
import { hashSecret } from "../../utils/hash.js";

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
            student: {
                studentId: "64-00097",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
        await User.create({
            email: "other@student.guc.edu.eg",
            password,
            fullName: "Other Student",
            role: "Normal Student",
            student: {
                studentId: "64-00096",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });

        const notification = await Notification.create({
            userId: owner._id,
            type: "SYSTEM",
            title: "Test Notification Title",
            body: "Test notification body",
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
        expect(res.body.notifications[0].title).toBe("Test Notification Title");
        expect(res.body.notifications[0].message).toContain("Test Notification Title");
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
