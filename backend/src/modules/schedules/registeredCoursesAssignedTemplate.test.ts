import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { User } from "../users/User.js";
import { StudentSchedule } from "./StudentSchedule.js";

const PASSWORD = "Password123!";

describe("Registered courses from an assigned standard schedule", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let studentAgent: ReturnType<typeof request.agent>;
    let courseCode: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);
        const term = await AcademicTerm.create({
            name: "Winter 2027",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });
        const student = await User.create({
            email: "assigned.standard.student@student.guc.edu.eg",
            password,
            fullName: "Assigned Standard Student",
            role: "Normal Student",
            student: {
                studentId: "64-98765",
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
        const course = await Course.create({
            courseCode: "CSEN 555",
            courseName: "Dynamic Template Course",
            creditHours: 4,
            courseType: "core",
            faculty: "CS",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        courseCode = course.courseCode;

        const slotId = new mongoose.Types.ObjectId();
        const offering = await CourseOffering.create({
            course: course._id,
            term: term._id,
            isPublished: true,
            slots: [{
                id: slotId,
                type: "Lecture",
                groupNumber: "2",
                day: "Sunday",
                startTime: "10:00",
                endTime: "12:00",
                room: "Room 501",
                maxCapacity: 30,
                assignedCount: 0,
            }],
        });
        const template = await StandardSchedule.create({
            term: term._id,
            major: "CS",
            semester: 5,
            studyGroup: "2",
            isPublished: true,
            allocatedSlots: [{ offeringId: offering._id, slotId }],
        });
        await User.updateOne(
            { _id: student._id },
            { $set: { "student.assignedScheduleId": template._id } },
        );

        // The stored course data is intentionally stale: API responses should use the assigned template.
        await StudentSchedule.create({
            studentId: student._id,
            termId: term._id,
            kind: "standard",
            status: "processed",
            blockingIssues: [],
            registeredCourses: [{
                courseCode: "OLD 100",
                courseName: "Old stored course",
                creditHours: 1,
            }],
            requiredSessions: [],
            meetings: [],
        });

        studentAgent = request.agent(app);
        await studentAgent.post("/api/auth/login").send({
            email: "assigned.standard.student@student.guc.edu.eg",
            password: PASSWORD,
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("returns courses and sessions from the assigned template instead of stored stale courses", async () => {
        const response = await studentAgent.get("/api/schedulecourses/registered");

        expect(response.status).toBe(200);
        expect(response.body.courses).toHaveLength(1);
        expect(response.body.courses[0]).toMatchObject({
            courseCode,
            courseName: "Dynamic Template Course",
            creditHours: 4,
            sessionCounts: { lecture: 1, tutorial: 0, lab: 0 },
        });
        expect(response.body.totalRegisteredCreditHours).toBe(4);

        const sessions = await studentAgent.get(
            `/api/schedulecourses/registered/${encodeURIComponent(courseCode)}/sessions`,
        );
        expect(sessions.status).toBe(200);
        expect(sessions.body.sessions.lecture).toEqual([
            expect.objectContaining({
                groupNumber: 2,
                day: "Sunday",
                startTime: "10:00",
                endTime: "12:00",
                location: "Room 501",
            }),
        ]);
    });
});
