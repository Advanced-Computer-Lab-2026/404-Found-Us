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

describe("Req 134: a student signs up for an internship", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    // Postings name a supervisor chosen from the instructors.
    let supervisorId: string;
    let coordinator: ReturnType<typeof request.agent>;
    let seq = 0;

    async function student(major: "CS" | "DMET", semester: number) {
        const n = ++seq;
        return User.create({
            fullName: `Signup Student ${n}`,
            email: `signup${n}@student.guc.edu.eg`,
            password,
            role: "Normal Student",
            student: {
                studentId: `61-${60000 + n}`,
                studentType: "Normal",
                major,
                currentSemester: semester,
                workflow: { status: "Schedule Assigned" },
            },
        });
    }
    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    /** A CS semester-5 posting; `startIn` days from now, 4 weeks long. */
    async function posting(over: Record<string, unknown> = {}, startIn = 30) {
        const res = await coordinator
            .post("/api/internships")
            .send({
                title: `Posting ${++seq}`,
                description: "Internship work.",
                supervisorId,
                startDate: inDays(startIn),
                endDate: inDays(startIn + 28),
                capacity: 2,
                signUpDeadline: inDays(startIn - 5),
                eligibleMajors: ["CS"],
                eligibleSemesters: [5],
                ...over,
            })
            .expect(201);
        return res.body._id as string;
    }

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "signup.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Dr. Supervisor",
                    email: "internshipsignup.instructor@guc.edu.eg",
                    password,
                    role: "Instructor",
                })
            )._id,
        );
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("signup.coord@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("signs an eligible student up and takes a seat", async () => {
        const s = await student("CS", 5);
        const id = await posting();
        const agent = await login(s.email);
        const res = await agent.post(`/api/internships/${id}/signup`).expect(200);
        expect(res.body.status).toBe("Signed Up");

        const link = await InternshipStudent.findOne({ posting: id, student: s._id });
        expect(link?.status).toBe("Signed Up");
        expect(link?.signedUpAt).toBeInstanceOf(Date);
        const details = (await coordinator.get(`/api/internships/${id}`).expect(200)).body;
        expect(details).toMatchObject({ signedUpCount: 1, remainingSeats: 1 });
    });

    it("refuses a second sign-up for the same internship", async () => {
        const s = await student("CS", 5);
        const id = await posting();
        const agent = await login(s.email);
        await agent.post(`/api/internships/${id}/signup`).expect(200);
        const res = await agent.post(`/api/internships/${id}/signup`).expect(409);
        expect(res.body.error).toMatch(/already signed up/);
    });

    it("refuses a student whose major or semester does not match", async () => {
        const id = await posting();
        const wrongMajor = await login((await student("DMET", 5)).email);
        const res = await wrongMajor.post(`/api/internships/${id}/signup`).expect(409);
        expect(res.body.error).toMatch(/Wrong major/);
        const wrongSemester = await login((await student("CS", 6)).email);
        expect(
            (await wrongSemester.post(`/api/internships/${id}/signup`).expect(409)).body.error,
        ).toMatch(/Wrong semester/);
        expect(await InternshipStudent.countDocuments({ posting: id, status: "Signed Up" })).toBe(
            0,
        );
    });

    it("refuses after the deadline, but allows the deadline day itself", async () => {
        const closedId = await posting();
        const todayId = await posting();
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        await InternshipPosting.updateOne(
            { _id: closedId },
            { $set: { signUpDeadline: new Date(Date.now() - 3 * DAY) } },
        );
        await InternshipPosting.updateOne({ _id: todayId }, { $set: { signUpDeadline: today } });
        const agent = await login((await student("CS", 5)).email);
        const res = await agent.post(`/api/internships/${closedId}/signup`).expect(409);
        expect(res.body.error).toMatch(/deadline/);
        await agent.post(`/api/internships/${todayId}/signup`).expect(200);
    });

    it("refuses when no seats are left", async () => {
        const id = await posting({ capacity: 1 });
        await (
            await login((await student("CS", 5)).email)
        )
            .post(`/api/internships/${id}/signup`)
            .expect(200);
        const res = await (
            await login((await student("CS", 5)).email)
        )
            .post(`/api/internships/${id}/signup`)
            .expect(409);
        expect(res.body.error).toMatch(/No seats/);
    });

    it("gives the last seat to only one of two students signing up at once", async () => {
        const id = await posting({ capacity: 1 });
        const a = await login((await student("CS", 5)).email);
        const b = await login((await student("CS", 5)).email);
        const results = await Promise.all([
            a.post(`/api/internships/${id}/signup`),
            b.post(`/api/internships/${id}/signup`),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(await InternshipStudent.countDocuments({ posting: id, status: "Signed Up" })).toBe(
            1,
        );
    });

    it("allows only one internship per period (overlapping dates)", async () => {
        const first = await posting({}, 30); // days 30 to 58
        const overlapping = await posting({}, 50); // days 50 to 78
        const later = await posting({}, 70); // days 70 to 98, after the first ends
        const agent = await login((await student("CS", 5)).email);
        await agent.post(`/api/internships/${first}/signup`).expect(200);
        const res = await agent.post(`/api/internships/${overlapping}/signup`).expect(409);
        expect(res.body.error).toMatch(/overlaps/);
        await agent.post(`/api/internships/${later}/signup`).expect(200);
    });

    it("signs up a student who became eligible after the posting was made", async () => {
        const s = await student("CS", 4);
        const id = await posting();
        expect(await InternshipStudent.exists({ posting: id, student: s._id })).toBeNull();
        await User.updateOne({ _id: s._id }, { $set: { "student.currentSemester": 5 } });
        await (await login(s.email)).post(`/api/internships/${id}/signup`).expect(200);
        const link = await InternshipStudent.findOne({ posting: id, student: s._id });
        expect(link?.status).toBe("Signed Up");
    });

    it("is for students only, and 404s for a missing posting", async () => {
        const id = await posting();
        await coordinator.post(`/api/internships/${id}/signup`).expect(403);
        const agent = await login((await student("CS", 5)).email);
        await agent.post("/api/internships/aaaaaaaaaaaaaaaaaaaaaaaa/signup").expect(404);
    });
});
