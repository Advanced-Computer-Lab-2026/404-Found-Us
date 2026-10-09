import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "./User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Student Details Route (Req 9)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // Create a student
        await User.create({
            email: "test.student@student.guc.edu.eg",
            password,
            fullName: "Test Student",
            role: "Normal Student",
            isActive: true,
            student: {
                studentId: "10-12345",
                studentType: "Normal",
                major: "CS",
                currentSemester: 2,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });

        // Create a Coordinator
        await User.create({
            email: "coord@guc.edu.eg",
            password,
            fullName: "Coordinator User",
            role: "Coordinator",
        });

        // Create an Advisor
        await User.create({
            email: "advisor@guc.edu.eg",
            password,
            fullName: "Advisor User",
            role: "Advisor",
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("returns 200 and student details for Coordinator", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "coord@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/10-12345");
        expect(res.status).toBe(200);
        expect(res.body.fullName).toBe("Test Student");
        expect(res.body.studentId).toBe("10-12345");
        expect(res.body.major).toBe("CS");
    });

    it("returns 403 when user is an Advisor", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "advisor@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/10-12345");
        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("returns 404 for non-existent student ID", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "coord@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/99-99999");
        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Student not found");
    });
});
