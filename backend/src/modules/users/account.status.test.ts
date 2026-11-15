
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "./User.js";
import { hashSecret } from "../../utils/hash.js";

const PASSWORD = "Password123!";

async function getStudent() {
    const student = await User.findOne({ role: "Normal Student" });

    if (!student) {
        throw new Error("Test student was not found");
    }

    return student;
}

describe("Account Status Route (Req 10)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // Create an Administrator
        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "Admin User",
            role: "Administrator",
            isActive: true,
        });

        // Create a Coordinator
        await User.create({
            email: "coord@guc.edu.eg",
            password,
            fullName: "Coordinator User",
            role: "Coordinator",
            isActive: true,
        });

        // Create a Student
        await User.create({
            email: "stud@student.guc.edu.eg",
            password,
            fullName: "Student User",
            role: "Normal Student",
            isActive: true,
            student: {
                studentId: "11-11111",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                workflow: { status: "Draft" },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("returns 401 when not logged in", async () => {
        const res = await request(app)
            .patch("/api/users/some-id/status")
            .send({ isActive: false });

        expect(res.status).toBe(401);
    });

    it("returns 403 when Coordinator tries to deactivate", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "coord@guc.edu.eg",
            password: PASSWORD,
        });

        const student = await getStudent();

        const res = await agent
            .patch(`/api/users/${student._id}/status`)
            .send({ isActive: false });

        expect(res.status).toBe(403);
        expect(res.body.error).toContain("Administrator role required");
    });

    it("allows Administrator to deactivate an account", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "admin@guc.edu.eg",
            password: PASSWORD,
        });

        const student = await getStudent();

        const res = await agent
            .patch(`/api/users/${student._id}/status`)
            .send({ isActive: false });

        expect(res.status).toBe(200);
        expect(res.body.isActive).toBe(false);

        const updatedStudent = await User.findById(student._id);
        expect(updatedStudent?.isActive).toBe(false);
    });

    it("prevents deactivated account from logging in", async () => {
        const agent = request.agent(app);
        const student = await getStudent();

        const res = await agent.post("/api/auth/login").send({
            email: student.email,
            password: PASSWORD,
        });

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Account is inactive");
    });

    it("allows Administrator to reactivate an account", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "admin@guc.edu.eg",
            password: PASSWORD,
        });

        const student = await getStudent();

        const res = await agent
            .patch(`/api/users/${student._id}/status`)
            .send({ isActive: true });

        expect(res.status).toBe(200);
        expect(res.body.isActive).toBe(true);

        const updatedStudent = await User.findById(student._id);
        expect(updatedStudent?.isActive).toBe(true);
    });

    it("returns 404 for non-existent user", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "admin@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent
            .patch("/api/users/65a000000000000000000000/status")
            .send({ isActive: false });

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("User not found");
    });

    it("verifies that other student data is preserved after deactivation", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "admin@guc.edu.eg",
            password: PASSWORD,
        });

        const student = await getStudent();
        const originalMajor = student.student?.major;

        await agent
            .patch(`/api/users/${student._id}/status`)
            .send({ isActive: false });

        const updatedStudent = await User.findById(student._id);

        expect(updatedStudent?.student?.major).toBe(originalMajor);
        expect(updatedStudent?.isActive).toBe(false);
    });
});
