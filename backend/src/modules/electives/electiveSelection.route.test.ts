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
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { Notification } from "../notifications/Notification.js";
import { ElectiveSelection } from "./ElectiveSelection.js";
import { ElectiveWindow } from "./ElectiveWindow.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;
const base = "/api/electives/selection";

describe("Req 136: submitting ranked elective choices", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    const offering: Record<string, string> = {};

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    async function seatsTaken(code: string) {
        return (await CourseOffering.findById(offering[code]))!.electiveSeats!.taken;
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
        const spring = await AcademicTerm.create({
            name: "Spring 2027",
            academicYear: "2026/2027",
            season: "Spring",
        });
        const past = await AcademicTerm.create({
            name: "Spring 2026",
            academicYear: "2025/2026",
            season: "Spring",
        });

        const course = (courseCode: string, extra: Record<string, unknown> = {}) =>
            Course.create({
                courseCode,
                courseName: `${courseCode} course`,
                creditHours: 4,
                lectureHours: 2,
                tutorialHours: 2,
                courseType: "elective",
                faculty: "General",
                recommendedSemester: 9,
                offeringSeason: "Winter",
                prerequisites: [],
                ...extra,
            });
        const math = await Course.create({
            courseCode: "MATH 501",
            courseName: "Discrete Math",
            creditHours: 4,
            courseType: "core",
            faculty: "Common",
            recommendedSemester: 5,
            offeringSeason: "Winter",
        });
        await Course.create({
            courseCode: "DMET 603",
            courseName: "Digital Signal Processing",
            creditHours: 4,
            courseType: "core",
            faculty: "DMET",
            recommendedSemester: 6,
            offeringSeason: "Spring",
        });
        const placeholder = await course("ELV 9-I", { faculty: "CSEN/DMET" });

        const electives = {
            "ELV 901": await course("ELV 901", { prerequisites: ["MATH 501"] }),
            "ELV 902": await course("ELV 902"),
            "ELV 903": await course("ELV 903"), // one seat
            "ELV 904": await course("ELV 904"), // full
            "ELV 905": await course("ELV 905", { prerequisites: ["DMET 603"] }), // not passed
            "ELV 906": await course("ELV 906"),
            "ELV 907": await course("ELV 907"),
            "ELV 908": await course("ELV 908"),
            "ELV 1001": await course("ELV 1001", { recommendedSemester: 10, offeringSeason: "Spring" }),
        };
        const seats: Record<string, [capacity: number, taken: number]> = {
            "ELV 903": [1, 0],
            "ELV 904": [5, 5],
        };
        for (const [code, doc] of Object.entries(electives)) {
            const spr = doc.offeringSeason === "Spring";
            const [capacity, taken] = seats[code] ?? [20, 0];
            const created = await CourseOffering.create({
                course: doc._id,
                term: spr ? spring._id : winter._id,
                eligibleGroups: [["MET", spr ? 10 : 9], ["DMET", spr ? 10 : 9]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                electiveSeats: { capacity, taken },
            });
            offering[code] = created._id.toString();
        }

        await User.create({
            email: "el.coord@guc.edu.eg",
            password,
            fullName: "Elective Coordinator",
            role: "Coordinator",
        });
        const advisor = await User.create({
            email: "el.advisor@guc.edu.eg",
            password,
            fullName: "Elective Advisor",
            role: "Advisor",
        });
        const student = (
            email: string,
            role: "Normal Student" | "Advising Student",
            semester: number,
            studentId: string,
        ) =>
            User.create({
                email,
                password,
                fullName: email,
                role,
                student: {
                    studentId,
                    studentType: role === "Normal Student" ? "Normal" : "Advising",
                    major: "CS",
                    currentSemester: semester,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.0,
                    ...(role === "Advising Student" ? { assignedAdvisorId: advisor._id } : {}),
                    workflow: { status: "Not Started" },
                },
            });
        const students = [
            await student("normal.a@student.guc.edu.eg", "Normal Student", 9, "70-00001"),
            await student("normal.b@student.guc.edu.eg", "Normal Student", 9, "70-00002"),
            await student("normal.c@student.guc.edu.eg", "Normal Student", 9, "70-00003"),
            await student("normal.d@student.guc.edu.eg", "Normal Student", 9, "70-00004"),
            await student("advising.a@student.guc.edu.eg", "Advising Student", 9, "70-00005"),
            await student("advising.b@student.guc.edu.eg", "Advising Student", 9, "70-00006"),
        ];
        await student("normal.eight@student.guc.edu.eg", "Normal Student", 8, "70-00007");
        await student("normal.ten@student.guc.edu.eg", "Normal Student", 10, "70-00008");
        for (const s of students) {
            await AcademicRecord.create({ student: s._id, course: math._id, term: past._id, status: "completed", grade: "B" });
        }

        // advising.b already has 24 h in the draft, plus the placeholder that the
        // chosen electives replace (not counted).
        const advisingB = students[5]!;
        const line = (c: { _id: unknown; courseCode: string }, hours: number) => ({
            course: c._id,
            courseCode: c.courseCode,
            courseName: c.courseCode,
            creditHours: hours,
            addedBy: advisor._id,
            addedAt: new Date(),
        });
        await AdvisingSchedule.collection.insertOne({
            studentId: advisingB._id,
            termId: winter._id,
            status: "draft",
            createdBy: advisor._id,
            mandatoryCourses: [],
            additionalCourses: [line(math, 24), line(placeholder, 4)],
            bachelorProject: null,
            selectedSlots: [],
            revisionComments: [],
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("lists the eligible electives: this season, prerequisites passed, full ones marked", async () => {
        const res = await (await login("normal.a@student.guc.edu.eg")).get(base);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ electiveCount: 2, window: { state: "open" }, seasonMatches: true });
        const codes = res.body.electives.map((e: { courseCode: string }) => e.courseCode);
        // ELV 905 needs DMET 603 (not passed); ELV 1001 is a Spring elective; the
        // placeholder has no seats so it is not a choosable elective.
        expect(codes).toEqual(["ELV 901", "ELV 902", "ELV 903", "ELV 904", "ELV 906", "ELV 907", "ELV 908"]);
        const full = res.body.electives.find((e: { courseCode: string }) => e.courseCode === "ELV 904");
        expect(full).toMatchObject({ full: true, seatsLeft: 0 });
    });

    it("is only for 9th- and 10th-semester students in their own season", async () => {
        expect((await (await login("normal.eight@student.guc.edu.eg")).get(base)).status).toBe(403);
        expect((await (await login("el.advisor@guc.edu.eg")).get(base)).status).toBe(403);
        // A 10th-semester student chooses in Spring, not in this Winter term.
        const ten = await login("normal.ten@student.guc.edu.eg");
        expect((await ten.get(base)).body).toMatchObject({ seasonMatches: false, electives: [] });
        const refused = await ten.post(base).send({ choices: [offering["ELV 902"], offering["ELV 906"]] });
        expect(refused.status).toBe(409);
    });

    it("checks the choices: the required number, no duplicates, only eligible and not full", async () => {
        const agent = await login("normal.a@student.guc.edu.eg");
        const post = (choices: unknown) => agent.post(base).send({ choices });
        expect((await post([offering["ELV 902"]])).status).toBe(400); // fewer than 2
        expect((await post([offering["ELV 902"], offering["ELV 902"]])).status).toBe(400);
        expect((await post([offering["ELV 902"], "not-an-id"])).status).toBe(400);
        expect((await post([offering["ELV 902"], offering["ELV 905"]])).status).toBe(409); // prerequisite
        expect((await post([offering["ELV 902"], offering["ELV 1001"]])).status).toBe(409); // other season
        expect((await post([offering["ELV 902"], offering["ELV 904"]])).status).toBe(409); // full
        const tooMany = [901, 902, 903, 906, 907, 908].map((n) => offering[`ELV ${n}`]);
        expect((await post(tooMany)).status).toBe(400); // 2 + at most 3 alternatives
        expect(await ElectiveSelection.countDocuments()).toBe(0);
    });

    it("sends a Normal Student's choices to the Coordinator without taking a seat", async () => {
        const agent = await login("normal.a@student.guc.edu.eg");
        const before = [await seatsTaken("ELV 901"), await seatsTaken("ELV 902"), await seatsTaken("ELV 906")];
        const res = await agent
            .post(base)
            .send({ choices: [offering["ELV 901"], offering["ELV 902"], offering["ELV 906"]] });
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({ status: "Submitted", studentType: "Normal" });
        expect(res.body.creditCheck ?? null).toBeNull();
        expect(res.body.choices.map((c: { courseCode: string; status: string; rank: number }) => [c.rank, c.courseCode, c.status])).toEqual([
            [1, "ELV 901", "submitted"],
            [2, "ELV 902", "submitted"],
            [3, "ELV 906", "alternative"],
        ]);
        // Seats are taken only when the Coordinator approves (Req 139).
        expect([await seatsTaken("ELV 901"), await seatsTaken("ELV 902"), await seatsTaken("ELV 906")]).toEqual(before);
        const coordinator = await User.findOne({ email: "el.coord@guc.edu.eg" });
        expect(await Notification.countDocuments({ userId: coordinator!._id, title: "Elective choices to review" })).toBe(1);

        // Once is enough; changing it is Req 137.
        const again = await agent.post(base).send({ choices: [offering["ELV 907"], offering["ELV 908"]] });
        expect(again.status).toBe(409);
        expect((await agent.get(base)).body.selection).toMatchObject({ status: "Submitted" });
    });

    it("lets two students both choose an elective with one seat left: the seat goes on approval", async () => {
        const [b, c] = [await login("normal.b@student.guc.edu.eg"), await login("normal.c@student.guc.edu.eg")];
        const choices = [offering["ELV 903"], offering["ELV 907"], offering["ELV 908"]];
        const results = await Promise.all([b.post(base).send({ choices }), c.post(base).send({ choices })]);
        expect(results.map((r) => r.status)).toEqual([201, 201]);
        for (const r of results) {
            expect(r.body.choices.map((x: { status: string }) => x.status)).toEqual(["submitted", "submitted", "alternative"]);
        }
        expect(await seatsTaken("ELV 903")).toBe(0);
    });

    it("refuses when no choice has a seat left, and saves nothing", async () => {
        // ELV 904 is full; a full elective is refused before anything is saved.
        const res = await (await login("normal.d@student.guc.edu.eg"))
            .post(base)
            .send({ choices: [offering["ELV 903"], offering["ELV 904"]] });
        expect(res.status).toBe(409);
        expect(await ElectiveSelection.countDocuments({ student: (await User.findOne({ email: "normal.d@student.guc.edu.eg" }))!._id })).toBe(0);
    });

    it("sends an Advising Student's choices to the Advisor without taking a seat", async () => {
        const before = await seatsTaken("ELV 902");
        const res = await (await login("advising.a@student.guc.edu.eg"))
            .post(base)
            .send({ choices: [offering["ELV 902"], offering["ELV 906"], offering["ELV 907"]] });
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({
            status: "Submitted",
            studentType: "Advising",
            creditCheck: { draftHours: 0, electiveHours: 8, allowance: 24, maximum: 34, needsExtraHours: false },
        });
        expect(res.body.choices.map((c: { status: string }) => c.status)).toEqual(["submitted", "submitted", "alternative"]);
        expect(await seatsTaken("ELV 902")).toBe(before);

        const advisor = await User.findOne({ email: "el.advisor@guc.edu.eg" });
        expect(await Notification.countDocuments({ userId: advisor!._id, title: "Elective choices to review" })).toBe(1);
    });

    it("counts an Advising Student's electives toward the credit-hour allowance (Req 83)", async () => {
        // 24 h in the draft (the placeholder elective is not counted) + 8 h = 32 h:
        // above the 24 h allowance, so extra hours are needed, but within 34 h.
        const res = await (await login("advising.b@student.guc.edu.eg"))
            .post(base)
            .send({ choices: [offering["ELV 906"], offering["ELV 907"]] });
        expect(res.status).toBe(201);
        expect(res.body.creditCheck).toMatchObject({ draftHours: 24, electiveHours: 8, needsExtraHours: true });
    });

    it("refuses an Advising Student above the 34-hour maximum", async () => {
        const advisingB = await User.findOne({ email: "advising.b@student.guc.edu.eg" });
        await ElectiveSelection.deleteMany({ student: advisingB!._id });
        await AdvisingSchedule.collection.updateOne(
            { studentId: advisingB!._id },
            { $set: { "additionalCourses.0.creditHours": 28 } },
        );
        const res = await (await login("advising.b@student.guc.edu.eg"))
            .post(base)
            .send({ choices: [offering["ELV 906"], offering["ELV 907"]] });
        expect(res.status).toBe(409);
        expect(res.body.error).toMatch(/36 credit hours, above the 34-hour maximum/);
    });

    it("refuses once the window has closed", async () => {
        await ElectiveWindow.updateMany(
            {},
            { $set: { opensAt: new Date(Date.now() - DAY), closesAt: new Date(Date.now() - DAY / 2) } },
        );
        const agent = await login("normal.d@student.guc.edu.eg");
        expect((await agent.get(base)).body.window.state).toBe("closed");
        const res = await agent.post(base).send({ choices: [offering["ELV 907"], offering["ELV 908"]] });
        expect(res.status).toBe(409);
        expect(res.body.error).toMatch(/closed/);
    });
});
