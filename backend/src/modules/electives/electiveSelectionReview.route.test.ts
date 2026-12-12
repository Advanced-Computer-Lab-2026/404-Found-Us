import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { Notification } from "../notifications/Notification.js";
import { ElectiveWindow } from "./ElectiveWindow.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;
const base = "/api/electives/selection";

describe("Req 139: the Advisor approves or rejects elective choices", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    const offering: Record<string, string> = {};

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }
    const seats = async (code: string) => (await CourseOffering.findById(offering[code]))!.electiveSeats?.taken ?? 0;
    const statuses = (body: { choices: { courseCode: string; status: string }[] }) =>
        body.choices.map((c) => `${c.courseCode}:${c.status}`);
    const approve = (...codes: string[]) => codes.map((code) => ({ offeringId: offering[code], decision: "approve" }));
    const reject = (...codes: string[]) => codes.map((code) => ({ offeringId: offering[code], decision: "reject" }));

    /** Signs the student in and submits their ranked choices. */
    async function submit(email: string, codes: string[]) {
        const res = await (await login(email)).post(base).send({ choices: codes.map((code) => offering[code]) });
        expect(res.status).toBe(201);
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const winter = await AcademicTerm.create({
            name: "Winter 2026",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
        });
        await ElectiveWindow.create({
            term: winter._id,
            opensAt: new Date(Date.now() - DAY),
            closesAt: new Date(Date.now() + 7 * DAY),
            electivesRequired: 2,
        });
        // capacity, taken
        const plan: Record<string, [number, number]> = {
            "RV 1": [10, 0],
            "RV 2": [10, 0],
            "RV 3": [10, 0],
            "RV 4": [1, 0], // one seat, raced for
            "RV 5": [10, 0],
        };
        for (const [code, [capacity, taken]] of Object.entries(plan)) {
            const course = await Course.create({
                courseCode: code,
                courseName: `${code} course`,
                creditHours: 4,
                courseType: "elective",
                faculty: "General",
                recommendedSemester: 9,
                offeringSeason: "Winter",
            });
            const created = await CourseOffering.create({
                course: course._id,
                term: winter._id,
                eligibleGroups: [["MET", 9]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                electiveSeats: { capacity, taken },
            });
            offering[code] = created._id.toString();
        }
        const advisor = await User.create({ email: "rv.advisor@guc.edu.eg", password, fullName: "Review Advisor", role: "Advisor" });
        await User.create({ email: "rv.other@guc.edu.eg", password, fullName: "Other Advisor", role: "Advisor" });
        await User.create({ email: "rv.coord@guc.edu.eg", password, fullName: "Review Coordinator", role: "Coordinator" });
        const student = (email: string, id: string, role: "Normal Student" | "Advising Student" = "Advising Student") =>
            User.create({
                email,
                password,
                fullName: email,
                role,
                student: {
                    studentId: id,
                    studentType: role === "Normal Student" ? "Normal" : "Advising",
                    major: "CS",
                    currentSemester: 9,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.0,
                    ...(role === "Advising Student" ? { assignedAdvisorId: advisor._id } : {}),
                    workflow: { status: "Not Started" },
                },
            });
        for (const [index, name] of ["a", "b", "c", "d", "e", "f"].entries()) {
            await student(`rv.${name}@student.guc.edu.eg`, `72-0000${index + 1}`);
        }
        await student("rv.normal@student.guc.edu.eg", "72-00009", "Normal Student");
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("shows the ranked choices to the advisor and the coordinator, and only they may decide", async () => {
        await submit("rv.a@student.guc.edu.eg", ["RV 1", "RV 2", "RV 3"]);
        const advisor = await login("rv.advisor@guc.edu.eg");
        const view = await advisor.get(`${base}/students/72-00001`);
        expect(view.status).toBe(200);
        expect(view.body).toMatchObject({ mayReview: true, electiveCount: 2, selection: { status: "Submitted" } });
        expect(view.body.selection.choices[0]).toMatchObject({ courseCode: "RV 1", eligible: true, seatsLeft: 10 });
        expect(view.body.selection.history[0]).toMatchObject({ status: "Submitted", by: "rv.a@student.guc.edu.eg" });

        const other = await login("rv.other@guc.edu.eg");
        expect((await other.get(`${base}/students/72-00001`)).body.mayReview).toBe(false);
        expect((await other.post(`${base}/students/72-00001/review`).send({ decisions: approve("RV 1") })).status).toBe(403);
        expect((await (await login("rv.coord@guc.edu.eg")).get(`${base}/students/72-00001`)).body.mayReview).toBe(true);
        expect((await (await login("rv.b@student.guc.edu.eg")).get(`${base}/students/72-00001`)).status).toBe(403);
    });

    it("approves both electives: takes their seats, stores the note and tells the student", async () => {
        const advisor = await login("rv.advisor@guc.edu.eg");
        const res = await advisor
            .post(`${base}/students/72-00001/review`)
            .send({ decisions: approve("RV 1", "RV 2"), note: "Good picks." });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: "Approved", responseNote: "Good picks." });
        expect(statuses(res.body)).toEqual(["RV 1:approved", "RV 2:approved", "RV 3:alternative"]);
        expect([await seats("RV 1"), await seats("RV 2")]).toEqual([1, 1]);
        const student = await User.findOne({ email: "rv.a@student.guc.edu.eg" });
        expect(await Notification.exists({ userId: student!._id, title: "Elective choices approved" })).toBeTruthy();

        // Never more than the required number of electives.
        const extra = await advisor.post(`${base}/students/72-00001/review`).send({ decisions: approve("RV 3") });
        expect(extra.status).toBe(409);
        expect(await seats("RV 3")).toBe(0);
    });

    it("rejecting an approved choice gives its seat back, and an alternative can be approved instead", async () => {
        const advisor = await login("rv.advisor@guc.edu.eg");
        const res = await advisor
            .post(`${base}/students/72-00001/review`)
            .send({ decisions: [...reject("RV 2"), ...approve("RV 3")] });
        expect(res.status).toBe(200);
        expect(statuses(res.body)).toEqual(["RV 1:approved", "RV 2:rejected", "RV 3:approved"]);
        expect([await seats("RV 1"), await seats("RV 2"), await seats("RV 3")]).toEqual([1, 0, 1]);
    });

    it("offers only the approved electives as additional courses in the advising schedule", async () => {
        const termId = (await AcademicTerm.findOne({ isActive: true }))!._id.toString();
        const advisor = await login("rv.advisor@guc.edu.eg");
        const electiveCodes = async (studentId: string) => {
            const res = await advisor.get(`/api/advising-schedules/${studentId}/eligible-courses`).query({ termId });
            expect(res.status).toBe(200);
            return res.body.courses
                .map((c: { courseCode: string }) => c.courseCode)
                .filter((code: string) => code.startsWith("RV "))
                .sort();
        };
        // rv.a: RV 1 and RV 3 approved, RV 2 rejected.
        expect(await electiveCodes("72-00001")).toEqual(["RV 1", "RV 3"]);
        // rv.f has submitted nothing: no elective until the advisor approves one.
        expect(await electiveCodes("72-00006")).toEqual([]);
    });

    it("rejects with a note when nothing is left to approve", async () => {
        await submit("rv.c@student.guc.edu.eg", ["RV 2", "RV 5"]);
        const res = await (await login("rv.advisor@guc.edu.eg"))
            .post(`${base}/students/72-00003/review`)
            .send({ decisions: reject("RV 2", "RV 5"), note: "Please choose electives closer to your track." });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: "Rejected", responseNote: "Please choose electives closer to your track." });
        // The student can rank again: their change goes back to the advisor.
        const again = await (await login("rv.c@student.guc.edu.eg"))
            .put(base)
            .send({ choices: [offering["RV 1"], offering["RV 3"]] });
        expect(again.status).toBe(200);
        expect(again.body.status).toBe("Submitted");
    });

    it("gives the last seat to exactly one of two approvals at the same time", async () => {
        await submit("rv.d@student.guc.edu.eg", ["RV 4", "RV 5"]);
        await submit("rv.e@student.guc.edu.eg", ["RV 4", "RV 5"]);
        const [one, two] = [await login("rv.advisor@guc.edu.eg"), await login("rv.coord@guc.edu.eg")];
        const results = await Promise.all([
            one.post(`${base}/students/72-00004/review`).send({ decisions: approve("RV 4") }),
            two.post(`${base}/students/72-00005/review`).send({ decisions: approve("RV 4") }),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(results.find((r) => r.status === 409)!.body.error).toMatch(/no seats left/);
        expect(await seats("RV 4")).toBe(1);
    });

    it("lets only a Coordinator decide on a Normal Student's choices", async () => {
        await submit("rv.normal@student.guc.edu.eg", ["RV 1", "RV 5"]);
        // Advisors do not handle Normal Students.
        const advisor = await login("rv.advisor@guc.edu.eg");
        expect((await advisor.get(`${base}/students/72-00009`)).status).toBe(404);
        expect((await advisor.post(`${base}/students/72-00009/review`).send({ decisions: approve("RV 1") })).status).toBe(404);

        const coordinator = await login("rv.coord@guc.edu.eg");
        const view = await coordinator.get(`${base}/students/72-00009`);
        expect(view.status).toBe(200);
        expect(view.body).toMatchObject({ studentType: "Normal", mayReview: true, selection: { status: "Submitted" } });

        const before = [await seats("RV 1"), await seats("RV 5")];
        const res = await coordinator
            .post(`${base}/students/72-00009/review`)
            .send({ decisions: approve("RV 1", "RV 5"), note: "Approved." });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: "Approved", studentType: "Normal" });
        expect(res.body.creditCheck ?? null).toBeNull();
        expect([await seats("RV 1"), await seats("RV 5")]).toEqual([before[0]! + 1, before[1]! + 1]);
        const student = await User.findOne({ email: "rv.normal@student.guc.edu.eg" });
        const note = await Notification.findOne({ userId: student!._id, title: "Elective choices approved" });
        expect(note?.body).toBe("The coordinator's note: Approved.");
    });

    it("refuses a student with nothing submitted, or no decisions", async () => {
        const coordinator = await login("rv.coord@guc.edu.eg");
        expect((await coordinator.post(`${base}/students/72-00006/review`).send({ decisions: approve("RV 1") })).status).toBe(409);
        expect((await coordinator.post(`${base}/students/72-00006/review`).send({ decisions: [] })).status).toBe(400);
    });
});
