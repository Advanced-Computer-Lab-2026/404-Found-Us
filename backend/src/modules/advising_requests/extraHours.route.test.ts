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
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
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

        await CourseOffering.create({
            course: courseId,
            term: termId,
            eligibleGroups: [["CS", 5]],
            isPublished: true,
            slots: [],
        });
        await AdvisingSchedule.create({
            studentId,
            termId,
            createdBy: advisor._id,
            status: "draft",
            additionalCourses: [
                {
                    course: new mongoose.Types.ObjectId(),
                    addedBy: advisor._id,
                    addedAt: new Date(),
                    courseCode: "CURRENT101",
                    courseName: "Current Course 1",
                    creditHours: 15,
                },
                {
                    course: new mongoose.Types.ObjectId(),
                    addedBy: advisor._id,
                    addedAt: new Date(),
                    courseCode: "CURRENT102",
                    courseName: "Current Course 2",
                    creditHours: 15,
                },
            ],
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("offers only unselected courses beyond the draft allowance", async () => {
        const response = await advisorAgent.get(`/api/extra-hours/options/${studentId}?termId=${termId}`);
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ selectedHours: 30, allowance: 30, maximum: 33, graduatingWithinYear: false });
        expect(response.body.courses.map((c: { _id: string }) => c._id)).toEqual([String(courseId)]);
    });

    it("rejects a course already selected in the draft", async () => {
        const draft = await AdvisingSchedule.findOne({ studentId, termId });
        const response = await advisorAgent.post("/api/extra-hours").send({ studentId, termId,
            courses: [{ courseId: String(draft!.additionalCourses[0]!.course) }] });
        expect(response.status).toBe(409);
    });

    it("does not accept a graduation checkbox to bypass the non-graduating limit", async () => {
        await Course.updateOne({ _id: courseId }, { $set: { creditHours: 4 } });
        try {
            const response = await advisorAgent.post("/api/extra-hours").send({ studentId, termId,
                graduatingWithinYear: true, courses: [{ courseId: String(courseId), hours: 1 }] });
            expect(response.status).toBe(409);
        } finally { await Course.updateOne({ _id: courseId }, { $set: { creditHours: 3 } }); }
    });

    it("blocks probation students even through a direct request", async () => {
        await User.updateOne({ _id: studentId }, { $set: { "student.gpa": 4, "student.academicStanding": "Probation" } });
        try {
            const response = await advisorAgent.post("/api/extra-hours").send({ studentId, termId,
                courses: [{ courseId: String(courseId) }] });
            expect(response.status).toBe(409);
            expect(response.body.error).toContain("Probation");
        } finally { await User.updateOne({ _id: studentId }, { $set: { "student.gpa": 3, "student.academicStanding": "Good Academic Standing" } }); }
    });

    it("allows an assigned advisor to request extra hours from a draft without a processed schedule", async () => {
        const response = await advisorAgent.post("/api/extra-hours").send({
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

        expect(response.status).toBe(201);

        expect(response.body.request).toBeDefined();
        // Client-supplied hours are ignored; the course's 3 hours are authoritative.
        expect(response.body.request.totalHours).toBe(3);
        expect(response.body.request.totalCost).toBe(2400);
        expect(response.body.request.status).toBe("Pending");

        const savedRequest = await ExtraHoursRequest.findOne({
            student: studentId,
            term: termId,
        });

        expect(savedRequest).not.toBeNull();
        expect(savedRequest?.totalCost).toBe(2400);
    });

    it("returns the pending hours and course details for the draft summary", async () => {
        const response = await advisorAgent.get(`/api/extra-hours/draft-status/65-12345?termId=${termId}`);
        expect(response.status).toBe(200);
        expect(response.body.request).toMatchObject({
            status: "Pending", extraHours: 3, proposedTotal: 33, totalCost: 2400,
            courses: [{ courseCode: "TEST101", creditHours: 3, extraHours: 3 }],
        });
    });
});
