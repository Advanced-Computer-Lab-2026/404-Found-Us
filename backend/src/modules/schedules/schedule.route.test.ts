import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StudentSchedule } from "./StudentSchedule.js";
import { User } from "../users/User.js";

const PASSWORD = "Password123!";

describe("Advisor viewing advising student schedules", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorAgent: ReturnType<typeof request.agent>;
    let termId: mongoose.Types.ObjectId;
    let studentId: mongoose.Types.ObjectId;
    let instructorId: mongoose.Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        await User.create({
            email: "advisor.schedule@guc.edu.eg",
            password,
            fullName: "Schedule Advisor",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });
        advisorAgent = request.agent(app);
        await advisorAgent
            .post("/api/auth/login")
            .send({ email: "advisor.schedule@guc.edu.eg", password: PASSWORD })
            .expect(200);

        const student = await User.create({
            email: "advising.schedule@student.guc.edu.eg",
            password,
            fullName: "Advising Student",
            role: "Advising Student",
            student: {
                studentId: "65-12345",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });
        studentId = student._id;

        const instructor = await User.create({
            email: "instructor.schedule@guc.edu.eg",
            password,
            fullName: "Dr. Actual Instructor",
            role: "Instructor",
        });
        instructorId = instructor._id;

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
            isCurrent: true,
        });
        termId = term._id;
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("rebuilds a legacy schedule from published slots once and retains later draft edits", async () => {
        const course = await Course.create({
            courseCode: "CSEN 501",
            courseName: "Actual Course Name",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 2,
            labHours: 2,
            courseType: "core",
            faculty: "CS",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        await CourseOffering.create({
            course: course._id,
            term: termId,
            assignedInstructors: [instructorId],
            eligibleGroups: [],
            isPublished: true,
            slots: [
                {
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "G1",
                    day: "Tuesday",
                    startTime: "09:00",
                    endTime: "10:00",
                    room: "H1",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
                {
                    id: new mongoose.Types.ObjectId(),
                    type: "Tutorial",
                    groupNumber: "G1",
                    day: "Wednesday",
                    startTime: "10:00",
                    endTime: "11:00",
                    room: "C2.101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
                {
                    id: new mongoose.Types.ObjectId(),
                    type: "Lab",
                    groupNumber: "G1",
                    day: "Thursday",
                    startTime: "11:00",
                    endTime: "12:00",
                    room: "B1.101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        await StudentSchedule.create({
            studentId,
            termId,
            kind: "advising",
            status: "draft",
            registeredCourses: [
                { courseCode: course.courseCode, courseName: course.courseName, creditHours: 3 },
            ],
            requiredSessions: [
                { courseCode: course.courseCode, courseName: course.courseName, sessionType: "lecture", slotCount: 1 },
                { courseCode: course.courseCode, courseName: course.courseName, sessionType: "tutorial", slotCount: 1 },
                { courseCode: course.courseCode, courseName: course.courseName, sessionType: "lab", slotCount: 1 },
            ],
            meetings: [
                {
                    courseCode: course.courseCode,
                    courseName: "Seeded Sample Name",
                    sessionType: "lecture",
                    groupNumber: 1,
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "Sample Room",
                },
            ],
        });

        const firstResponse = await advisorAgent
            .get("/api/schedules/students/65-12345")
            .expect(200);

        expect(firstResponse.body.status).toBe("draft");
        expect(firstResponse.body.meetings).toHaveLength(3);
        expect(firstResponse.body.meetings[0]).toMatchObject({
            courseCode: "CSEN 501",
            courseName: "Actual Course Name",
            sessionType: "lecture",
            day: "Tuesday",
            startTime: "09:00",
            endTime: "10:00",
            location: "H1",
            instructor: "Dr. Actual Instructor",
        });

        await advisorAgent
            .patch("/api/schedules/students/65-12345/meetings/0")
            .send({
                day: "Monday",
                startTime: "13:00",
                endTime: "14:00",
                location: "Advisor Room",
            })
            .expect(200);

        const secondResponse = await advisorAgent
            .get("/api/schedules/students/65-12345")
            .expect(200);
        expect(secondResponse.body.meetings[0]).toMatchObject({
            day: "Monday",
            startTime: "13:00",
            endTime: "14:00",
            location: "Advisor Room",
        });

        const storedSchedule = await StudentSchedule.findOne({ studentId, termId });
        expect(storedSchedule?.meetingsSourcedFromOfferings).toBe(true);
        expect(storedSchedule?.status).toBe("draft");
    });

    it("reports missing published offerings instead of retaining sample meetings", async () => {
        const student = await User.create({
            email: "advising.no-offer@student.guc.edu.eg",
            password: await hashSecret(PASSWORD),
            fullName: "Student Without Offering",
            role: "Advising Student",
            student: {
                studentId: "65-12346",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });

        await StudentSchedule.create({
            studentId: student._id,
            termId,
            kind: "advising",
            status: "processed",
            registeredCourses: [
                { courseCode: "MISSING 101", courseName: "Missing Course", creditHours: 3 },
            ],
            requiredSessions: [
                {
                    courseCode: "MISSING 101",
                    courseName: "Missing Course",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                {
                    courseCode: "MISSING 101",
                    courseName: "Sample Name",
                    sessionType: "lecture",
                    groupNumber: 1,
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "Sample Room",
                },
            ],
        });

        const response = await advisorAgent
            .get("/api/schedules/students/65-12346")
            .expect(200);

        expect(response.body.status).toBe("processed");
        expect(response.body.meetings).toEqual([]);
        expect(response.body.offeringDataWarnings).toContain(
            "MISSING 101: the course is missing from the catalogue.",
        );
    });

    it("does not fail when a legacy offering contains instructor names instead of user IDs", async () => {
        const student = await User.create({
            email: "advising.bad-instructor@student.guc.edu.eg",
            password: await hashSecret(PASSWORD),
            fullName: "Student With Legacy Instructor Data",
            role: "Advising Student",
            student: {
                studentId: "58-11032",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Draft" },
            },
        });
        const course = await Course.create({
            courseCode: "CSEN 502",
            courseName: "Instructor Population Course",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 0,
            labHours: 0,
            courseType: "core",
            faculty: "CS",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        const offering = await CourseOffering.create({
            course: course._id,
            term: termId,
            assignedInstructors: [],
            eligibleGroups: [],
            isPublished: true,
            slots: [
                {
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Tuesday",
                    startTime: "09:00",
                    endTime: "10:00",
                    room: "H1",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        await CourseOffering.collection.updateOne(
            { _id: offering._id },
            { $set: { assignedInstructors: ["Dr. Legacy Seed Instructor"] } },
        );
        await StudentSchedule.create({
            studentId: student._id,
            termId,
            kind: "advising",
            status: "draft",
            registeredCourses: [
                { courseCode: course.courseCode, courseName: course.courseName, creditHours: 3 },
            ],
            requiredSessions: [
                {
                    courseCode: course.courseCode,
                    courseName: course.courseName,
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [],
        });

        const response = await advisorAgent.get("/api/schedules/students/58-11032");

        expect(response.status).toBe(200);
        expect(response.body.meetings).toHaveLength(1);
        expect(response.body.meetings[0].instructor).toBeNull();
    });
});
