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

describe("Req 133: a student views one internship and their eligibility", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    // Postings name a supervisor chosen from the instructors.
    let supervisorId: string;
    let coordinator: ReturnType<typeof request.agent>;
    let postingId: string;
    let seq = 0;

    async function student(major: "CS" | "DMET", semester: number) {
        const n = ++seq;
        return User.create({
            fullName: `View Student ${n}`,
            email: `view${n}@student.guc.edu.eg`,
            password,
            role: "Advising Student",
            student: {
                studentId: `61-${70000 + n}`,
                studentType: "Advising",
                major,
                currentSemester: semester,
                workflow: { status: "Not Started" },
            },
        });
    }
    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    async function view(email: string) {
        return (await login(email)).get(`/api/internships/${postingId}/view`);
    }

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "view.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Dr. Supervisor",
                    email: "internshipview.instructor@guc.edu.eg",
                    password,
                    role: "Instructor",
                })
            )._id,
        );
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("view.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("shows full details and marks a matching student as eligible", async () => {
        const csFive = await student("CS", 5);
        postingId = (
            await coordinator
                .post("/api/internships")
                .send({
                    title: "Frontend intern",
                    description: "Build pages for the advising system.",
                    supervisorId,
                    startDate: inDays(30),
                    endDate: inDays(30 + 6 * 7),
                    capacity: 2,
                    signUpDeadline: inDays(20),
                    eligibleMajors: ["CS"],
                    eligibleSemesters: [5],
                })
                .expect(201)
        ).body._id;

        const res = await view(csFive.email);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ eligible: true, reasons: [], status: "Eligible" });
        expect(res.body.posting).toMatchObject({
            title: "Frontend intern",
            description: "Build pages for the advising system.",
            supervisorName: "Dr. Supervisor",
            durationWeeks: 6,
            capacity: 2,
            remainingSeats: 2,
            eligibleMajors: ["CS"],
            eligibleSemesters: [5],
        });
    });

    it("gives the reason when the major is wrong", async () => {
        const res = await view((await student("DMET", 5)).email);
        expect(res.status).toBe(200);
        expect(res.body.eligible).toBe(false);
        expect(res.body.status).toBeNull();
        expect(res.body.reasons).toHaveLength(1);
        expect(res.body.reasons[0]).toMatch(/^Wrong major/);
    });

    it("gives the reason when the semester is wrong", async () => {
        const res = await view((await student("CS", 7)).email);
        expect(res.body.eligible).toBe(false);
        expect(res.body.reasons).toHaveLength(1);
        expect(res.body.reasons[0]).toMatch(/^Wrong semester/);
    });

    it("gives both reasons when major and semester are wrong", async () => {
        const res = await view((await student("DMET", 2)).email);
        expect(res.body.eligible).toBe(false);
        expect(res.body.reasons).toHaveLength(2);
    });

    it("uses the student's current semester, not the one they had when linked", async () => {
        const mover = await student("CS", 5);
        await coordinator.put(`/api/internships/${postingId}`).send({
            ...(await InternshipPosting.findById(postingId).lean()),
            startDate: inDays(30),
            endDate: inDays(30 + 6 * 7),
            signUpDeadline: inDays(20),
        });
        await InternshipStudent.updateOne(
            { posting: postingId, student: mover._id },
            { $setOnInsert: { posting: postingId, student: mover._id } },
            { upsert: true },
        );
        await User.updateOne({ _id: mover._id }, { $set: { "student.currentSemester": 6 } });
        const res = await view(mover.email);
        expect(res.body.eligible).toBe(false);
        expect(res.body.reasons[0]).toMatch(/^Wrong semester/);
    });

    it("is for students only, and 404s for a missing posting", async () => {
        await coordinator.get(`/api/internships/${postingId}/view`).expect(403);
        const agent = await login((await student("CS", 5)).email);
        await agent.get("/api/internships/aaaaaaaaaaaaaaaaaaaaaaaa/view").expect(404);
        await agent.get("/api/internships/not-an-id/view").expect(400);
    });
});
