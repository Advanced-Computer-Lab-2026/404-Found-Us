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
import { ElectiveWindow } from "./ElectiveWindow.js";
import { ElectivePriority } from "./ElectivePriority.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;
const dashboard = "/api/electives/selection/dashboard";

/*
 * DB 1 is open to both majors and is a priority elective with a target of 5;
 * DB 2 is for CS only, DB 3 for DMET only. Ten seats each. Two CS students
 * and one DMET student; one CS student and the DMET student have chosen, and
 * the Coordinator approved their choices (Req 139), which took the seats.
 */
describe("Req 142: the elective enrollment dashboard", () => {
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
    type Row = { courseCode: string };
    const byCode = (body: { rows: Row[] }) => Object.fromEntries(body.rows.map((row) => [row.courseCode, row]));

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);
        const winter = await AcademicTerm.create({ name: "Winter 2026", academicYear: "2026/2027", season: "Winter", isActive: true });
        await ElectiveWindow.create({
            term: winter._id,
            opensAt: new Date(Date.now() - DAY),
            closesAt: new Date(Date.now() + 7 * DAY),
            electivesRequired: 2,
        });
        const groups: Record<string, [string, number][]> = {
            "DB 1": [["MET", 9], ["DMET", 9]],
            "DB 2": [["MET", 9]],
            "DB 3": [["DMET", 9]],
        };
        for (const code of ["DB 1", "DB 2", "DB 3"]) {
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
                eligibleGroups: groups[code],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                electiveSeats: { capacity: 10, taken: 0 },
            });
            offering[code] = created._id.toString();
        }
        await ElectivePriority.create({ offering: offering["DB 1"], isPriority: true, targetEnrollment: 5 });

        await User.create({ email: "db.coord@guc.edu.eg", password, fullName: "Dashboard Coordinator", role: "Coordinator" });
        const student = (email: string, id: string, major: "CS" | "DMET") =>
            User.create({
                email,
                password,
                fullName: email.split("@")[0],
                role: "Normal Student",
                student: {
                    studentId: id,
                    studentType: "Normal",
                    major,
                    currentSemester: 9,
                    academicStanding: "Good Academic Standing",
                    gpa: 2.0,
                    workflow: { status: "Not Started" },
                },
            });
        await student("db.cs1@student.guc.edu.eg", "75-00001", "CS");
        await student("db.cs2@student.guc.edu.eg", "75-00002", "CS");
        await student("db.dmet@student.guc.edu.eg", "75-00003", "DMET");

        const cs1 = await login("db.cs1@student.guc.edu.eg");
        expect((await cs1.post("/api/electives/selection").send({ choices: [offering["DB 1"], offering["DB 2"]] })).status).toBe(201);
        const dmet = await login("db.dmet@student.guc.edu.eg");
        expect((await dmet.post("/api/electives/selection").send({ choices: [offering["DB 3"], offering["DB 1"]] })).status).toBe(201);
// Req 139: a Coordinator approves a Normal Student's choices, which takes the seats.
        expect(
            (
                await (await login("db.coord@guc.edu.eg"))
                    .post("/api/electives/selection/students/75-00001/review")
                    .send({ decisions: [{ offeringId: offering["DB 1"], decision: "approve" }, { offeringId: offering["DB 2"], decision: "approve" }] })
            ).status,
        ).toBe(200);
        // Req 139: a Coordinator approves a Normal Student's choices, which takes the seats.
        expect(
            (
                await (await login("db.coord@guc.edu.eg"))
                    .post("/api/electives/selection/students/75-00003/review")
                    .send({ decisions: [{ offeringId: offering["DB 3"], decision: "approve" }, { offeringId: offering["DB 1"], decision: "approve" }] })
            ).status,
        ).toBe(200);
        coordinator = await login("db.coord@guc.edu.eg");
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("shows seats, enrollment, fill rate, target, priority, recommended and chosen per elective", async () => {
        const res = await coordinator.get(dashboard);
        expect(res.status).toBe(200);
        const rows = byCode(res.body);
        expect(rows["DB 1"]).toMatchObject({
            majors: ["CS", "DMET"],
            capacity: 10,
            enrolled: 2,
            fillRate: 0.2,
            targetEnrollment: 5,
            isPriority: true,
            recommended: 3,
            chosen: 2,
        });
        expect(rows["DB 2"]).toMatchObject({ majors: ["CS"], enrolled: 1, targetEnrollment: null, isPriority: false, recommended: 2, chosen: 1 });
        expect(rows["DB 3"]).toMatchObject({ majors: ["DMET"], enrolled: 1, recommended: 1, chosen: 1 });
        expect(res.body.totals).toMatchObject({ electives: 3, capacity: 30, enrolled: 4, priority: 1, belowTarget: 1 });
        expect(res.body.options.majors).toEqual(["CS", "DMET"]);
    });

    it("filters by major, counting only that major's students", async () => {
        const res = await coordinator.get(dashboard).query({ major: "DMET" });
        const rows = byCode(res.body);
        expect(Object.keys(rows)).toEqual(["DB 1", "DB 3"]);
        expect(rows["DB 1"]).toMatchObject({ enrolled: 1, recommended: 1, chosen: 1 });
    });

    it("filters by priority", async () => {
        expect(Object.keys(byCode((await coordinator.get(dashboard).query({ priority: "priority" })).body))).toEqual(["DB 1"]);
        expect(Object.keys(byCode((await coordinator.get(dashboard).query({ priority: "standard" })).body))).toEqual(["DB 2", "DB 3"]);
    });

    it("is for coordinators only", async () => {
        expect((await (await login("db.cs2@student.guc.edu.eg")).get(dashboard)).status).toBe(403);
    });
});
