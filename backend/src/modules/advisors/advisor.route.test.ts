import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Advisor Route (Req 50 & 51)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // Advisor who will log in and make the request
        const advisorOne = await User.create({
            email: "advisor.one@guc.edu.eg",
            password,
            fullName: "Advisor One",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        // Another advisor
        const advisorTwo = await User.create({
            email: "advisor.two@guc.edu.eg",
            password,
            fullName: "Advisor Two",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        // Advising student assigned to Advisor One
        await User.create({
            email: "student.one@student.guc.edu.eg",
            password,
            fullName: "Student One",
            role: "Advising Student",
            student: {
                studentId: "64-11111",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisorOne._id,
                workflow: {
                    status: "Not Started",
                    blockingStep: "Awaiting Advising",
                    updatedAt: new Date(),
                },
            },
        });

        // Advising student assigned to Advisor Two
        await User.create({
            email: "student.two@student.guc.edu.eg",
            password,
            fullName: "Student Two",
            role: "Advising Student",
            student: {
                studentId: "64-22222",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 6,
                academicStanding: "Probation",
                assignedAdvisorId: advisorTwo._id,
                workflow: {
                    status: "Draft",
                    blockingStep: "Schedule Review",
                    updatedAt: new Date(),
                },
            },
        });

        // Normal student — should NOT appear in the response
        await User.create({
            email: "normal.student@student.guc.edu.eg",
            password,
            fullName: "Normal Student",
            role: "Normal Student",
            student: {
                studentId: "64-33333",
                studentType: "Normal",
                major: "CS",
                currentSemester: 4,
                academicStanding: "Good Academic Standing",
                workflow: {
                    status: "Not Started",
                },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    // =========================
    // Req 50
    // =========================

    it("returns all advising students for an advisor", async () => {
        const agent = request.agent(app);

        // Login as Advisor One
        const loginRes = await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        expect(loginRes.status).toBe(200);

        // Request all advising students
        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(200);

        // Should return both advising students,
        // including the one assigned to Advisor Two.
        expect(res.body).toHaveLength(2);

        const studentIds = res.body.map(
            (student: { studentId: string }) => student.studentId,
        );

        expect(studentIds).toContain("64-11111");
        expect(studentIds).toContain("64-22222");

        // Normal Student should not appear
        expect(studentIds).not.toContain("64-33333");
    });

    it("returns the required student information", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(200);

        const studentOne = res.body.find(
            (student: { studentId: string }) =>
                student.studentId === "64-11111",
        );

        expect(studentOne).toBeDefined();

        expect(studentOne.fullName).toBe("Student One");
        expect(studentOne.email).toBe("student.one@student.guc.edu.eg");

        expect(studentOne.assignedAdvisor).toBeDefined();
        expect(studentOne.assignedAdvisor.fullName).toBe("Advisor One");
        expect(studentOne.assignedAdvisor.email).toBe(
            "advisor.one@guc.edu.eg",
        );

        expect(studentOne.workflowStatus).toBe("Not Started");
        expect(studentOne.blockingStep).toBe("Awaiting Advising");
        expect(studentOne.lastUpdated).toBeDefined();
    });

    it("denies access to non-advisors", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "normal.student@student.guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    // =========================
    // Req 51
    // =========================

    it("searches advising students by student ID", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=64-11111",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
        expect(res.body[0].fullName).toBe("Student One");
    });

    it("searches advising students by full name", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=Student%20Two",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].fullName).toBe("Student Two");
    });

    it("searches advising students by email", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=student.two@student.guc.edu.eg",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].email).toBe(
            "student.two@student.guc.edu.eg",
        );
    });

    it("searches case-insensitively", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=student%20two",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
    });
});