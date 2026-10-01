import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "./User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Profile Route (Req 4)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);
        const advisor = await User.create({
            email: "prof.advisor@guc.edu.eg",
            password,
            fullName: "Advisor Prof",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });

        await User.create({
            email: "advising.stud@student.guc.edu.eg",
            password,
            fullName: "Advising Student Spec",
            role: "Advising Student",
            student: {
                studentId: "64-12345",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                workflow: { status: "Not Started" },
            },
        });

        await User.create({
            email: "admin.user@guc.edu.eg",
            password,
            fullName: "Admin User Spec",
            role: "Administrator",
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("returns role-only profile for administrator", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "admin.user@guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/profile/me");
        expect(res.status).toBe(200);
        expect(res.body.email).toBe("admin.user@guc.edu.eg");
        expect(res.body.role).toBe("Administrator");
        expect(res.body.studentId).toBeUndefined();
    });

    it("returns full student profile and populated advisor for advising student", async () => {
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "advising.stud@student.guc.edu.eg", password: PASSWORD });

        const res = await agent.get("/api/profile/me");
        expect(res.status).toBe(200);
        expect(res.body.email).toBe("advising.stud@student.guc.edu.eg");
        expect(res.body.studentId).toBe("64-12345");
        expect(res.body.studentType).toBe("Advising");
        expect(res.body.scheduleStatus).toBe("Not Started");
        expect(res.body.assignedAdvisor).toBeDefined();
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor Prof");
    });
});
