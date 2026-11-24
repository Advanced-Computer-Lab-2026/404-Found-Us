import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import MandatoryCourseRemovalRequest from "./MandatoryCourseRemoval.js";

const PASSWORD = "Password123!";

describe("Removal requests (Req 65-69)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let agent: ReturnType<typeof request.agent>;
    let coordinatorId: mongoose.Types.ObjectId;
    let requestId: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const [student, advisor, coordinator] = await Promise.all([
            User.create({
                email: "removal.student@student.guc.edu.eg",
                password,
                fullName: "Removal Student",
                role: "Advising Student",
                student: {
                    studentId: "64-07784",
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 5,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Draft" },
                },
            }),
            User.create({
                email: "removal.advisor@guc.edu.eg",
                password,
                fullName: "Removal Advisor",
                role: "Advisor",
            }),
            User.create({
                email: "removal.coordinator@guc.edu.eg",
                password,
                fullName: "Removal Coordinator",
                role: "Coordinator",
            }),
        ]);
        coordinatorId = coordinator._id;
        const created = await MandatoryCourseRemovalRequest.create({
            student: student._id,
            advisor: advisor._id,
            course: new mongoose.Types.ObjectId(),
            reason: "OTHER",
            otherReason: "Timetable",
        });
        requestId = String(created._id);

        agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: "removal.coordinator@guc.edu.eg", password: PASSWORD })
            .expect(200);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("lists the student's ID, name and email and nothing private", async () => {
        const res = await agent.get("/api/removal-requests").expect(200);
        expect(res.body[0]).toMatchObject({
            studentId: "64-07784",
            studentName: "Removal Student",
            studentEmail: "removal.student@student.guc.edu.eg",
        });
        expect(JSON.stringify(res.body)).not.toContain("password");
    });

    it.each(["64-07784", "removal stud", "removal.student@"])("finds it by %s", async (search) => {
        const res = await agent.get("/api/removal-requests").query({ search }).expect(200);
        expect(res.body).toHaveLength(1);
    });

    it("finds nothing for another student", async () => {
        const res = await agent.get("/api/removal-requests?search=99-99999").expect(200);
        expect(res.body).toHaveLength(0);
    });

    it("keeps the Coordinator's note and when and by whom it was decided", async () => {
        await agent
            .patch(`/api/removal-requests/${requestId}/reject`)
            .send({ message: "  Still required  " })
            .expect(200);

        const res = await agent.get(`/api/removal-requests/${requestId}`).expect(200);
        expect(res.body.request).toMatchObject({
            status: "Rejected",
            responseNote: "Still required",
            student: { studentId: "64-07784", fullName: "Removal Student" },
        });
        expect(res.body.request.respondedAt).not.toBeNull();

        const saved = await MandatoryCourseRemovalRequest.findById(requestId);
        expect(String(saved?.respondedBy)).toBe(String(coordinatorId));
    });
});
