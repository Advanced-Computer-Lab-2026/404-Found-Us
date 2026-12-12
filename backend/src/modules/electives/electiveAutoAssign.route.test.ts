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

/*
 * Six seats: AA 1, AA 2 and AA 3 have two each. "chose" gets AA 1 and AA 2 approved
 * while the window is open, leaving four. Three Normal Students did not submit
 * (one withdrew): the first two get two electives each, the third none.
 */
describe("Req 143: auto-assigning electives after the window closes", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let coordinator: ReturnType<typeof request.agent>;
    const offering: Record<string, string> = {};

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }
    const seats = async (code: string) => (await CourseOffering.findById(offering[code]))!.electiveSeats?.taken ?? 0;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const winter = await AcademicTerm.create({ name: "Winter 2026", academicYear: "2026/2027", season: "Winter", isActive: true });
        await ElectiveWindow.create({
            term: winter._id,
            opensAt: new Date(Date.now() - 2 * DAY),
            closesAt: new Date(Date.now() + 7 * DAY),
            electivesRequired: 2,
        });
        for (const code of ["AA 1", "AA 2", "AA 3"]) {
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
                electiveSeats: { capacity: 2, taken: 0 },
            });
            offering[code] = created._id.toString();
        }
        await User.create({ email: "aa.coord@guc.edu.eg", password, fullName: "Assign Coordinator", role: "Coordinator" });
        const advisor = await User.create({ email: "aa.advisor@guc.edu.eg", password, fullName: "Assign Advisor", role: "Advisor" });
        const student = (
            email: string,
            id: string,
            role: "Normal Student" | "Advising Student" = "Normal Student",
            major: "CS" | "DMET" = "CS",
            semester = 9,
        ) =>
            User.create({
                email,
                password,
                fullName: email.split("@")[0],
                role,
                student: {
                    studentId: id,
                    studentType: role === "Normal Student" ? "Normal" : "Advising",
                    major,
                    currentSemester: semester,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.0,
                    ...(role === "Advising Student" ? { assignedAdvisorId: advisor._id } : {}),
                    workflow: { status: "Not Started" },
                },
            });
        await student("aa.idle@student.guc.edu.eg", "74-00001");
        await student("aa.withdrew@student.guc.edu.eg", "74-00002");
        await student("aa.late@student.guc.edu.eg", "74-00003");
        await student("aa.dmet@student.guc.edu.eg", "74-00004", "Normal Student", "DMET");
        await student("aa.advising@student.guc.edu.eg", "74-00005", "Advising Student");
        await student("aa.spring@student.guc.edu.eg", "74-00006", "Normal Student", "CS", 10);
        await student("aa.pending@student.guc.edu.eg", "74-00007");
        await student("aa.chose@student.guc.edu.eg", "74-00009");

        const chose = await login("aa.chose@student.guc.edu.eg");
        expect((await chose.post(base).send({ choices: [offering["AA 1"], offering["AA 2"]] })).status).toBe(201);
        // Req 139: a Coordinator approves a Normal Student's choices, which takes the seats.
        expect(
            (
                await (await login("aa.coord@guc.edu.eg"))
                    .post("/api/electives/selection/students/74-00009/review")
                    .send({ decisions: [{ offeringId: offering["AA 1"], decision: "approve" }, { offeringId: offering["AA 2"], decision: "approve" }] })
            ).status,
        ).toBe(200);
        // Submitted in time, but the Coordinator has not decided yet: not auto-assigned.
        const pending = await login("aa.pending@student.guc.edu.eg");
        expect((await pending.post(base).send({ choices: [offering["AA 3"], offering["AA 1"]] })).status).toBe(201);
        const withdrew = await login("aa.withdrew@student.guc.edu.eg");
        expect((await withdrew.post(base).send({ choices: [offering["AA 3"], offering["AA 1"]] })).status).toBe(201);
        expect((await withdrew.post(`${base}/withdraw`)).status).toBe(200);
        coordinator = await login("aa.coord@guc.edu.eg");
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("waits for the window to close", async () => {
        const list = await coordinator.get(`${base}/students`);
        expect(list.body.autoAssign).toEqual({ ready: false, students: 4 });
        const res = await coordinator.post(`${base}/auto-assign`);
        expect(res.status).toBe(409);
        expect(res.body.error).toMatch(/closed/);
    });

    it("assigns Normal Students who did not submit, and lists who needs manual handling", async () => {
        await ElectiveWindow.updateMany({}, { $set: { closesAt: new Date(Date.now() - 60_000) } });
        expect((await coordinator.get(`${base}/students`)).body.autoAssign).toEqual({ ready: true, students: 4 });

        const res = await coordinator.post(`${base}/auto-assign`);
        expect(res.status).toBe(200);
        const { assigned, manual, advising } = res.body;
        expect(assigned.map((a: { studentId: string }) => a.studentId)).toEqual(["74-00001", "74-00002"]);
        for (const row of assigned) expect(row.electives).toHaveLength(2);
        expect(manual).toEqual([
            { studentId: "74-00003", fullName: "aa.late", electives: [], reason: "No eligible elective has a seat left" },
            { studentId: "74-00004", fullName: "aa.dmet", electives: [], reason: "No eligible electives this term" },
            { studentId: "74-00007", fullName: "aa.pending", electives: [], reason: "Choices waiting for a coordinator decision" },
        ]);
        expect(advising).toEqual([{ studentId: "74-00005", fullName: "aa.advising", status: "Not Started" }]);

        // Every seat is used, never more than the capacity.
        expect([await seats("AA 1"), await seats("AA 2"), await seats("AA 3")]).toEqual([2, 2, 2]);
        const idle = await User.findOne({ email: "aa.idle@student.guc.edu.eg" });
        const selection = await ElectiveSelection.findOne({ student: idle!._id });
        expect(selection).toMatchObject({ status: "Auto-assigned", studentType: "Normal" });
        expect(selection!.choices.every((c) => c.status === "confirmed")).toBe(true);
        expect(await Notification.exists({ userId: idle!._id, title: "Electives assigned" })).toBeTruthy();

        // The student who chose in time keeps their choices; the Spring student is left alone.
        const chose = await User.findOne({ email: "aa.chose@student.guc.edu.eg" });
        expect((await ElectiveSelection.findOne({ student: chose!._id }))!.status).toBe("Approved");
        const spring = await User.findOne({ email: "aa.spring@student.guc.edu.eg" });
        expect(await ElectiveSelection.exists({ student: spring!._id })).toBeNull();
    });

    it("shows the result in the list and assigns nobody twice", async () => {
        const list = await coordinator.get(`${base}/students`).query({ status: "Auto-assigned" });
        expect(list.body.rows.map((r: { studentId: string }) => r.studentId)).toEqual(["74-00001", "74-00002"]);
        expect(list.body.autoAssign.students).toBe(2); // late and dmet, still without electives

        const again = await coordinator.post(`${base}/auto-assign`);
        expect(again.status).toBe(200);
        expect(again.body.assigned).toEqual([]);
        expect(again.body.manual).toHaveLength(3);
        expect([await seats("AA 1"), await seats("AA 2"), await seats("AA 3")]).toEqual([2, 2, 2]);
    });

    it("is for coordinators only", async () => {
        expect((await (await login("aa.advisor@guc.edu.eg")).post(`${base}/auto-assign`)).status).toBe(403);
    });
});
