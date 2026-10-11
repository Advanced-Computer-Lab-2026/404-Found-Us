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

        // Create an advising student with pending requests
        await User.create({
            email: "advising.student@student.guc.edu.eg",
            password,
            fullName: "Advising Student",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: "10-54321",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 2,
                academicStanding: "Good Academic Standing",
                workflow: {
                    status: "Pending Approval",
                    pendingRequestTypes: ["Extra Hours", "Slot Change"],
                },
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

    it("returns advising student details, requests and extra hours for an Advisor", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "advisor@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/10-54321");
        expect(res.status).toBe(200);
        expect(res.body.fullName).toBe("Advising Student");
        expect(res.body.pendingRequestTypes).toEqual(["Extra Hours", "Slot Change"]);
        expect(res.body.extraHours).toEqual({
            approval: "Pending approval",
            settlement: "Not started",
        });
    });

    it("returns 404 when an Advisor opens a normal student", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "advisor@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/10-12345");
        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Student not found");
    });

    it("reports settlement from the workflow once extra hours are approved", async () => {
        await User.updateOne(
            { "student.studentId": "10-54321" },
            {
                $set: {
                    "student.workflow.status": "Deferred to Next Installment",
                    "student.workflow.pendingRequestTypes": [],
                },
            },
        );

        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "coord@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/users/students/10-54321");
        expect(res.status).toBe(200);
        expect(res.body.extraHours).toEqual({
            approval: "Approved",
            settlement: "Deferred to next installment",
        });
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
