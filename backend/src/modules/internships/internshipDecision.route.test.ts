import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { Notification } from "../notifications/Notification.js";
import { InternshipPosting, InternshipStudent } from "./InternshipPosting.js";

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

describe("Req 141: the supervisor accepts or rejects applicants", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    let coordinator: ReturnType<typeof request.agent>;
    let supervisor: ReturnType<typeof request.agent>;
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
            fullName: `Decision Student ${n}`,
            email: `decision${n}@student.guc.edu.eg`,
            password,
            role: "Advising Student",
            student: {
                studentId: `61-${10000 + n}`,
                studentType: "Advising",
                major: "CS",
                currentSemester: 5,
                workflow: { status: "Not Started" },
            },
        });
    }
    /** A CS semester-5 posting supervised by the advisor; `startIn` days from now, 4 weeks. */
    async function posting(over: Record<string, unknown> = {}, startIn = 30) {
        const res = await coordinator
            .post("/api/internships")
            .send({
                title: `Posting ${++seq}`,
                description: "Internship work.",
                supervisorId,
                startDate: inDays(startIn),
                endDate: inDays(startIn + 28),
                capacity: 1,
                applicationLimit: 5,
                signUpDeadline: inDays(startIn - 5),
                eligibleMajors: ["CS"],
                eligibleSemesters: [5],
                ...over,
            })
            .expect(201);
        return res.body._id as string;
    }
    /** The student applies; returns their applicant (link) id. */
    async function apply(s: InstanceType<typeof User>, postingId: string) {
        await (await login(s.email)).post(`/api/internships/${postingId}/apply`).expect(200);
        const link = await InternshipStudent.findOne({ posting: postingId, student: s._id });
        return String(link!._id);
    }
    const decide = (postingId: string, linkId: string, decision: "accept" | "reject", note?: string) =>
        supervisor
            .post(`/api/internships/${postingId}/applicants/${linkId}/${decision}`)
            .send(note ? { note } : {});

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            email: "decision.coord@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Supervising Advisor",
                    email: "decision.advisor@guc.edu.eg",
                    password,
                    role: "Advisor",
                })
            )._id,
        );
        await User.create({
            fullName: "Other Advisor",
            email: "decision.other@guc.edu.eg",
            password,
            role: "Advisor",
        });
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("decision.coord@guc.edu.eg");
        supervisor = await login("decision.advisor@guc.edu.eg");
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("accepts an applicant, which takes a seat", async () => {
        const id = await posting({ capacity: 2 });
        const linkId = await apply(await student(), id);
        const res = await decide(id, linkId, "accept").expect(200);
        expect(res.body.status).toBe("Accepted");

        const link = await InternshipStudent.findById(linkId);
        expect(link?.status).toBe("Accepted");
        expect(String(link?.decidedBy)).toBe(supervisorId);
        expect(link?.decidedAt).toBeInstanceOf(Date);
        const details = (await coordinator.get(`/api/internships/${id}`).expect(200)).body;
        expect(details).toMatchObject({
            acceptedCount: 1,
            remainingSeats: 1,
            appliedCount: 1,
            remainingApplications: 4,
        });
    });

    it("rejects with a note; the application keeps its slot", async () => {
        const id = await posting();
        const s = await student();
        const linkId = await apply(s, id);
        await decide(id, linkId, "reject", "Not enough experience yet").expect(200);

        const link = await InternshipStudent.findById(linkId);
        expect(link).toMatchObject({ status: "Rejected", decisionNote: "Not enough experience yet" });
        const details = (await coordinator.get(`/api/internships/${id}`).expect(200)).body;
        expect(details).toMatchObject({ rejectedCount: 1, remainingSeats: 1, remainingApplications: 4 });

        // The student sees the decision and the note.
        const view = (await (await login(s.email)).get(`/api/internships/${id}/view`).expect(200))
            .body;
        expect(view).toMatchObject({ status: "Rejected", decisionNote: "Not enough experience yet" });
    });

    it("makes the decision final", async () => {
        const id = await posting();
        const s = await student();
        const linkId = await apply(s, id);
        await decide(id, linkId, "reject").expect(200);
        expect((await decide(id, linkId, "accept").expect(409)).body.error).toMatch(/already rejected/);
        const agent = await login(s.email);
        expect((await agent.post(`/api/internships/${id}/apply`).expect(409)).body.error).toMatch(
            /already rejected/,
        );
        await agent.post(`/api/internships/${id}/withdraw`).expect(409);
    });

    it("refuses to accept when no seats are left", async () => {
        const id = await posting({ capacity: 1 });
        const first = await apply(await student(), id);
        const second = await apply(await student(), id);
        await decide(id, first, "accept").expect(200);
        expect((await decide(id, second, "accept").expect(409)).body.error).toMatch(/No seats/);
        // Rejecting still works.
        await decide(id, second, "reject").expect(200);
    });

    it("gives the last seat to only one of two acceptances at once", async () => {
        const id = await posting({ capacity: 1 });
        const a = await apply(await student(), id);
        const b = await apply(await student(), id);
        const results = await Promise.all([decide(id, a, "accept"), decide(id, b, "accept")]);
        expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(await InternshipStudent.countDocuments({ posting: id, status: "Accepted" })).toBe(1);
    });

    it("allows one accepted internship per period (overlapping dates)", async () => {
        const s = await student();
        const first = await posting({}, 30); // days 30 to 58
        const overlapping = await posting({}, 50); // days 50 to 78
        const later = await posting({}, 70); // days 70 to 98
        const firstLink = await apply(s, first);
        const overlappingLink = await apply(s, overlapping);
        const laterLink = await apply(s, later);
        await decide(first, firstLink, "accept").expect(200);
        expect((await decide(overlapping, overlappingLink, "accept").expect(409)).body.error).toMatch(
            /overlaps/,
        );
        await decide(later, laterLink, "accept").expect(200);
    });

    it("keeps the capacity at or above the accepted students", async () => {
        const id = await posting({ capacity: 2 });
        await decide(id, await apply(await student(), id), "accept").expect(200);
        await decide(id, await apply(await student(), id), "accept").expect(200);
        const current = await InternshipPosting.findById(id).lean();
        const body = {
            title: current!.title,
            description: current!.description,
            supervisorId,
            startDate: current!.startDate,
            endDate: current!.endDate,
            applicationLimit: 5,
            signUpDeadline: current!.signUpDeadline,
            eligibleMajors: ["CS"],
            eligibleSemesters: [5],
        };
        const res = await coordinator
            .put(`/api/internships/${id}`)
            .send({ ...body, capacity: 1 })
            .expect(409);
        expect(res.body.error).toMatch(/2 student\(s\) already accepted/);
        await coordinator.put(`/api/internships/${id}`).send({ ...body, capacity: 2 }).expect(200);
    });

    it("Req 142: notifies the student of the decision, with the note", async () => {
        const id = await posting({ capacity: 1 });
        const acceptedStudent = await student();
        const rejectedStudent = await student();
        const acceptedLink = await apply(acceptedStudent, id);
        const rejectedLink = await apply(rejectedStudent, id);
        await decide(id, acceptedLink, "accept").expect(200);
        await decide(id, rejectedLink, "reject", "The seats were filled").expect(200);

        const accepted = await Notification.find({
            userId: acceptedStudent._id,
            title: "Internship application accepted",
        });
        expect(accepted).toHaveLength(1);
        expect(accepted[0]?.link).toMatchObject({ kind: "internship", id });

        const rejected = await Notification.find({
            userId: rejectedStudent._id,
            title: "Internship application rejected",
        });
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.body).toMatch(/The seats were filled/);

        // A refused decision sends nothing new.
        await decide(id, rejectedLink, "accept").expect(409);
        expect(
            await Notification.countDocuments({ userId: rejectedStudent._id, "link.id": id }),
        ).toBe(
            // "Application submitted" (Req 136/138) and the decision. (The student was
            // created after the posting, so there is no "New internship posting".)
            2,
        );
    });

    it("lets only the posting's supervisor decide", async () => {
        const id = await posting();
        const linkId = await apply(await student(), id);
        await coordinator.post(`/api/internships/${id}/applicants/${linkId}/accept`).expect(403);
        const other = await login("decision.other@guc.edu.eg");
        await other.post(`/api/internships/${id}/applicants/${linkId}/accept`).expect(404);
        await decide(id, "aaaaaaaaaaaaaaaaaaaaaaaa", "accept").expect(404);
        await decide(id, "not-an-id", "accept").expect(400);
        expect((await InternshipStudent.findById(linkId))?.status).toBe("Applied");
    });
});
