
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import ExtraHoursRequest from "./ExtraHoursRequest.js";

const PASSWORD = "Password123!";

describe("Extra hours request API", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let advisorAgent: ReturnType<typeof request.agent>;
    let studentId: mongoose.Types.ObjectId;
    let termId: mongoose.Types.ObjectId;
    let courseId: mongoose.Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        const advisor = await User.create({
            email: "extra.hours.advisor@guc.edu.eg",
            password,
            fullName: "Extra Hours Advisor",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        advisorAgent = request.agent(app);

        await advisorAgent
            .post("/api/auth/login")
            .send({
                email: "extra.hours.advisor@guc.edu.eg",
                password: PASSWORD,
            })
            .expect(200);

        const student = await User.create({
            email: "extra.hours.student@student.guc.edu.eg",
            password,
            fullName: "Extra Hours Student",
            role: "Advising Student",
            student: {
                studentId: "65-12345",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                workflow: {
                    status: "Draft",
                },
                gpa: 3.0,
            },
        });

        studentId = student._id;

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
            isCurrent: true,
        });

        termId = term._id;

        const course = await Course.create({
            courseCode: "TEST101",
            courseName: "Test Course",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 1,
            labHours: 0,
            courseType: "core",
            faculty: "MET",
            recommendedSemester: 5,
            offeringSeason: "Winter",
        });

        courseId = course._id;

        await StudentSchedule.create({
            studentId,
            termId,
            kind: "advising",
            status: "processed",
            registeredCourses: [
                {
                    courseCode: "CURRENT101",
                    courseName: "Current Course 1",
                    creditHours: 12,
                },
                {
                    courseCode: "CURRENT102",
                    courseName: "Current Course 2",
                    creditHours: 12,
                },
            ],
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("allows an assigned advisor to request extra hours", async () => {
        const response = await advisorAgent
            .post("/api/extra-hours")
            .send({
                studentId: String(studentId),
                termId: String(termId),
                graduatingWithinYear: false,
                courses: [
                    {
                        courseId: String(courseId),
                        hours: 2,
                    },
                ],
            });

        console.log("API ERROR/RESPONSE:", response.body);

        expect(response.status).toBe(201);

        expect(response.body.request).toBeDefined();
        expect(response.body.request.totalHours).toBe(2);
        expect(response.body.request.totalCost).toBe(1600);
        expect(response.body.request.status).toBe("Pending");

        const savedRequest = await ExtraHoursRequest.findOne({
            student: studentId,
            term: termId,
        });

        expect(savedRequest).not.toBeNull();
        expect(savedRequest?.totalCost).toBe(1600);
    });
});
