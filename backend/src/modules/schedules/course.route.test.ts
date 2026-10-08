import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import type { Types } from "mongoose";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User, type UserRole } from "../users/User.js";
import { StudentSchedule, type IScheduleMeeting } from "./StudentSchedule.js";

const PASSWORD = "Password123!";

function meeting(
    overrides: Partial<IScheduleMeeting> &
        Pick<IScheduleMeeting, "courseCode" | "courseName" | "sessionType" | "day">,
): IScheduleMeeting {
    return {
        groupNumber: 1,
        startTime: "08:15",
        endTime: "09:45",
        location: "H1",
        ...overrides,
    };
}

async function createStudent(input: {
    email: string;
    fullName: string;
    role: UserRole;
    password: string;
    studentId: string;
    studentType: "Normal" | "Advising";
}) {
    return User.create({
        email: input.email,
        password: input.password,
        fullName: input.fullName,
        role: input.role,
        student: {
            studentId: input.studentId,
            studentType: input.studentType,
            major: "CS",
            currentSemester: 5,
            academicStanding: "Good Academic Standing",
            workflow: { status: "Schedule Assigned" },
        },
    });
}

describe("Registered courses and session details", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2025/2026",
            academicYear: "2025/2026",
            season: "Winter",
            isCurrent: true,
        });
        termId = term._id;

        const normal = await createStudent({
            email: "courses.normal@student.guc.edu.eg",
            fullName: "Courses Normal",
            role: "Normal Student",
            password,
            studentId: "64-20001",
            studentType: "Normal",
        });

        const hiddenDraft = await createStudent({
            email: "courses.draft@student.guc.edu.eg",
            fullName: "Courses Hidden Draft",
            role: "Advising Student",
            password,
            studentId: "64-20002",
            studentType: "Advising",
        });

        const legacy = await createStudent({
            email: "courses.legacy@student.guc.edu.eg",
            fullName: "Courses Legacy",
            role: "Normal Student",
            password,
            studentId: "64-20003",
            studentType: "Normal",
        });

        await User.create({
            email: "courses.advisor@guc.edu.eg",
            password,
            fullName: "Courses Advisor",
            role: "Advisor",
            advisor: { inAdvisingSystem: true, membership: [] },
        });

        await StudentSchedule.create({
            studentId: normal._id,
            termId,
            kind: "standard",
            status: "processed",
            registeredCourses: [
                {
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    creditHours: 3,
                },
                { courseCode: "MATH 301", courseName: "Mathematics III", creditHours: 4 },
            ],
            requiredSessions: [
                {
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "lecture",
                    slotCount: 1,
                },
                {
                    courseCode: "MATH 301",
                    courseName: "Mathematics III",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "lecture",
                    day: "Sunday",
                    location: "H1",
                    instructor: "Dr. Nada Sharaf",
                }),
                meeting({
                    courseCode: "CSEN 301",
                    courseName: "Data Structures and Algorithms",
                    sessionType: "tutorial",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "11:30",
                    location: "C7.201",
                    instructor: "Eng. Omar Fathy",
                }),
                meeting({
                    courseCode: "MATH 301",
                    courseName: "Mathematics III",
                    sessionType: "lecture",
                    day: "Tuesday",
                    location: "H2",
                    instructor: "Dr. Hassan Zidan",
                }),
            ],
        });

        // Hidden from the student: an advising draft with an unassigned lab.
        await StudentSchedule.create({
            studentId: hiddenDraft._id,
            termId,
            kind: "advising",
            status: "draft",
            registeredCourses: [
                { courseCode: "CSEN 501", courseName: "Database I", creditHours: 3 },
            ],
            requiredSessions: [
                {
                    courseCode: "CSEN 501",
                    courseName: "Database I",
                    sessionType: "lab",
                    slotCount: 1,
                },
            ],
            meetings: [],
        });

        // Written before registeredCourses existed, so credit hours are unknown.
        await StudentSchedule.create({
            studentId: legacy._id,
            termId,
            kind: "standard",
            status: "processed",
            requiredSessions: [
                {
                    courseCode: "ELCT 301",
                    courseName: "Electric Circuits I",
                    sessionType: "lecture",
                    slotCount: 1,
                },
            ],
            meetings: [
                meeting({
                    courseCode: "ELCT 301",
                    courseName: "Electric Circuits I",
                    sessionType: "lecture",
                    day: "Thursday",
                    location: "H3",
                }),
            ],
        });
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

    it("lists registered courses with credit hours and the total", async () => {
        const agent = await login("courses.normal@student.guc.edu.eg");
        const res = await agent.get("/api/courses/registered");

        expect(res.status).toBe(200);
        expect(res.body.totalRegisteredCreditHours).toBe(7);
        expect(res.body.totalCourses).toBe(2);
        expect(res.body.creditHoursComplete).toBe(true);
        expect(res.body.courses).toEqual([
            {
                courseCode: "CSEN 301",
                courseName: "Data Structures and Algorithms",
                creditHours: 3,
                sessionCounts: { lecture: 1, tutorial: 1, lab: 0 },
            },
            {
                courseCode: "MATH 301",
                courseName: "Mathematics III",
                creditHours: 4,
                sessionCounts: { lecture: 1, tutorial: 0, lab: 0 },
            },
        ]);
    });

    it("categorises one course's sessions into lecture, tutorial, and lab", async () => {
        const agent = await login("courses.normal@student.guc.edu.eg");
        const res = await agent.get("/api/courses/registered/CSEN%20301/sessions");

        expect(res.status).toBe(200);
        expect(res.body.course).toEqual({
            courseCode: "CSEN 301",
            courseName: "Data Structures and Algorithms",
            creditHours: 3,
        });
        expect(res.body.totalSessions).toBe(2);
        expect(res.body.sessions.lecture).toEqual([
            {
                sessionType: "lecture",
                groupNumber: 1,
                day: "Sunday",
                startTime: "08:15",
                endTime: "09:45",
                location: "H1",
                instructor: "Dr. Nada Sharaf",
            },
        ]);
        expect(res.body.sessions.tutorial[0].instructor).toBe("Eng. Omar Fathy");
        expect(res.body.sessions.lab).toEqual([]);
    });

    it("matches the course id case-insensitively", async () => {
        const agent = await login("courses.normal@student.guc.edu.eg");
        const res = await agent.get("/api/courses/registered/csen%20301/sessions");

        expect(res.status).toBe(200);
        expect(res.body.course.courseCode).toBe("CSEN 301");
    });

    it("rejects a course the student is not registered for", async () => {
        const agent = await login("courses.normal@student.guc.edu.eg");
        const res = await agent.get("/api/courses/registered/PHYS%20101/sessions");

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("You are not registered for this course");
    });

    it("reports an incomplete total when a course has no credit hours", async () => {
        const agent = await login("courses.legacy@student.guc.edu.eg");
        const res = await agent.get("/api/courses/registered");

        expect(res.status).toBe(200);
        expect(res.body.creditHoursComplete).toBe(false);
        expect(res.body.totalRegisteredCreditHours).toBe(0);
        expect(res.body.courses[0].creditHours).toBeNull();
    });

    it("hides courses while an advising draft is not ready for the student", async () => {
        const agent = await login("courses.draft@student.guc.edu.eg");

        const list = await agent.get("/api/courses/registered");
        expect(list.status).toBe(404);

        const sessions = await agent.get("/api/courses/registered/CSEN%20501/sessions");
        expect(sessions.status).toBe(404);
    });

    it("requires a signed-in student", async () => {
        const anonymous = await request(app).get("/api/courses/registered");
        expect(anonymous.status).toBe(401);

        const advisor = await login("courses.advisor@guc.edu.eg");
        const res = await advisor.get("/api/courses/registered");
        expect(res.status).toBe(403);
    });
});
