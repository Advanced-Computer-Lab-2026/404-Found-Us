import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";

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

describe("Advisor Route (Req 50, 51, 52, 53, 58 & 61)", () => {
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
        await User.create({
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
        // =========================
        // Terms + scheduling preferences (Req 58)
        // =========================

        const oldTerm = await AcademicTerm.create({
            name: "Winter 2025",
            academicYear: "2025/2026",
            season: "Winter",
            isCurrent: false,
        });

        const currentTerm = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isCurrent: true,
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

        const makeCourse = (courseCode: string, courseName: string) =>
            Course.create({
                courseCode,
                courseName,
                creditHours: 6,
                courseType: "core",
                faculty: "MET",
                recommendedSemester: 5,
                offeringSeason: "Winter",
                prerequisites: [],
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

        // Student Two intentionally has NO preferences
        // (covers the "no preferences submitted" case).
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

        const res = await agent.get(
            "/api/advisors/advising-students?advisingReason=Failed%20courses",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].fullName).toBe("Student Two");
    });

    it("filters advising students by schedule status", async () => {
        const agent = request.agent(app);

        await agent
            .post("/api/auth/login")
            .send({
                email: "advisor.one@guc.edu.eg",
                password: PASSWORD,
            });

        const res = await agent.get(
            "/api/advisors/advising-students?scheduleStatus=Draft",
        );

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);

        expect(res.body[0].studentId).toBe("64-22222");
        expect(res.body[0].workflowStatus).toBe("Draft");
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
        expect(res.body[0]).toEqual({
            courseCode: "CSEN 501",
            courseName: "Database I",
            creditHours: 6,
            status: "failed",
        });
        expect(res.body[1]).toEqual({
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
});
