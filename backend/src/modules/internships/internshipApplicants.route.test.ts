import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { InternshipPosting, InternshipStudent } from "./InternshipPosting.js";

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

describe("Req 140: a supervisor views applicants by priority", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    let coordinator: ReturnType<typeof request.agent>;
    let supervisorId: string;
    let seq = 0;

    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    async function student(type: "Advising" | "Normal", semester: number) {
        const n = ++seq;
        return User.create({
            fullName: `${type} ${semester} (${n})`,
            email: `applicant${n}@student.guc.edu.eg`,
            password,
            role: type === "Advising" ? "Advising Student" : "Normal Student",
            student: {
                studentId: `61-${20000 + n}`,
                studentType: type,
                major: "CS",
                currentSemester: semester,
                workflow: { status: type === "Advising" ? "Not Started" : "Schedule Assigned" },
            },
        });
    }
    async function apply(s: InstanceType<typeof User>, postingId: string) {
        await (await login(s.email)).post(`/api/internships/${postingId}/apply`).expect(200);
    }

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "applicants.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Supervising Advisor",
                    email: "applicants.advisor@guc.edu.eg",
                    password,
                    role: "Advisor",
                })
            )._id,
        );
        await User.create({
            fullName: "Other Advisor",
            email: "applicants.other@guc.edu.eg",
            password,
            role: "Advisor",
        });
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("applicants.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("orders applicants: advising first, then higher semester, then earliest", async () => {
        const postingId = (
            await coordinator
                .post("/api/internships")
                .send({
                    title: "Priority internship",
                    description: "Internship work.",
                    supervisorId,
                    startDate: inDays(30),
                    endDate: inDays(58),
                    capacity: 2,
                    applicationLimit: 10,
                    signUpDeadline: inDays(20),
                    eligibleMajors: ["CS"],
                    eligibleSemesters: [2, 8],
                })
                .expect(201)
        ).body._id as string;

        // Applied in the opposite of the priority order.
        const normalFirstYear = await student("Normal", 2);
        const normalSeniorA = await student("Normal", 8);
        const normalSeniorB = await student("Normal", 8);
        const advisingJunior = await student("Advising", 2);
        const advisingSenior = await student("Advising", 8);
        for (const s of [
            normalFirstYear,
            normalSeniorA,
            normalSeniorB,
            advisingJunior,
            advisingSenior,
        ])
            await apply(s, postingId);

        const advisor = await login("applicants.advisor@guc.edu.eg");
        const rows = (
            await advisor.get(`/api/internships/${postingId}/students?status=Applied`).expect(200)
        ).body as {
            student: { _id: string; student: { studentType: string; currentSemester: number } };
        }[];

        expect(rows.map((r) => r.student._id)).toEqual(
            [advisingSenior, advisingJunior, normalSeniorA, normalSeniorB, normalFirstYear].map(
                (s) => String(s._id),
            ),
        );
        // Each applicant carries their type, for the Advising / Normal tag.
        expect(rows[0]?.student.student).toMatchObject({
            studentType: "Advising",
            currentSemester: 8,
        });
        expect(rows[4]?.student.student.studentType).toBe("Normal");

        // Another advisor does not supervise it.
        const other = await login("applicants.other@guc.edu.eg");
        await other.get(`/api/internships/${postingId}/students?status=Applied`).expect(404);
    });
});
