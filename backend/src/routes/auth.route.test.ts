import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../test/testServer.js";
import { User } from "../models/User.js";
import { hashSecret } from "../utils/hash.js";

describe("POST /api/auth/login", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret("Password123!");
        await User.create({
            email: "active@student.guc.edu.eg",
            password,
            fullName: "Active Student",
            role: "Normal Student",
            studentId: "64-00099",
            major: "CS",
            currentSemester: 1,
            isActive: true,
        });
        await User.create({
            email: "inactive@student.guc.edu.eg",
            password,
            fullName: "Inactive Student",
            role: "Normal Student",
            studentId: "64-00098",
            major: "CS",
            currentSemester: 1,
            isActive: false,
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("logs in with valid credentials", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "active@student.guc.edu.eg", password: "Password123!" });

        expect(res.status).toBe(200);
        expect(res.headers["set-cookie"]).toBeDefined();
        expect(res.body.user.email).toBe("active@student.guc.edu.eg");
    });

    it("rejects an incorrect password", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "active@student.guc.edu.eg", password: "wrong" });

        expect(res.status).toBe(401);
    });

    it("rejects an inactive account", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "inactive@student.guc.edu.eg", password: "Password123!" });

        expect(res.status).toBe(403);
    });
});
