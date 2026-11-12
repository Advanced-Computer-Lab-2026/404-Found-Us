import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import { startTestServer, stopTestServer, type TestServer } from "../../test/testServer.js";
import { CourseOffering } from "./CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import request from "supertest";
import mongoose from "mongoose";
import { User, type UserDocument } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

describe("Offering Duplicate Route", () => {
    let app: TestServer["app"];
    let replSet: MongoMemoryReplSet;
    let adminUser: UserDocument;
    let studentUser: UserDocument;

    beforeAll(async () => {
        const testServer = await startTestServer();
        app = testServer.app;
        replSet = testServer.replSet;

        adminUser = await User.create({
            fullName: "Admin",
            email: "admin@test.com",
            password: await hashSecret("password"),
            role: "Administrator",
        });

        studentUser = await User.create({
            fullName: "Student",
            email: "student@test.com",
            password: await hashSecret("password"),
            role: "Normal Student",
            student: {
                studentId: "12-34567",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    beforeEach(async () => {
        await CourseOffering.deleteMany({});
        await AcademicTerm.deleteMany({});
    });

    async function authenticatedAgent(user: UserDocument) {
        const agent = request.agent(app);
        const response = await agent.post("/api/auth/login").send({
            email: user.email,
            password: "password",
        });
        expect(response.status).toBe(200);
        return agent;
    }

    it("should duplicate offerings from source term to target term", async () => {
        const sourceTerm = await AcademicTerm.create({
            name: "Source Term",
            academicYear: "2023/2024",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });

        const targetTerm = await AcademicTerm.create({
            name: "Target Term",
            academicYear: "2024/2025",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });

        const courseId = new mongoose.Types.ObjectId();
        await CourseOffering.create({
            course: courseId,
            term: sourceTerm._id,
            slots: [{
                room: "Room 101",
                day: "Monday",
                startTime: "10:00",
                endTime: "12:00",
                type: "Lecture",
                groupNumber: "1",
                maxCapacity: 30,
                assignedCount: 10,
            }],
        });

        const response = await (await authenticatedAgent(adminUser))
            .post("/api/course-offerings/duplicate")
            .send({
                sourceAcademicYear: "2023/2024",
                sourceSeason: "Fall",
                targetTermId: targetTerm._id,
            });

        expect(response.status).toBe(200);
        expect(response.body.sourceCount).toBe(1);
        expect(response.body.copied).toBe(1);

        const duplicated = await CourseOffering.findOne({ term: targetTerm._id });
        expect(duplicated).not.toBeNull();
        expect(duplicated?.course).toEqual(courseId);
        expect(duplicated?.isPublished).toBe(false);
        expect(duplicated?.slots[0]?.assignedCount).toBe(0);
    });

    it("should skip offerings that already exist in target term", async () => {
        const sourceTerm = await AcademicTerm.create({
            name: "Source Term",
            academicYear: "2023/2024",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });

        const targetTerm = await AcademicTerm.create({
            name: "Target Term",
            academicYear: "2024/2025",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });

        const courseId = new mongoose.Types.ObjectId();
        await CourseOffering.create({
            course: courseId,
            term: sourceTerm._id,
            slots: [{
                room: "Room 101",
                day: "Monday",
                startTime: "10:00",
                endTime: "12:00",
                type: "Lecture",
                groupNumber: "1",
                maxCapacity: 30,
            }],
        });

        await CourseOffering.create({
            course: courseId,
            term: targetTerm._id,
            slots: [{
                room: "Room 101",
                day: "Monday",
                startTime: "10:00",
                endTime: "12:00",
                type: "Lecture",
                groupNumber: "1",
                maxCapacity: 30,
            }],
        });

        const response = await (await authenticatedAgent(adminUser))
            .post("/api/course-offerings/duplicate")
            .send({
                sourceAcademicYear: "2023/2024",
                sourceSeason: "Fall",
                targetTermId: targetTerm._id,
            });

        expect(response.status).toBe(200);
        expect(response.body.skipped).toHaveLength(1);
        expect(response.body.skipped[0].reason).toContain("already exists");
        expect(response.body.sourceCount).toBe(1);
        expect(response.body.copied).toBe(0);
    });

    it("reports zero source offerings when the source term is empty", async () => {
        const sourceTerm = await AcademicTerm.create({
            name: "Empty Source Term",
            academicYear: "2023/2024",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });
        const targetTerm = await AcademicTerm.create({
            name: "Target Term",
            academicYear: "2024/2025",
            season: "Fall",
            termStart: new Date(),
            termEnd: new Date(),
            teachingStart: new Date(),
            teachingEnd: new Date(),
            advisingDeadline: new Date(),
            swapDeadline: new Date(),
        });

        const response = await (await authenticatedAgent(adminUser))
            .post("/api/course-offerings/duplicate")
            .send({
                sourceAcademicYear: sourceTerm.academicYear,
                sourceSeason: sourceTerm.season,
                targetTermId: targetTerm._id,
            });

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ sourceCount: 0, copied: 0, skipped: [] });
    });

    it("should return 403 for non-administrators", async () => {
        const response = await (await authenticatedAgent(studentUser))
            .post("/api/course-offerings/duplicate")
            .send({
                sourceAcademicYear: "2023/2024",
                sourceSeason: "Fall",
                targetTermId: new mongoose.Types.ObjectId(),
            });

        expect(response.status).toBe(403);
    });
});
