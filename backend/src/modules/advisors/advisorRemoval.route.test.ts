import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import request from "supertest";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";

// Never send real emails from tests
vi.mock("../../utils/mailer.js", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../../utils/mailer.js")>();
    return {
        ...actual,
        sendAdvisorStatusEmail: vi.fn().mockResolvedValue(undefined),
    };
});

const PASSWORD = "Password123!";

describe("Advisor removal (Req 12)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    async function loginAs(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        return agent;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        const coordinator = await User.create({
            email: "coordinator@guc.edu.eg",
            password,
            fullName: "Coordinator One",
            role: "Coordinator",
        });

        // Advisor currently in the system, with no students
        await User.create({
            email: "advisor.plain@guc.edu.eg",
            password,
            fullName: "Advisor Plain",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
            },
        });

        // Advisor in the system who has an assigned student
        const advisorWithStudent = await User.create({
            email: "advisor.busy@guc.edu.eg",
            password,
            fullName: "Advisor Busy",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [{ addedAt: new Date(), addedBy: coordinator._id }],
            },
        });

        await User.create({
            email: "student.assigned@student.guc.edu.eg",
            password,
            fullName: "Student Assigned",
            role: "Advising Student",
            student: {
                studentId: "64-44444",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisorWithStudent._id,
                advisorHistory: [
                    {
                        advisorId: advisorWithStudent._id,
                        assignedBy: coordinator._id,
                        assignedAt: new Date(),
                    },
                ],
                workflow: { status: "Draft", updatedAt: new Date() },
            },
        });

        // Advisor who is not in the system
        await User.create({
            email: "advisor.out@guc.edu.eg",
            password,
            fullName: "Advisor Out",
            role: "Advisor",
            advisor: { inAdvisingSystem: false, membership: [] },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("removes an advisor without deleting the account", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "advisor.plain@guc.edu.eg" });

        expect(res.status).toBe(200);
        expect(res.body.inAdvisingSystem).toBe(false);

        const saved = await User.findOne({ email: "advisor.plain@guc.edu.eg" });

        // The user still exists, only the flag changed
        expect(saved).not.toBeNull();
        expect(saved?.advisor?.inAdvisingSystem).toBe(false);

        // The membership period is closed, not deleted
        expect(saved?.advisor?.membership).toHaveLength(1);
        expect(saved?.advisor?.membership[0]?.removedAt).toBeDefined();
        expect(saved?.advisor?.membership[0]?.removedBy).toBeDefined();
    });

    it("unassigns the advisor's students and keeps the history", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "advisor.busy@guc.edu.eg" });

        expect(res.status).toBe(200);
        expect(res.body.unassignedStudents).toBe(1);

        const student = await User.findOne({ "student.studentId": "64-44444" });

        expect(student?.student?.assignedAdvisorId).toBeUndefined();
        expect(student?.student?.advisorHistory).toHaveLength(1);
        expect(student?.student?.advisorHistory?.[0]?.unassignedAt).toBeDefined();
        // Nothing else about the student changed
        expect(student?.student?.workflow.status).toBe("Draft");
    });

    it("returns 409 when the advisor is not in the system", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "advisor.out@guc.edu.eg" });

        expect(res.status).toBe(409);
    });

    it("returns 404 for an unknown advisor", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "nobody@guc.edu.eg" });

        expect(res.status).toBe(404);
    });

    it("returns 400 for an invalid email", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "someone@student.guc.edu.eg" });

        expect(res.status).toBe(400);
    });

    it("denies a non-coordinator", async () => {
        const agent = await loginAs("advisor.out@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/remove")
            .send({ email: "advisor.plain@guc.edu.eg" });

        expect(res.status).toBe(403);
    });

    it("denies an unauthenticated user", async () => {
        const res = await request(app)
            .post("/api/advisors/remove")
            .send({ email: "advisor.plain@guc.edu.eg" });

        expect(res.status).toBe(401);
    });
});