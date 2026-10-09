import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Student views assigned advisor (Req 15)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorBId: string;

    async function loginAs(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        return agent;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        await User.create({
            email: "coordinator@guc.edu.eg",
            password,
            fullName: "Coordinator One",
            role: "Coordinator",
        });

        const advisorA = await User.create({
            email: "advisor.a@guc.edu.eg",
            password,
            fullName: "Advisor A",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });
        const advisorB = await User.create({
            email: "advisor.b@guc.edu.eg",
            password,
            fullName: "Advisor B",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });
        advisorBId = advisorB._id.toString();

        // Advising student who has an advisor
        await User.create({
            email: "student.with@student.guc.edu.eg",
            password,
            fullName: "Student With",
            role: "Advising Student",
            student: {
                studentId: "64-11111",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisorA._id,
                workflow: { status: "Draft", updatedAt: new Date() },
            },
        });

        // Advising student who has no advisor yet
        await User.create({
            email: "student.without@student.guc.edu.eg",
            password,
            fullName: "Student Without",
            role: "Advising Student",
            student: {
                studentId: "64-22222",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 6,
                academicStanding: "Probation",
                workflow: { status: "Not Started", updatedAt: new Date() },
            },
        });

        await User.create({
            email: "normal@student.guc.edu.eg",
            password,
            fullName: "Normal Student",
            role: "Normal Student",
            student: {
                studentId: "64-33333",
                studentType: "Normal",
                major: "CS",
                currentSemester: 4,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("shows the advisor's name and GUC email to an advising student", async () => {
        const agent = await loginAs("student.with@student.guc.edu.eg");

        const res = await agent.get("/api/advisors/my-advisor");

        expect(res.status).toBe(200);
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor A");
        expect(res.body.assignedAdvisor.email).toBe("advisor.a@guc.edu.eg");
    });

    it("does not expose private advisor data", async () => {
        const agent = await loginAs("student.with@student.guc.edu.eg");

        const res = await agent.get("/api/advisors/my-advisor");

        expect(res.body.assignedAdvisor.password).toBeUndefined();
        expect(res.body.assignedAdvisor.advisor).toBeUndefined();
        expect(res.body.assignedAdvisor.role).toBeUndefined();
    });

    it("returns null when the student has no advisor yet", async () => {
        const agent = await loginAs("student.without@student.guc.edu.eg");

        const res = await agent.get("/api/advisors/my-advisor");

        expect(res.status).toBe(200);
        expect(res.body.assignedAdvisor).toBeNull();
    });

    it("shows the new advisor after the coordinator reassigns", async () => {
        const coordinator = await loginAs("coordinator@guc.edu.eg");

        const assign = await coordinator
            .post("/api/advisors/assign")
            .send({ studentId: "64-22222", advisorId: advisorBId });
        expect(assign.status).toBe(200);

        const student = await loginAs("student.without@student.guc.edu.eg");
        const res = await student.get("/api/advisors/my-advisor");

        expect(res.status).toBe(200);
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor B");
        expect(res.body.assignedAdvisor.email).toBe("advisor.b@guc.edu.eg");
    });

    it("denies a normal student", async () => {
        const agent = await loginAs("normal@student.guc.edu.eg");

        const res = await agent.get("/api/advisors/my-advisor");

        expect(res.status).toBe(403);
    });

    it("denies an advisor and an unauthenticated user", async () => {
        const advisor = await loginAs("advisor.a@guc.edu.eg");
        const asAdvisor = await advisor.get("/api/advisors/my-advisor");
        expect(asAdvisor.status).toBe(403);

        const anonymous = await request(app).get("/api/advisors/my-advisor");
        expect(anonymous.status).toBe(401);
    });
});