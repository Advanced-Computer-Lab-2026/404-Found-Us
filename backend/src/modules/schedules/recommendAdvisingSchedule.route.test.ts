import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { User } from "../users/User.js";

const PASSWORD = "Password123!";

describe("POST /api/schedules/students/:studentId", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let password: string;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
        });

        await User.create({
            email: "advisor.recommend@guc.edu.eg",
            password,
            fullName: "Advisor Recommend",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });

        const student = await User.create({
            email: "advising.recommend@student.guc.edu.eg",
            password,
            fullName: "Advising Recommend",
            role: "Advising Student",
            student: {
                studentId: "64-30001",
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Not Started" },
            },
        });

        const passed = await Course.create({
            courseCode: "MATH 203",
            courseName: "Mathematics I",
            creditHours: 8,
            courseType: "core",
            faculty: "Common",
            recommendedSemester: 2,
            offeringSeason: "Spring",
            prerequisites: [],
        });
        const failed = await Course.create({
            courseCode: "CSEN 301",
            courseName: "Data Structures and Algorithms",
            creditHours: 6,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 3,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        const math = await Course.create({
            courseCode: "MATH 301",
            courseName: "Mathematics III",
            creditHours: 8,
            courseType: "core",
            faculty: "Common",
            recommendedSemester: 3,
            offeringSeason: "Winter",
            prerequisites: ["MATH 203"],
        });
        const dmet = await Course.create({
            courseCode: "DMET 502",
            courseName: "Computer Graphics",
            creditHours: 6,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: [],
        });

        const blocked = await Course.create({
            courseCode: "CSEN 503",
            courseName: "Introduction to Communication Networks",
            creditHours: 4,
            courseType: "core",
            faculty: "Common",
            recommendedSemester: 5,
            offeringSeason: "Winter",
            prerequisites: ["CSEN 301"],
        });
        await Course.create({
            courseCode: "CSEN 704",
            courseName: "Advanced Computer Lab",
            creditHours: 4,
            lectureHours: 0,
            tutorialHours: 0,
            labHours: 4,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });

        await AcademicRecord.create([
            {
                student: student._id,
                course: passed._id,
                term: term._id,
                status: "completed",
                grade: "A",
            },
            {
                student: student._id,
                course: failed._id,
                term: term._id,
                status: "failed",
                grade: "F",
            },
        ]);

        const slots = (
            courseSlots: {
                type: "Lecture" | "Tutorial";
                groupNumber: string;
                startTime: string;
                endTime: string;
                room: string;
            }[],
        ) =>
            courseSlots.map((slot) => ({
                ...slot,
                day: "Sunday" as const,
                maxCapacity: 30,
                assignedCount: 0,
            }));

        await CourseOffering.create([
            {
                course: failed._id,
                term: term._id,
                isPublished: true,
                assignedInstructors: ["Dr. Nada Sharaf"],
                slots: slots([
                    {
                        type: "Lecture",
                        groupNumber: "G1",
                        startTime: "08:15",
                        endTime: "09:45",
                        room: "H1",
                    },
                ]),
            },
            {
                course: math._id,
                term: term._id,
                isPublished: true,
                assignedInstructors: ["Dr. Hassan Zidan"],
                slots: slots([
                    {
                        type: "Lecture",
                        groupNumber: "G1",
                        startTime: "08:15",
                        endTime: "09:45",
                        room: "H2",
                    },
                    {
                        type: "Lecture",
                        groupNumber: "G1",
                        startTime: "10:00",
                        endTime: "11:30",
                        room: "H2",
                    },
                    {
                        type: "Tutorial",
                        groupNumber: "T1",
                        startTime: "12:00",
                        endTime: "13:30",
                        room: "C5.101",
                    },
                    {
                        type: "Tutorial",
                        groupNumber: "T1",
                        startTime: "14:00",
                        endTime: "15:30",
                        room: "C5.101",
                    },
                    {
                        type: "Tutorial",
                        groupNumber: "T2",
                        startTime: "12:00",
                        endTime: "13:30",
                        room: "C5.102",
                    },
                ]),
            },
            {
                course: dmet._id,
                term: term._id,
                isPublished: true,
                slots: slots([
                    {
                        type: "Lecture",
                        groupNumber: "G1",
                        startTime: "08:15",
                        endTime: "09:45",
                        room: "H9",
                    },
                ]),
            },
            {
                course: blocked._id,
                term: term._id,
                isPublished: true,
                assignedInstructors: ["Dr. Tallal Rashad"],
                slots: slots([
                    {
                        type: "Lecture",
                        groupNumber: "G1",
                        startTime: "08:15",
                        endTime: "09:45",
                        room: "H4",
                    },
                ]),
            },
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    it("opens an empty draft and lets the advisor add courses, including a clash and a missing prerequisite", async () => {
        const advisor = await login("advisor.recommend@guc.edu.eg");
        const created = await advisor.post("/api/schedules/students/64-30001");

        expect(created.status).toBe(201);
        expect(created.body.status).toBe("draft");
        expect(created.body.meetings).toEqual([]);

        const options = await advisor.get("/api/schedules/students/64-30001/recommendations");
        expect(options.status).toBe(200);
        const codes = options.body.courses.map((course: { courseCode: string }) => course.courseCode);
        expect(codes[0]).toBe("CSEN 301");
        expect(codes).toEqual(expect.arrayContaining(["CSEN 301", "MATH 301", "CSEN 503"]));
        expect(codes).not.toContain("DMET 502");
        expect(codes).not.toContain("MATH 203");

        const math = await advisor
            .post("/api/schedules/students/64-30001/courses")
            .send({ courseCode: "MATH 301" });
        expect(math.status).toBe(200);
        const tutorials = math.body.meetings.filter(
            (meeting: { courseCode: string; sessionType: string }) =>
                meeting.courseCode === "MATH 301" && meeting.sessionType === "tutorial",
        );
        expect(tutorials).toHaveLength(2);

        const withFailed = await advisor
            .post("/api/schedules/students/64-30001/courses")
            .send({ courseCode: "CSEN 301" });
        expect(withFailed.status).toBe(200);
        expect(withFailed.body.blockingIssues).toEqual(
            expect.arrayContaining(["CSEN 301 lecture clashes with MATH 301 lecture"]),
        );

        const warned = await advisor
            .post("/api/schedules/students/64-30001/courses")
            .send({ courseCode: "CSEN 503" });
        expect(warned.status).toBe(200);
        expect(warned.body.advisingWarnings).toEqual(
            expect.arrayContaining(["CSEN 503 needs CSEN 301, which is not passed"]),
        );
        expect(
            warned.body.meetings.some(
                (meeting: { courseCode: string }) => meeting.courseCode === "CSEN 503",
            ),
        ).toBe(true);

        const unoffered = await advisor
            .post("/api/schedules/students/64-30001/courses")
            .send({ courseCode: "CSEN 704" });
        expect(unoffered.status).toBe(200);
        expect(
            unoffered.body.meetings.some(
                (meeting: { courseCode: string }) => meeting.courseCode === "CSEN 704",
            ),
        ).toBe(false);
        expect(unoffered.body.missingSessions).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    courseCode: "CSEN 704",
                    sessionType: "lab",
                    required: 2,
                    assigned: 0,
                }),
            ]),
        );
        expect(unoffered.body.blockingIssues).toEqual(
            expect.arrayContaining(["CSEN 704 lab is not assigned"]),
        );
    });

    it("does not replace a schedule that already exists", async () => {
        const advisor = await login("advisor.recommend@guc.edu.eg");
        const res = await advisor.post("/api/schedules/students/64-30001");
        expect(res.status).toBe(409);
    });

    it("refuses a student caller", async () => {
        const student = await login("advising.recommend@student.guc.edu.eg");
        const res = await student.post("/api/schedules/students/64-30001");
        expect(res.status).toBe(403);
    });
});
