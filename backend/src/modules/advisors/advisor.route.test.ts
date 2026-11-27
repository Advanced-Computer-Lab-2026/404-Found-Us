import { CourseOffering } from "../offerings/CourseOffering.js";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request, { type Response } from "supertest";

import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";

import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { SchedulingPreference } from "../preferences/SchedulingPreference.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
const PASSWORD = "Password123!";
import MandatoryCourseRemovalRequest from "../advising_requests/MandatoryCourseRemoval.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";

describe("Advisor Route (Req 50, 51, 52, 53, 54, 55, 56, 58 & 61,62)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);

        // =========================
        // Advisors
        // =========================

        // Advisor who will log in and make the requests
        const advisorOne = await User.create({
            email: "advisor.one@guc.edu.eg",
            password,
            fullName: "Advisor One",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        // Another advisor
        const advisorTwo = await User.create({
            email: "advisor.two@guc.edu.eg",
            password,
            fullName: "Advisor Two",
            role: "Advisor",
            advisor: {
                inAdvisingSystem: true,
                membership: [],
            },
        });

        // =========================
        // Advising Students
        // =========================

        // Advising student assigned to Advisor One
        const studentOne = await User.create({
            email: "student.one@student.guc.edu.eg",
            password,
            fullName: "Student One",
            role: "Advising Student",
            student: {
                studentId: "64-11111",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisorOne._id,
                advisingReasons: ["Unattended courses"],
                workflow: {
                    status: "Not Started",
                    blockingStep: "Awaiting Advising",
                    updatedAt: new Date(),
                },
            },
        });

        // Advising student assigned to Advisor Two
        const studentTwo = await User.create({
            email: "student.two@student.guc.edu.eg",
            password,
            fullName: "Student Two",
            role: "Advising Student",
            student: {
                studentId: "64-22222",
                studentType: "Advising",
                major: "DMET",
                currentSemester: 6,
                academicStanding: "Probation",
                assignedAdvisorId: advisorTwo._id,
                advisingReasons: ["Failed courses"],
                workflow: {
                    status: "Draft",
                    blockingStep: "Schedule Review",
                    updatedAt: new Date(),
                },
            },
        });

        // =========================
        // Normal Student
        // =========================

        // Normal student — should NOT appear in the response
        await User.create({
            email: "normal.student@student.guc.edu.eg",
            password,
            fullName: "Normal Student",
            role: "Normal Student",
            student: {
                studentId: "64-33333",
                studentType: "Normal",
                major: "CS",
                currentSemester: 4,
                academicStanding: "Good Academic Standing",
                workflow: {
                    status: "Not Started",
                },
            },
        });
                await User.create({
            email: "coordinator@guc.edu.eg",
            password,
            fullName: "Coordinator One",
            role: "Coordinator",
        });

        await User.create({
            email: "admin@guc.edu.eg",
            password,
            fullName: "System Administrator",
            role: "Administrator",
        });
        // =========================
        // Terms + scheduling preferences (Req 58)
        // =========================

        const oldTerm = await AcademicTerm.create({
            name: "Winter 2025",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: false,
        });

        const currentTerm = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });

        // Older preferences: should NOT be returned
        const oldPreferences = await SchedulingPreference.create({
            student: studentOne._id,
            term: oldTerm._id,
            preferredDays: ["Saturday"],
            desiredDaysOff: ["Sunday"],
            priorityOrder: ["preferredDays"],
            notes: "Old preferences",
        });

        // Force a clearly older updatedAt so "latest" is deterministic
        await SchedulingPreference.updateOne(
            { _id: oldPreferences._id },
            { $set: { updatedAt: new Date("2025-01-01") } },
            { timestamps: false },
        );

        // Latest preferences: this is what the endpoint should return
        await SchedulingPreference.create({
            student: studentOne._id,
            term: currentTerm._id,
            preferredDays: ["Sunday", "Monday"],
            avoidedDays: ["Wednesday"],
            preferredTimeRanges: ["Afternoon"],
            desiredDaysOff: ["Thursday", "Saturday"],
            priorityOrder: ["desiredDaysOff", "preferredTimeRanges"],
            notes: "Avoid 8:30 labs if possible.",
        });

        // =========================
        // Courses + academic records (Req 61)
        // =========================

        const makeCourse = (
            courseCode: string,
            courseName: string,
            options: {
                faculty?: string;
                prerequisites?: string[];
                offeringSeason?: "Winter" | "Spring" | "Summer";
            } = {},
        ) =>
            Course.create({
                courseCode,
                courseName,
                creditHours: 6,
                courseType: "core",
                faculty: options.faculty ?? "CS",
                recommendedSemester: 5,
                offeringSeason: options.offeringSeason ?? "Winter",
                prerequisites: options.prerequisites ?? [],
            });

        const databaseCourse = await makeCourse("CSEN 501", "Database I");
        const mathCourse = await makeCourse("MATH 501", "Mathematics V");
        const networksCourse = await makeCourse(
            "CSEN 503",
            "Introduction to Communication Networks",
        );
        const architectureCourse = await makeCourse(
            "CSEN 601",
            "Computer System Architecture",
        );

        await User.updateOne(
            { _id: studentOne._id },
            { $set: { "student.gpa": 3.2, "student.completedHours": 84 } },
        );

        // Req 54: catalogue course with no record yet — should appear in remaining
        await makeCourse("CSEN 701", "Software Engineering", {
            prerequisites: ["CSEN 601"],
            offeringSeason: "Spring",
        });

        await AcademicRecord.create([
            // Failed and never retaken: candidate
            {
                student: studentOne._id,
                course: databaseCourse._id,
                term: oldTerm._id,
                grade: "F",
                status: "failed",
            },
            // Unattended: candidate
            {
                student: studentOne._id,
                course: mathCourse._id,
                term: oldTerm._id,
                status: "unattended",
            },
            // Failed, then passed in a later term: NOT a candidate
            {
                student: studentOne._id,
                course: networksCourse._id,
                term: oldTerm._id,
                grade: "F",
                status: "failed",
            },
            {
                student: studentOne._id,
                course: networksCourse._id,
                term: currentTerm._id,
                grade: "B",
                status: "completed",
            },
            // In progress: NOT a candidate
            {
                student: studentOne._id,
                course: architectureCourse._id,
                term: currentTerm._id,
                grade: "IP",
                status: "current",
            },
        ]);

        for (const course of [databaseCourse, mathCourse]) {
            // Straight to the collection: these tests only need a published offering,
            // not the lecture and tutorial groups the model now requires.
            await CourseOffering.collection.insertOne({course: course._id,term:currentTerm._id,
                isPublished:true,eligibleGroups:[["CS",4]],groups:[]});
        }

        // Student Two intentionally has NO preferences
        // (covers the "no preferences submitted" case).

        // =========================
        // Transcript year with makeup results (Req 55)
        // =========================

        const makeTerm = (
            name: string,
            season:
                | "Winter"
                | "Spring"
                | "Summer"
                | "First Makeup"
                | "Second Makeup",
        ) =>
            AcademicTerm.create({
                name,
                academicYear: "2024/2025",
                season,
                isActive: false,
            });

        // Created out of order so the response order is checked
        const secondMakeupTerm = await makeTerm(
            "Second Makeup 2025",
            "Second Makeup",
        );
        const springTerm = await makeTerm("Spring 2025", "Spring");
        const firstMakeupTerm = await makeTerm(
            "First Makeup 2025",
            "First Makeup",
        );
        const winterTerm = await makeTerm("Winter 2024", "Winter");
        const summerTerm = await makeTerm("Summer 2025", "Summer");

        const mediaCourse = await makeCourse("DMET 501", "Media Engineering", {
            faculty: "DMET",
        });
        const graphicsCourse = await makeCourse("DMET 502", "Computer Graphics", {
            faculty: "DMET",
            offeringSeason: "Spring",
        });
        const audioCourse = await makeCourse("DMET 503", "Audio Processing", {
            faculty: "DMET",
            offeringSeason: "Summer",
        });

        // Every failed course is passed later, so Student Two still has
        // no mandatory courses (Req 61).
        await AcademicRecord.create([
            {
                student: studentTwo._id,
                course: mediaCourse._id,
                term: winterTerm._id,
                grade: "F",
                status: "failed",
            },
            {
                student: studentTwo._id,
                course: mediaCourse._id,
                term: firstMakeupTerm._id,
                grade: "C+",
                status: "completed",
            },
            {
                student: studentTwo._id,
                course: graphicsCourse._id,
                term: springTerm._id,
                grade: "B",
                status: "completed",
            },
            {
                student: studentTwo._id,
                course: audioCourse._id,
                term: summerTerm._id,
                grade: "F",
                status: "failed",
            },
            {
                student: studentTwo._id,
                course: audioCourse._id,
                term: secondMakeupTerm._id,
                grade: "D",
                status: "completed",
            },
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    // =========================
    // Req 50
    // =========================

    it("returns all advising students for an advisor", async () => {
        const agent = request.agent(app);

        const loginRes = await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        expect(loginRes.status).toBe(200);

        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(200);

        // Both advising students should be returned,
        // including the one assigned to Advisor Two.
        expect(res.body).toHaveLength(2);

        const studentIds = res.body.map(
            (student: { studentId: string }) => student.studentId,
        );

        expect(studentIds).toContain("64-11111");
        expect(studentIds).toContain("64-22222");

        // Normal Student should not appear
        expect(studentIds).not.toContain("64-33333");
    });

    it("returns the required student information", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(200);

        const studentOne = res.body.find(
            (student: { studentId: string }) =>
                student.studentId === "64-11111",
        );

        expect(studentOne).toBeDefined();

        expect(studentOne.fullName).toBe("Student One");
        expect(studentOne.email).toBe(
            "student.one@student.guc.edu.eg",
        );

        expect(studentOne.assignedAdvisor).toBeDefined();
        expect(studentOne.assignedAdvisor.fullName).toBe(
            "Advisor One",
        );
        expect(studentOne.assignedAdvisor.email).toBe(
            "advisor.one@guc.edu.eg",
        );

        expect(studentOne.workflowStatus).toBe("Not Started");
        expect(studentOne.blockingStep).toBe("Awaiting Advising");
        expect(studentOne.lastUpdated).toBeDefined();
    });

    it("denies access to non-advisors", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "normal.student@student.guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get("/api/advisors/advising-students");

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("lists the same major, semester and advising reasons as each student's details", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        await User.updateOne(
            { "student.studentId": "64-11111" },
            { $set: { "student.isTransferStudent": true } },
        );
        const list = await agent.get("/api/advisors/advising-students");
        const seen = [];

        for (const row of list.body) {
            const details = await agent.get(`/api/advisors/advising-students/${row.studentId}`);
            expect(row.major).toBe(details.body.major);
            expect(row.currentSemester).toBe(details.body.currentSemester);
            expect(row.advisingReasons).toEqual(details.body.advisingReasons);
            seen.push(...row.advisingReasons);
        }

        expect(seen).toContain("Transfer student");
        await User.updateOne(
            { "student.studentId": "64-11111" },
            { $unset: { "student.isTransferStudent": 1 } },
        );
    });

    it("denies access to unauthenticated users", async () => {
        const res = await request(app).get(
            "/api/advisors/advising-students",
        );

        expect(res.status).toBe(401);
    });

    // =========================
    // Req 51
    // =========================

    it("searches advising students by student ID", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=64-11111",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
        expect(res.body[0].fullName).toBe("Student One");
    });

    it("searches advising students by full name", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=Student%20Two",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].fullName).toBe("Student Two");
    });

    it("searches advising students by email", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=student.two@student.guc.edu.eg",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].email).toBe(
            "student.two@student.guc.edu.eg",
        );
    });

    it("searches case-insensitively", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=student%20two",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
    });

    it("returns an empty array when the search has no matches", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=DoesNotExist",
        );

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("returns all advising students when search is empty", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?search=",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(2);
    });

    it("combines search with a filter", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // Search matches Student One and the major filter
        // also matches Student One.
        const res = await agent.get(
            "/api/advisors/advising-students?search=Student%20One&major=CS",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
    });

    // =========================
    // Req 52
    // =========================

    it("filters advising students by advisor", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const allStudents = await agent.get(
            "/api/advisors/advising-students",
        );

        expect(allStudents.status).toBe(200);

        const studentOne = allStudents.body.find(
            (student: { studentId: string }) =>
                student.studentId === "64-11111",
        );

        expect(studentOne).toBeDefined();
        expect(studentOne.assignedAdvisor).toBeDefined();

        const advisorOneId = studentOne.assignedAdvisor._id;

        const res = await agent.get(
            `/api/advisors/advising-students?advisor=${advisorOneId}`,
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
        expect(res.body[0].assignedAdvisor.fullName).toBe(
            "Advisor One",
        );
    });

    it("allows an advisor to view students assigned to another advisor", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const allStudents = await agent.get(
            "/api/advisors/advising-students",
        );

        expect(allStudents.status).toBe(200);

        const studentTwo = allStudents.body.find(
            (student: { studentId: string }) =>
                student.studentId === "64-22222",
        );

        expect(studentTwo).toBeDefined();
        expect(studentTwo.assignedAdvisor).toBeDefined();

        const advisorTwoId = studentTwo.assignedAdvisor._id;

        const res = await agent.get(
            `/api/advisors/advising-students?advisor=${advisorTwoId}`,
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].assignedAdvisor.fullName).toBe(
            "Advisor Two",
        );
    });

    it("filters by the logged-in advisor to show their assigned students", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const allStudents = await agent.get(
            "/api/advisors/advising-students",
        );

        const studentOne = allStudents.body.find(
            (student: { studentId: string }) =>
                student.studentId === "64-11111",
        );

        expect(studentOne).toBeDefined();

        const myAdvisorId = studentOne.assignedAdvisor._id;

        const res = await agent.get(
            `/api/advisors/advising-students?advisor=${myAdvisorId}`,
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
    });

    it("filters advising students by major", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?major=CS",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
        expect(res.body[0].fullName).toBe("Student One");
    });

    it("filters advising students by advising reason", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // The filter uses the calculated reasons, the ones the list shows,
        // not the reasons stored on the profile.
        await User.updateOne(
            { "student.studentId": "64-22222" },
            { $set: { "student.isTransferStudent": true } },
        );

        try {
            const res = await agent.get(
                "/api/advisors/advising-students?advisingReason=Transfer%20student",
            );

            expect(res.status).toBe(200);
            expect(res.body).toHaveLength(1);

            expect(res.body[0].studentId).toBe("64-22222");
            expect(res.body[0].advisingReasons).toContain("Transfer student");

            // A reason only stored on the profile no longer matches.
            const stored = await agent.get(
                "/api/advisors/advising-students?advisingReason=Failed%20courses",
            );
            expect(stored.body).toHaveLength(0);
        } finally {
            await User.updateOne(
                { "student.studentId": "64-22222" },
                { $unset: { "student.isTransferStudent": 1 } },
            );
        }
    });

    it("filters by a pending extra-hours request, read from its own collection", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const student = await User.findOne({ "student.studentId": "64-11111" });
        const advisor = await User.findOne({ email: "advisor.one@guc.edu.eg" });
        const term = await AcademicTerm.findOne({ isActive: true });

        const inserted = await ExtraHoursRequest.collection.insertOne({
            student: student!._id,
            advisor: advisor!._id,
            term: term!._id,
            courses: [],
            totalHours: 3,
            totalCost: 2400,
            status: "Pending",
            history: [],
        });

        try {
            const res = await agent.get(
                "/api/advisors/advising-students?pendingRequestType=Extra%20Hours",
            );

            expect(res.status).toBe(200);
            expect(res.body.map((row: { studentId: string }) => row.studentId)).toEqual([
                "64-11111",
            ]);
            expect(res.body[0].pendingRequestTypes).toContain("Extra Hours");

            const none = await agent.get(
                "/api/advisors/advising-students?pendingRequestType=None",
            );
            expect(
                none.body.map((row: { studentId: string }) => row.studentId),
            ).not.toContain("64-11111");
        } finally {
            await ExtraHoursRequest.collection.deleteOne({ _id: inserted.insertedId });
        }
    });

    it("filters advising students by schedule status", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // The schedule status comes from the student's advising schedule this term.
        const studentTwo = await User.findOne({ "student.studentId": "64-22222" });
        const term = await AcademicTerm.findOne({ isActive: true });
        const draft = await AdvisingSchedule.collection.insertOne({
            studentId: studentTwo!._id,
            termId: term!._id,
            status: "draft",
        });

        try {
            const res = await agent.get(
                "/api/advisors/advising-students?scheduleStatus=Draft",
            );

            expect(res.status).toBe(200);
            expect(res.body).toHaveLength(1);
            expect(res.body[0].studentId).toBe("64-22222");

            // Student One has no schedule this term
            const notStarted = await agent.get(
                "/api/advisors/advising-students?scheduleStatus=Not%20Started",
            );
            expect(notStarted.status).toBe(200);
            expect(
                notStarted.body.map((row: { studentId: string }) => row.studentId),
            ).toEqual(["64-11111"]);
        } finally {
            await AdvisingSchedule.collection.deleteOne({ _id: draft.insertedId });
        }
    });

    it("combines multiple Req 52 filters", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // Student One is CS + Not Started.
        const res = await agent.get(
            "/api/advisors/advising-students?major=CS&scheduleStatus=Not%20Started",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-11111");
        expect(res.body[0].fullName).toBe("Student One");
    });

    it("returns no students when combined filters do not match", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // Student One is CS + Not Started.
        // Student Two is DMET + Draft.
        // Therefore CS + Draft should return no students.
        const res = await agent.get(
            "/api/advisors/advising-students?major=CS&scheduleStatus=Draft",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(0);
    });

    it("returns all advising students when filters are cleared", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        // No filter parameters means all advising students.
        const res = await agent.get(
            "/api/advisors/advising-students",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(2);

        const studentIds = res.body.map(
            (student: { studentId: string }) => student.studentId,
        );

        expect(studentIds).toContain("64-11111");
        expect(studentIds).toContain("64-22222");
    });
        // =========================
    // Req 53
    // =========================

    it("allows an advisor to open an advising student's details", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111",
        );

        expect(res.status).toBe(200);

        expect(res.body.studentId).toBe("64-11111");
        expect(res.body.fullName).toBe("Student One");
        expect(res.body.email).toBe(
            "student.one@student.guc.edu.eg",
        );
        expect(res.body.major).toBe("CS");
        expect(res.body.currentSemester).toBe(5);
        expect(res.body.academicStanding).toBe(
            "Good Academic Standing",
        );

        expect(res.body.assignedAdvisor).toBeDefined();
        expect(res.body.assignedAdvisor.fullName).toBe(
            "Advisor One",
        );

        expect(res.body.advisingReasons).toContain(
            "Unattended courses",
        );

        expect(res.body.workflowStatus).toBe("Not Started");
        expect(res.body.blockingStep).toBe("Awaiting Advising");
        expect(res.body.lastUpdated).toBeDefined();
    });

    it("allows an advisor to open a student assigned to another advisor", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222",
        );

        expect(res.status).toBe(200);

        expect(res.body.studentId).toBe("64-22222");
        expect(res.body.fullName).toBe("Student Two");
        expect(res.body.assignedAdvisor.fullName).toBe(
            "Advisor Two",
        );
    });

    it("returns 404 when the selected student does not exist", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-99999",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe(
            "Advising student not found",
        );
    });

    it("does not allow an advisor to open a normal student's details", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-33333",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe(
            "Advising student not found",
        );
    });

    it("denies an unauthenticated user from opening student details", async () => {
        const res = await request(app).get(
            "/api/advisors/advising-students/64-11111",
        );

        expect(res.status).toBe(401);
    });

    it("denies a non-advisor from opening student details", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "normal.student@student.guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    // =========================
    // Req 58
    // =========================

    it("returns the latest submitted preferences with priority order and update time", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/preferences",
        );

        expect(res.status).toBe(200);

        // Latest document wins, not the older term's one
        expect(res.body.notes).toBe("Avoid 8:30 labs if possible.");
        expect(res.body.desiredDaysOff).toEqual(["Thursday", "Saturday"]);
        expect(res.body.preferredDays).toEqual(["Sunday", "Monday"]);
        expect(res.body.avoidedDays).toEqual(["Wednesday"]);
        expect(res.body.preferredTimeRanges).toEqual(["Afternoon"]);

        // Priority order is kept in the order it was submitted
        expect(res.body.priorityOrder).toEqual([
            "desiredDaysOff",
            "preferredTimeRanges",
        ]);

        // Last update time is present and newer than the old document
        expect(res.body.updatedAt).toBeDefined();
        expect(new Date(res.body.updatedAt).getTime()).toBeGreaterThan(
            new Date("2025-01-02").getTime(),
        );

        // Internal fields are not exposed
        expect(res.body.student).toBeUndefined();
        expect(res.body.term).toBeUndefined();
    });

    it("allows an advisor to view preferences of a student assigned to another advisor", async () => {
        const agent = request.agent(app);

        // Student One belongs to Advisor One, so log in as Advisor Two
        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.two@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/preferences",
        );

        expect(res.status).toBe(200);
        expect(res.body.notes).toBe("Avoid 8:30 labs if possible.");
    });

    it("returns null when the student submitted no preferences", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/preferences",
        );

        // A student without preferences is a normal case, not an error
        expect(res.status).toBe(200);
        expect(res.body).toBeNull();
    });

    it("returns 404 when the student does not exist", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-99999/preferences",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Advising student not found");
    });

    it("does not return preferences for a normal student", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-33333/preferences",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Advising student not found");
    });

    it("denies a non-advisor from viewing preferences", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "normal.student@student.guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/preferences",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("denies an Administrator from viewing preferences or mandatory courses", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({ email: "admin@guc.edu.eg", password: PASSWORD });

        for (const path of ["preferences", "mandatory-courses"]) {
            const res = await agent.get(
                `/api/advisors/advising-students/64-11111/${path}`,
            );

            expect(res.status).toBe(403);
            expect(res.body.error).toBe("Forbidden");
        }
    });

    it("denies an unauthenticated user from viewing preferences", async () => {
        const res = await request(app).get(
            "/api/advisors/advising-students/64-11111/preferences",
        );

        expect(res.status).toBe(401);
    });

    // =========================
    // Req 61
    // =========================

    it("returns failed and unattended courses as mandatory candidates", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/mandatory-courses",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(2);

        // Sorted by course code
        expect(res.body[0]).toMatchObject({
            courseId: expect.any(String),
            courseCode: "CSEN 501",
            courseName: "Database I",
            creditHours: 6,
            status: "failed",
        });
        expect(res.body[1]).toMatchObject({
            courseId: expect.any(String),
            courseCode: "MATH 501",
            courseName: "Mathematics V",
            creditHours: 6,
            status: "unattended",
        });
    });

    it("excludes courses that were passed later or are in progress", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/mandatory-courses",
        );

        const codes = res.body.map(
            (course: { courseCode: string }) => course.courseCode,
        );

        // CSEN 503: failed, then completed later
        expect(codes).not.toContain("CSEN 503");
        // CSEN 601: currently in progress
        expect(codes).not.toContain("CSEN 601");
    });

    it("returns an empty list when the student has no failed or unattended courses", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/mandatory-courses",
        );

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("allows an advisor to view mandatory courses of another advisor's student", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.two@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/mandatory-courses",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(2);
    });

    it("returns 404 for an unknown student's mandatory courses", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-99999/mandatory-courses",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Advising student not found");
    });

    it("does not return mandatory courses for a normal student", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-33333/mandatory-courses",
        );

        expect(res.status).toBe(404);
    });

    it("denies a non-advisor from viewing mandatory courses", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "normal.student@student.guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/mandatory-courses",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("denies an unauthenticated user from viewing mandatory courses", async () => {
        const res = await request(app).get(
            "/api/advisors/advising-students/64-11111/mandatory-courses",
        );

        expect(res.status).toBe(401);
    });

    it("allows a coordinator to view preferences (Req 58)", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "coordinator@guc.edu.eg", password: PASSWORD });

    const res = await agent.get("/api/advisors/advising-students/64-11111/preferences");

    expect(res.status).toBe(200);
});

it("allows a coordinator to view mandatory courses (Req 61)", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "coordinator@guc.edu.eg", password: PASSWORD });

    const res = await agent.get("/api/advisors/advising-students/64-11111/mandatory-courses");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
});

it("still denies a coordinator the advising students list", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "coordinator@guc.edu.eg", password: PASSWORD });

    const res = await agent.get("/api/advisors/advising-students");

    expect(res.status).toBe(403);
});

it("does not crash when the search contains regex characters", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "advisor.one@guc.edu.eg", password: PASSWORD });

    const res = await agent.get("/api/advisors/advising-students?search=(");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
});

it("returns an empty list for an invalid advisor id", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: "advisor.one@guc.edu.eg", password: PASSWORD });

    const res = await agent.get("/api/advisors/advising-students?advisor=abc");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
});
// =========================
// Req 64
// =========================

it("allows an advisor to request removal of a mandatory course", async () => {
    const agent = request.agent(app);

    // Login as the student's assigned advisor
    const loginRes = await agent.post("/api/auth/login").send({
        email: "advisor.one@guc.edu.eg",
        password: PASSWORD,
    });

    expect(loginRes.status).toBe(200);

    // Get an existing mandatory course from the test database
    const course = await Course.findOne({
        courseCode: "CSEN 501",
    });

    expect(course).not.toBeNull();

    if (!course) {
        throw new Error("Test course not found");
    }

    // Submit the removal request
    const res = await agent
        .post(
            "/api/advisors/advising-students/64-11111/mandatory-course-removal-requests"
        )
        .send({
            courseId: course._id.toString(),
            reason: "FIRST_MAKEUP_ELIGIBILITY",
            explanation: "The student is eligible for the first makeup exam.",
        });

    // Request should be created successfully
    expect(res.status).toBe(201);
    expect(res.body.message).toBe(
        "Mandatory course removal request created successfully"
    );

    // Check the request was actually saved in MongoDB
    const savedRequest = await MandatoryCourseRemovalRequest.findOne({
        course: course._id,
        status: "Pending",
    });

    expect(savedRequest).not.toBeNull();
    expect(savedRequest?.reason).toBe("FIRST_MAKEUP_ELIGIBILITY");
    expect(savedRequest?.explanation).toBe(
        "The student is eligible for the first makeup exam."
    );
    expect(savedRequest?.student).toBeDefined();
    expect(savedRequest?.advisor).toBeDefined();
});

    // =========================
    // Req 54
    // =========================

    it("returns academic history for an advisor", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/academic-history",
        );

        expect(res.status).toBe(200);

        expect(res.body.studentId).toBe("64-11111");
        expect(res.body.major).toBe("CS");
        expect(res.body.currentSemester).toBe(5);
        expect(res.body.gpa).toBe(3.2);
        // Refreshed from the records: only CSEN 503 (6 hours) is completed.
        expect(res.body.completedHours).toBe(6);
        expect(res.body.assignedAdvisor.fullName).toBe("Advisor One");

        expect(res.body.completedCourses).toEqual([
            {
                courseCode: "CSEN 503",
                courseName: "Introduction to Communication Networks",
                creditHours: 6,
                termName: "Winter 2026",
                grade: "B",
            },
        ]);

        expect(res.body.currentCourses).toEqual([
            {
                courseCode: "CSEN 601",
                courseName: "Computer System Architecture",
                creditHours: 6,
            },
        ]);

        const remainingCodes = res.body.remainingCourses.map(
            (course: { courseCode: string }) => course.courseCode,
        );

        expect(remainingCodes).toContain("CSEN 501");
        expect(remainingCodes).toContain("MATH 501");
        expect(remainingCodes).toContain("CSEN 701");

        expect(remainingCodes).not.toContain("CSEN 503");
        expect(remainingCodes).not.toContain("CSEN 601");

        const remaining701 = res.body.remainingCourses.find(
            (course: { courseCode: string }) => course.courseCode === "CSEN 701",
        );

        expect(remaining701).toEqual({
            courseCode: "CSEN 701",
            courseName: "Software Engineering",
            creditHours: 6,
            prerequisites: ["CSEN 601"],
            offeringSeason: "Spring",
        });

        // Failed or unattended and not passed since; CSEN 503 was failed then passed.
        expect(
            res.body.failedCourses.map(
                (course: { courseCode: string; status: string; grade: string | null }) => [
                    course.courseCode,
                    course.status,
                    course.grade,
                ],
            ),
        ).toEqual([
            ["CSEN 501", "failed", "F"],
            ["MATH 501", "unattended", null],
        ]);
    });

    it("allows an advising student to view their own academic history", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/academic-history",
        );

        expect(res.status).toBe(200);
        expect(res.body.studentId).toBe("64-11111");
        expect(res.body.completedCourses).toHaveLength(1);
    });

    it("denies an advising student from viewing another student's academic history", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/academic-history",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("allows a coordinator to view academic history", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "coordinator@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/academic-history",
        );

        expect(res.status).toBe(200);
        expect(res.body.studentId).toBe("64-11111");
    });

    it("returns 404 when the advising student does not exist", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-99999/academic-history",
        );

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Advising student not found");
    });

    it("denies a normal student from viewing academic history", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "normal.student@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/academic-history",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("denies an unauthenticated user from viewing academic history", async () => {
        const res = await request(app).get(
            "/api/advisors/advising-students/64-11111/academic-history",
        );

        expect(res.status).toBe(401);
    });

    // =========================
    // Req 55
    // =========================

    it("returns only the attended academic years when no year is selected", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript",
        );

        expect(res.status).toBe(200);
        expect(res.body.studentId).toBe("64-22222");
        expect(res.body.academicYears).toEqual(["2024/2025"]);
        expect(res.body.selectedAcademicYear).toBeNull();
        expect(res.body.terms).toEqual([]);
    });

    it("returns Winter, Spring, Summer and makeup results for the selected year", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript?academicYear=2024%2F2025",
        );

        expect(res.status).toBe(200);
        expect(res.body.selectedAcademicYear).toBe("2024/2025");

        expect(
            res.body.terms.map((term: { season: string }) => term.season),
        ).toEqual([
            "Winter",
            "Spring",
            "Summer",
            "First Makeup",
            "Second Makeup",
        ]);

        const firstMakeup = res.body.terms.find(
            (term: { season: string }) => term.season === "First Makeup",
        );

        expect(firstMakeup).toEqual({
            season: "First Makeup",
            termName: "First Makeup 2025",
            courses: [
                {
                    courseCode: "DMET 501",
                    courseName: "Media Engineering",
                    creditHours: 6,
                    grade: "C+",
                    status: "completed",
                },
            ],
        });
    });

    it("leaves out seasons the student did not attend", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/transcript?academicYear=2026%2F2027",
        );

        expect(res.status).toBe(200);
        expect(
            res.body.terms.map((term: { season: string }) => term.season),
        ).toEqual(["Winter"]);
    });

    it("allows a coordinator to view a transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "coordinator@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript?academicYear=2024%2F2025",
        );

        expect(res.status).toBe(200);
        expect(res.body.terms).toHaveLength(5);
    });

    it("allows an advising student to view their own transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/transcript",
        );

        expect(res.status).toBe(200);
        expect(res.body.academicYears).toEqual(["2026/2027", "2025/2026"]);
    });

    it("denies an advising student from viewing another student's transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript",
        );

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("rejects an academic year the student did not attend", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-11111/transcript?academicYear=2024%2F2025",
        );

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            "The selected academic year was not attended by this student.",
        );
    });

    // =========================
    // Req 56
    // =========================

    // Collects the raw PDF bytes instead of parsing the body as text
    function binaryParser(
        res: Response,
        callback: (error: Error | null, body: Buffer) => void,
    ) {
        // In Node, superagent passes the underlying response stream
        const stream = res as unknown as NodeJS.ReadableStream;
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => callback(null, Buffer.concat(chunks)));
    }

    const TRANSCRIPT_PDF_URL =
        "/api/advisors/advising-students/64-22222/transcript/pdf?academicYear=2024%2F2025";

    it("lets an advisor download a transcript as a PDF", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent
            .get(TRANSCRIPT_PDF_URL)
            .buffer(true)
            .parse(binaryParser);

        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("application/pdf");
        expect(res.headers["content-disposition"]).toBe(
            'attachment; filename="transcript-64-22222-2024-2025.pdf"',
        );
        expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    });

    it("lets a coordinator download a transcript as a PDF", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "coordinator@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent
            .get(TRANSCRIPT_PDF_URL)
            .buffer(true)
            .parse(binaryParser);

        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("application/pdf");
    });

    it("lets an advising student download their own transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent
            .get(
                "/api/advisors/advising-students/64-11111/transcript/pdf?academicYear=2026%2F2027",
            )
            .buffer(true)
            .parse(binaryParser);

        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toBe("application/pdf");
    });

    it("denies an advising student from downloading another student's transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "student.one@student.guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(TRANSCRIPT_PDF_URL);

        expect(res.status).toBe(403);
        expect(res.body.error).toBe("Forbidden");
    });

    it("requires an academic year to download a transcript", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript/pdf",
        );

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("Select an academic year to download.");
    });

    it("rejects downloading a year the student did not attend", async () => {
        const agent = request.agent(app);

        await agent.post("/api/auth/login").send({
            email: "advisor.one@guc.edu.eg",
            password: PASSWORD,
        });

        const res = await agent.get(
            "/api/advisors/advising-students/64-22222/transcript/pdf?academicYear=2026%2F2027",
        );

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            "The selected academic year was not attended by this student.",
        );
    });

    it("denies an unauthenticated user from downloading a transcript", async () => {
        const res = await request(app).get(TRANSCRIPT_PDF_URL);

        expect(res.status).toBe(401);
    });
});

