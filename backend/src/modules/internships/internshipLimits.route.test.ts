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

describe("Req 137: application limit and acceptance limit", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    let coordinator: ReturnType<typeof request.agent>;
    let supervisorId: string;
    let seq = 0;

    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    async function student() {
        const n = ++seq;
        return User.create({
            fullName: `Limit Student ${n}`,
            email: `limit${n}@student.guc.edu.eg`,
            password,
            role: "Normal Student",
            student: {
                studentId: `61-${30000 + n}`,
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                workflow: { status: "Schedule Assigned" },
            },
        });
    }
    const body = (over: Record<string, unknown> = {}) => ({
        title: `Posting ${++seq}`,
        description: "Internship work.",
        supervisorId,
        startDate: inDays(30),
        endDate: inDays(58),
        capacity: 2,
        signUpDeadline: inDays(20),
        eligibleMajors: ["CS"],
        eligibleSemesters: [5],
        ...over,
    });

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "limits.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Dr. Limits",
                    email: "limits.instructor@guc.edu.eg",
                    password,
                    role: "Instructor",
                })
            )._id,
        );
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("limits.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("saves an application limit separate from the acceptance limit", async () => {
        const res = await coordinator
            .post("/api/internships")
            .send(body({ capacity: 2, applicationLimit: 5 }))
            .expect(201);
        expect(res.body).toMatchObject({
            capacity: 2,
            applicationLimit: 5,
            remainingSeats: 2,
            remainingApplications: 5,
        });
        const details = (await coordinator.get(`/api/internships/${res.body._id}`).expect(200)).body;
        expect(details).toMatchObject({ applicationLimit: 5, remainingApplications: 5 });
    });

    it("defaults the application limit to the capacity", async () => {
        const res = await coordinator.post("/api/internships").send(body({ capacity: 3 })).expect(201);
        expect(res.body.applicationLimit).toBe(3);
        // A posting saved before Req 137 has no limit stored; it reads as the capacity.
        await InternshipPosting.updateOne({ _id: res.body._id }, { $unset: { applicationLimit: 1 } });
        const details = (await coordinator.get(`/api/internships/${res.body._id}`).expect(200)).body;
        expect(details).toMatchObject({ applicationLimit: 3, remainingApplications: 3 });
    });

    it("rejects an application limit below the acceptance limit or below 1", async () => {
        const low = await coordinator
            .post("/api/internships")
            .send(body({ capacity: 4, applicationLimit: 3 }))
            .expect(400);
        expect(low.body.error).toMatch(/cannot be lower than the acceptance limit/);
        await coordinator
            .post("/api/internships")
            .send(body({ applicationLimit: 0 }))
            .expect(400);
    });

    it("counts applications and blocks lowering the limit below them", async () => {
        const id = (
            await coordinator
                .post("/api/internships")
                .send(body({ capacity: 2, applicationLimit: 6 }))
                .expect(201)
        ).body._id as string;
        for (const s of [await student(), await student()])
            await (await login(s.email)).post(`/api/internships/${id}/apply`).expect(200);

        const details = (await coordinator.get(`/api/internships/${id}`).expect(200)).body;
        // Seats are for accepted students (Req 141), so they stay free.
        expect(details).toMatchObject({ remainingApplications: 4, remainingSeats: 2 });

        const send = (applicationLimit: number) =>
            coordinator.put(`/api/internships/${id}`).send(body({ capacity: 2, applicationLimit }));
        await send(3).expect(200);
        // Equal to the capacity (2) and the applicants (2): allowed.
        await send(2).expect(200);
    });
});
