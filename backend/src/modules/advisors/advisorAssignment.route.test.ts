import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import mongoose from "mongoose";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { Notification } from "../notifications/Notification.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

describe("Advisor assignment (Req 14)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorAId: string;
    let advisorBId: string;
    let advisorOutId: string;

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
        const advisorOut = await User.create({
            email: "advisor.out@guc.edu.eg",
            password,
            fullName: "Advisor Out",
            role: "Advisor",
            advisor: { inAdvisingSystem: false, membership: [] },
        });

        advisorAId = advisorA._id.toString();
        advisorBId = advisorB._id.toString();
        advisorOutId = advisorOut._id.toString();

        await User.create({
            email: "student.assign@student.guc.edu.eg",
            password,
            fullName: "Student Assign",
            role: "Advising Student",
            student: {
                studentId: "64-55555",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft", updatedAt: new Date() },
            },
        });

        await User.create({
            email: "normal.assign@student.guc.edu.eg",
            password,
            fullName: "Normal Assign",
            role: "Normal Student",
            student: {
                studentId: "64-66666",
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

    it("lists only advisors who are in the advising system", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get("/api/advisors/in-system");

        expect(res.status).toBe(200);

        const names = res.body.map((a: { fullName: string }) => a.fullName);
        expect(names).toEqual(["Advisor A", "Advisor B"]);
    });

    it("assigns an advisor to an advising student and records history", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorAId });

        expect(res.status).toBe(200);
        expect(res.body.reassigned).toBe(false);
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor A");

        const saved = await User.findOne({ "student.studentId": "64-55555" });

        expect(saved?.student?.assignedAdvisorId?.toString()).toBe(advisorAId);
        expect(saved?.student?.advisorHistory).toHaveLength(1);
        expect(saved?.student?.advisorHistory?.[0]?.unassignedAt).toBeUndefined();

        // Req 119: the Advisor is told about the new student.
        const notes = await Notification.find({ title: "New advising student assigned" });
        expect(notes).toHaveLength(1);
        expect(notes[0]!.userId.toString()).toBe(advisorAId);
        expect(notes[0]!.body).toContain("64-55555");
    });

    it("shows the assigned advisor in the assignments list", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get("/api/advisors/assignments?search=64-55555");

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);
        expect(res.body[0].assignedAdvisor.fullName).toBe("Advisor A");
        expect(res.body[0].assignedAdvisor.email).toBe("advisor.a@guc.edu.eg");
    });

    it("lists advising students only, not normal students", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.get("/api/advisors/assignments");

        const ids = res.body.map((s: { studentId: string }) => s.studentId);
        expect(ids).toContain("64-55555");
        expect(ids).not.toContain("64-66666");
    });

    it("reassigns and preserves the student's other data and advisor history", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorBId });

        expect(res.status).toBe(200);
        expect(res.body.reassigned).toBe(true);
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor B");

        const saved = await User.findOne({ "student.studentId": "64-55555" });

        expect(saved?.student?.assignedAdvisorId?.toString()).toBe(advisorBId);

        // Both assignments are kept; the first one is closed
        expect(saved?.student?.advisorHistory).toHaveLength(2);
        expect(saved?.student?.advisorHistory?.[0]?.unassignedAt).toBeDefined();
        expect(saved?.student?.advisorHistory?.[1]?.unassignedAt).toBeUndefined();

        // Req 119: the new Advisor is told; the previous one keeps their single notification.
        const notes = await Notification.find({ title: "New advising student assigned" });
        expect(notes.map((note) => note.userId.toString()).sort()).toEqual(
            [advisorAId, advisorBId].sort(),
        );

        // Nothing else about the student changed
        expect(saved?.student?.workflow.status).toBe("Draft");
        expect(saved?.student?.major).toBe("CS");
    });

    it("returns 409 when the student already has that advisor", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorBId });

        expect(res.status).toBe(409);
    });

    it("rejects an advisor who is not in the advising system", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorOutId });

        expect(res.status).toBe(400);
    });

    it("returns 404 for an unknown student", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-99999", advisorId: advisorAId });

        expect(res.status).toBe(404);
    });

    it("does not allow assigning an advisor to a normal student", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-66666", advisorId: advisorAId });

        expect(res.status).toBe(404);
    });

    it("returns 404 for an unknown advisor", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent.post("/api/advisors/assign").send({
            studentId: "64-55555",
            advisorId: new mongoose.Types.ObjectId().toString(),
        });

        expect(res.status).toBe(404);
    });

    it("returns 400 for a malformed advisor id", async () => {
        const agent = await loginAs("coordinator@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: "abc" });

        expect(res.status).toBe(400);
    });

    it("denies a non-coordinator", async () => {
        const agent = await loginAs("advisor.a@guc.edu.eg");

        const res = await agent
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorAId });

        expect(res.status).toBe(403);
    });

    it("denies an unauthenticated user", async () => {
        const res = await request(app)
            .post("/api/advisors/assign")
            .send({ studentId: "64-55555", advisorId: advisorAId });

        expect(res.status).toBe(401);
    });
});