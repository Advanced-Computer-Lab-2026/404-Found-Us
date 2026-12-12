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
import { ElectiveSelection } from "./ElectiveSelection.js";
import { ElectiveWindow } from "./ElectiveWindow.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;
const base = "/api/electives/selection";

describe("Req 137: viewing, changing and withdrawing elective choices", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    const offering: Record<string, string> = {};

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }
    const seats = async (code: string) => (await CourseOffering.findById(offering[code]))!.electiveSeats!.taken;
    const statuses = (body: { choices: { courseCode: string; status: string }[] }) =>
        body.choices.map((c) => `${c.courseCode}:${c.status}`);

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
            "EL 1": [10, 0],
            "EL 2": [10, 0],
            "EL 3": [10, 0],
            "EL 4": [1, 1], // full
            "EL 5": [10, 0],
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
        await User.create({ email: "chg.coord@guc.edu.eg", password, fullName: "Change Coordinator", role: "Coordinator" });
        const advisor = await User.create({ email: "chg.advisor@guc.edu.eg", password, fullName: "Change Advisor", role: "Advisor" });
        const student = (email: string, role: "Normal Student" | "Advising Student", id: string) =>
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
        await student("chg.normal@student.guc.edu.eg", "Normal Student", "71-00001");
        await student("chg.advising@student.guc.edu.eg", "Advising Student", "71-00002");
        await student("chg.fresh@student.guc.edu.eg", "Normal Student", "71-00003");
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("shows Not Started before anything is submitted, and nothing can be changed yet", async () => {
        const agent = await login("chg.fresh@student.guc.edu.eg");
        expect((await agent.get(base)).body).toMatchObject({ status: "Not Started", selection: null });
        expect((await agent.put(base).send({ choices: [offering["EL 1"], offering["EL 2"]] })).status).toBe(409);
        expect((await agent.post(`${base}/withdraw`)).status).toBe(409);
    });

    it("lets a Normal Student change choices the Coordinator has not approved, keeping the approved one", async () => {
        const agent = await login("chg.normal@student.guc.edu.eg");
        const submitted = await agent.post(base).send({ choices: [offering["EL 1"], offering["EL 2"]] });
        expect(submitted.status).toBe(201);
        expect(submitted.body.status).toBe("Submitted");
        expect([await seats("EL 1"), await seats("EL 2")]).toEqual([0, 0]);

        // The Coordinator approves EL 1, which takes its seat (Req 139).
        const coordinator = await login("chg.coord@guc.edu.eg");
        const review = await coordinator
            .post(`${base}/students/71-00001/review`)
            .send({ decisions: [{ offeringId: offering["EL 1"], decision: "approve" }] });
        expect(review.status).toBe(200);
        expect(await seats("EL 1")).toBe(1);

        // EL 1 stays approved; EL 2 is swapped for EL 3; EL 5 as a backup.
        const changed = await agent
            .put(base)
            .send({ choices: [offering["EL 1"], offering["EL 3"], offering["EL 5"]] });
        expect(changed.status).toBe(200);
        expect(changed.body.status).toBe("Submitted");
        expect(statuses(changed.body)).toEqual(["EL 1:approved", "EL 3:submitted", "EL 5:alternative"]);
        expect([await seats("EL 1"), await seats("EL 2"), await seats("EL 3")]).toEqual([1, 0, 0]);
        const coord = await User.findOne({ email: "chg.coord@guc.edu.eg" });
        expect(await Notification.countDocuments({ userId: coord!._id, title: "Elective choices changed" })).toBe(1);

        const dropApproved = await agent.put(base).send({ choices: [offering["EL 2"], offering["EL 3"]] });
        expect(dropApproved.status).toBe(409);
        expect(dropApproved.body.error).toMatch(/EL 1 is approved by the coordinator/);

        const view = (await agent.get(base)).body;
        expect(view).toMatchObject({ status: "Submitted" });
        const history = (await ElectiveSelection.findById(view.selection.id))!.history.map((h) => h.note ?? h.status);
        expect(history).toEqual(["Submitted", "Submitted", "Changed choices"]);
    });

    it("refuses a full elective, and changes nothing", async () => {
        const agent = await login("chg.normal@student.guc.edu.eg");
        const res = await agent.put(base).send({ choices: [offering["EL 1"], offering["EL 4"]] });
        expect(res.status).toBe(409);
        expect(res.body.error).toMatch(/no seats left/);
        expect([await seats("EL 1"), await seats("EL 4")]).toEqual([1, 1]);
    });

    it("withdraws everything, giving every seat back, and lets the student submit again", async () => {
        const agent = await login("chg.normal@student.guc.edu.eg");
        const res = await agent.post(`${base}/withdraw`);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe("Withdrawn");
        expect(statuses(res.body)).toEqual(["EL 1:withdrawn", "EL 3:withdrawn", "EL 5:withdrawn"]);
        expect(await seats("EL 1")).toBe(0); // the approved seat is given back

        // Withdrawing twice changes nothing, and seats never go below zero.
        expect((await agent.post(`${base}/withdraw`)).status).toBe(409);
        expect(await seats("EL 1")).toBe(0);

        const again = await agent.post(base).send({ choices: [offering["EL 1"], offering["EL 5"]] });
        expect(again.status).toBe(201);
        expect(again.body.status).toBe("Submitted");
        expect([await seats("EL 1"), await seats("EL 5")]).toEqual([0, 0]);
    });

    it("lets an Advising Student change submitted choices, and tells the Advisor", async () => {
        const agent = await login("chg.advising@student.guc.edu.eg");
        expect((await agent.post(base).send({ choices: [offering["EL 2"], offering["EL 3"]] })).status).toBe(201);
        const changed = await agent.put(base).send({ choices: [offering["EL 3"], offering["EL 5"]] });
        expect(changed.status).toBe(200);
        expect(changed.body.status).toBe("Submitted");
        expect(statuses(changed.body)).toEqual(["EL 3:submitted", "EL 5:submitted"]);
        // Still no seats taken for an Advising Student.
        expect([await seats("EL 2"), await seats("EL 3")]).toEqual([0, 0]);
        const advisor = await User.findOne({ email: "chg.advisor@guc.edu.eg" });
        expect(await Notification.countDocuments({ userId: advisor!._id, title: "Elective choices changed" })).toBe(1);
    });

    it("never lets an Advising Student change an approved choice, but withdrawing gives its seat back", async () => {
        // Req 139 is not built yet: approve EL 3 directly, as the Advisor would, seat included.
        const student = await User.findOne({ email: "chg.advising@student.guc.edu.eg" });
        await ElectiveSelection.updateOne(
            { student: student!._id },
            { $set: { "choices.0.status": "approved", responseNote: "EL 3 approved." } },
        );
        await CourseOffering.updateOne({ _id: offering["EL 3"] }, { $inc: { "electiveSeats.taken": 1 } });

        const agent = await login("chg.advising@student.guc.edu.eg");
        expect((await agent.get(base)).body.selection.responseNote).toBe("EL 3 approved.");

        const dropApproved = await agent.put(base).send({ choices: [offering["EL 1"], offering["EL 5"]] });
        expect(dropApproved.status).toBe(409);
        expect(dropApproved.body.error).toMatch(/EL 3 is approved by your advisor/);

        // The other choice may still change while EL 3 stays.
        const changed = await agent.put(base).send({ choices: [offering["EL 3"], offering["EL 2"]] });
        expect(changed.status).toBe(200);
        expect(statuses(changed.body)).toEqual(["EL 3:approved", "EL 2:submitted"]);
        expect(await seats("EL 3")).toBe(1);

        const withdrawn = await agent.post(`${base}/withdraw`);
        expect(withdrawn.status).toBe(200);
        expect(await seats("EL 3")).toBe(0); // the approved seat is given back
    });

    it("refuses changes and withdrawals once the window has closed", async () => {
        await ElectiveWindow.updateMany({}, { $set: { closesAt: new Date(Date.now() - DAY / 2), opensAt: new Date(Date.now() - DAY) } });
        const agent = await login("chg.normal@student.guc.edu.eg");
        expect((await agent.put(base).send({ choices: [offering["EL 1"], offering["EL 2"]] })).status).toBe(409);
        expect((await agent.post(`${base}/withdraw`)).status).toBe(409);
        expect((await agent.get(base)).body.selection.status).toBe("Submitted");
    });
});
