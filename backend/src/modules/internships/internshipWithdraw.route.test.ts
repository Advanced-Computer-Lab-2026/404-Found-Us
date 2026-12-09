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

describe("Req 135: a student views their sign-ups and withdraws one", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    // Postings name a supervisor chosen from the instructors.
    let supervisorId: string;
    let coordinator: ReturnType<typeof request.agent>;
    let seq = 0;

    async function student() {
        const n = ++seq;
        return User.create({
            fullName: `Withdraw Student ${n}`,
            email: `withdraw${n}@student.guc.edu.eg`,
            password,
            role: "Advising Student",
            student: {
                studentId: `61-${50000 + n}`,
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                workflow: { status: "Not Started" },
            },
        });
    }
    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    async function posting(capacity = 1) {
        const res = await coordinator
            .post("/api/internships")
            .send({
                title: `Posting ${++seq}`,
                description: "Internship work.",
                supervisorId,
                startDate: inDays(30),
                endDate: inDays(58),
                capacity,
                signUpDeadline: inDays(20),
                eligibleMajors: ["CS"],
                eligibleSemesters: [5],
            })
            .expect(201);
        return res.body._id as string;
    }

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "withdraw.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Dr. Supervisor",
                    email: "internshipwithdraw.instructor@guc.edu.eg",
                    password,
                    role: "Instructor",
                })
            )._id,
        );
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("withdraw.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("lists only the student's sign-ups, including ones past the deadline", async () => {
        const signedId = await posting();
        const notSignedId = await posting();
        const s = await student();
        const agent = await login(s.email);
        await agent.post(`/api/internships/${signedId}/signup`).expect(200);
        await InternshipPosting.updateOne(
            { _id: signedId },
            { $set: { signUpDeadline: new Date(Date.now() - 3 * DAY) } },
        );

        const list = (await agent.get("/api/internships/mine/signups").expect(200)).body as {
            status: string;
            signedUpAt: string;
            posting: { _id: string; title: string };
        }[];
        expect(list.map((i) => i.posting._id)).toEqual([signedId]);
        expect(list[0]?.status).toBe("Signed Up");
        expect(list[0]?.signedUpAt).toBeTruthy();
        expect(list.map((i) => i.posting._id)).not.toContain(notSignedId);
    });

    it("withdraws before the deadline and frees the seat for someone else", async () => {
        const id = await posting(1);
        const first = await login((await student()).email);
        const second = await login((await student()).email);
        await first.post(`/api/internships/${id}/signup`).expect(200);
        await second.post(`/api/internships/${id}/signup`).expect(409);

        const res = await first.post(`/api/internships/${id}/withdraw`).expect(200);
        expect(res.body.status).toBe("Eligible");
        expect((await first.get("/api/internships/mine/signups").expect(200)).body).toEqual([]);
        const details = (await coordinator.get(`/api/internships/${id}`).expect(200)).body;
        expect(details).toMatchObject({ signedUpCount: 0, remainingSeats: 1 });

        await second.post(`/api/internships/${id}/signup`).expect(200);
    });

    it("refuses to withdraw after the deadline", async () => {
        const id = await posting();
        const s = await student();
        const agent = await login(s.email);
        await agent.post(`/api/internships/${id}/signup`).expect(200);
        await InternshipPosting.updateOne(
            { _id: id },
            { $set: { signUpDeadline: new Date(Date.now() - 3 * DAY) } },
        );
        const res = await agent.post(`/api/internships/${id}/withdraw`).expect(409);
        expect(res.body.error).toMatch(/deadline/);
        const link = await InternshipStudent.findOne({ posting: id, student: s._id });
        expect(link?.status).toBe("Signed Up");
    });

    it("refuses to withdraw when not signed up, or twice", async () => {
        const id = await posting();
        const agent = await login((await student()).email);
        await agent.post(`/api/internships/${id}/withdraw`).expect(409);
        await agent.post(`/api/internships/${id}/signup`).expect(200);
        await agent.post(`/api/internships/${id}/withdraw`).expect(200);
        const again = await agent.post(`/api/internships/${id}/withdraw`).expect(409);
        expect(again.body.error).toMatch(/not signed up/);
    });

    it("is for students only", async () => {
        const id = await posting();
        await coordinator.get("/api/internships/mine/signups").expect(403);
        await coordinator.post(`/api/internships/${id}/withdraw`).expect(403);
    });
});
