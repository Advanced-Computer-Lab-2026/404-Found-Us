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

describe("Req 136 and 144: application and withdrawal notifications", () => {
    let app: Express, db: MongoMemoryReplSet, password: string;
    // The posting's supervisor (an Advisor), who is notified instead of the Coordinators.
    let supervisorId: string;
    let coordinator: ReturnType<typeof request.agent>;
    let coordA: InstanceType<typeof User>, coordB: InstanceType<typeof User>;
    let s: InstanceType<typeof User>;
    let postingId: string;

    async function login(email: string) {
        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({ email, password: "Password123!" }).expect(200);
        return agent;
    }
    /** Notifications about this posting, other than the "New internship posting" one. */
    const notes = (title: string) =>
        Notification.find({ "link.id": postingId, title }).sort({ createdAt: 1 });

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        coordA = await User.create({
            fullName: "Coordinator A",
            email: "notes.coord.a@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        coordB = await User.create({
            fullName: "Coordinator B",
            email: "notes.coord.b@guc.edu.eg",
            password,
            role: "Coordinator",
        });
        s = await User.create({
            fullName: "Notified Student",
            email: "notes.student@student.guc.edu.eg",
            password,
            role: "Normal Student",
            student: {
                studentId: "61-40001",
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                workflow: { status: "Schedule Assigned" },
            },
        });
        supervisorId = String(
            (
                await User.create({
                    fullName: "Dr. Supervisor",
                    email: "notes.advisor@guc.edu.eg",
                    password,
                    role: "Advisor",
                })
            )._id,
        );
        await Promise.all([InternshipPosting.init(), InternshipStudent.init()]);
        coordinator = await login("notes.coord.a@guc.edu.eg");
        postingId = (
            await coordinator
                .post("/api/internships")
                .send({
                    title: "Notified internship",
                    description: "Internship work.",
                    supervisorId,
                    startDate: inDays(30),
                    endDate: inDays(58),
                    capacity: 2,
                    signUpDeadline: inDays(20),
                    eligibleMajors: ["CS"],
                    eligibleSemesters: [5],
                })
                .expect(201)
        ).body._id;
    });
    afterAll(async () => {
        await stopTestServer(db);
    });

    it("confirms an application to the student and notifies only the supervisor", async () => {
        const agent = await login(s.email);
        await agent.post(`/api/internships/${postingId}/apply`).expect(200);

        const confirmations = await notes("Internship application submitted");
        expect(confirmations.map((n) => String(n.userId))).toEqual([String(s._id)]);
        expect(confirmations[0]?.link?.kind).toBe("internship");

        const staff = await notes("New internship application");
        expect(staff.map((n) => String(n.userId))).toEqual([supervisorId]);
        expect(staff[0]?.body).toMatch(/Notified Student \(61-40001\)/);
        // Req 144: Coordinators are no longer told.
        expect(
            await Notification.countDocuments({
                userId: { $in: [coordA._id, coordB._id] },
                "link.id": postingId,
            }),
        ).toBe(0);
    });

    it("confirms a withdrawal to the student and notifies only the supervisor", async () => {
        const agent = await login(s.email);
        await agent.post(`/api/internships/${postingId}/withdraw`).expect(200);

        const confirmations = await notes("Internship withdrawal confirmed");
        expect(confirmations.map((n) => String(n.userId))).toEqual([String(s._id)]);
        const staff = await notes("Internship withdrawal");
        expect(staff.map((n) => String(n.userId))).toEqual([supervisorId]);
    });

    it("notifies again when the student applies a second time", async () => {
        const agent = await login(s.email);
        await agent.post(`/api/internships/${postingId}/apply`).expect(200);
        expect(await notes("Internship application submitted")).toHaveLength(2);
        expect(await notes("New internship application")).toHaveLength(2);
    });

    it("notifies nobody on staff for a posting without a supervisor account", async () => {
        const id = (
            await coordinator
                .post("/api/internships")
                .send({
                    title: "Older posting",
                    description: "Internship work.",
                    supervisorId,
                    startDate: inDays(30),
                    endDate: inDays(58),
                    capacity: 2,
                    signUpDeadline: inDays(20),
                    eligibleMajors: ["CS"],
                    eligibleSemesters: [5],
                })
                .expect(201)
        ).body._id as string;
        // Like a posting saved before supervisors were chosen from a list.
        await InternshipPosting.updateOne({ _id: id }, { $unset: { supervisor: 1 } });
        await (await login(s.email)).post(`/api/internships/${id}/apply`).expect(200);
        expect(
            await Notification.countDocuments({ "link.id": id, title: "New internship application" }),
        ).toBe(0);
    });

    it("sends nothing when the application is refused", async () => {
        const before = await Notification.countDocuments({ "link.id": postingId });
        const agent = await login(s.email);
        await agent.post(`/api/internships/${postingId}/apply`).expect(409); // already applied
        expect(await Notification.countDocuments({ "link.id": postingId })).toBe(before);
    });
});
