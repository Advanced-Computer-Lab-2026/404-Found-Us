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
import { ElectiveSurveyResponse } from "./ElectiveSurveyResponse.js";

const PASSWORD = "Password123!";
const DAY = 24 * 60 * 60 * 1000;
const list = "/api/electives/selection/students";

describe("Req 140-141: the Coordinator's elective-selection list", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let coordinator: ReturnType<typeof request.agent>;
    let advisorId = "";
    const offering: Record<string, string> = {};

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }
    const ids = (body: { rows: { studentId: string }[] }) => body.rows.map((row) => row.studentId);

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
        for (const code of ["LS 1", "LS 2", "LS 3"]) {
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
                eligibleGroups: [["MET", 9], ["DMET", 9]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
                electiveSeats: { capacity: 10, taken: 0 },
            });
            offering[code] = created._id.toString();
        }
        await User.create({ email: "ls.coord@guc.edu.eg", password, fullName: "List Coordinator", role: "Coordinator" });
        const advisor = await User.create({ email: "ls.advisor@guc.edu.eg", password, fullName: "Dr. List Advisor", role: "Advisor" });
        advisorId = advisor._id.toString();
        const student = (
            email: string,
            fullName: string,
            id: string,
            role: "Normal Student" | "Advising Student",
            major: "CS" | "DMET",
            semester: number,
        ) =>
            User.create({
                email,
                password,
                fullName,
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
        await student("ls.chose@student.guc.edu.eg", "Nadine Chose", "73-00001", "Normal Student", "CS", 9);
        const surveyed = await student("ls.survey@student.guc.edu.eg", "Omar Surveyed", "73-00002", "Advising Student", "DMET", 9);
        await student("ls.idle@student.guc.edu.eg", "Laila Idle", "73-00003", "Normal Student", "CS", 10);
        await student("ls.young@student.guc.edu.eg", "Too Early", "73-00004", "Normal Student", "CS", 8);
        await ElectiveSurveyResponse.create({ student: surveyed._id, term: winter._id, status: "submitted" });

        const chose = await login("ls.chose@student.guc.edu.eg");
        expect((await chose.post("/api/electives/selection").send({ choices: [offering["LS 1"], offering["LS 2"]] })).status).toBe(201);
        // Req 139: a Coordinator approves a Normal Student's choices, which takes the seats.
        expect(
            (
                await (await login("ls.coord@guc.edu.eg"))
                    .post("/api/electives/selection/students/73-00001/review")
                    .send({ decisions: [{ offeringId: offering["LS 1"], decision: "approve" }, { offeringId: offering["LS 2"], decision: "approve" }] })
            ).status,
        ).toBe(200);
        coordinator = await login("ls.coord@guc.edu.eg");
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("lists every 9th- and 10th-semester student with their elective-selection status", async () => {
        const res = await coordinator.get(list);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ total: 3, window: { state: "open" } });
        expect(ids(res.body)).toEqual(["73-00001", "73-00002", "73-00003"]);
        const [chose, surveyed, idle] = res.body.rows;
        expect(chose).toMatchObject({
            fullName: "Nadine Chose",
            studentType: "Normal",
            major: "CS",
            semester: 9,
            advisor: null,
            surveyStatus: "not_started",
            status: "Approved",
            electives: [
                { courseCode: "LS 1", status: "approved" },
                { courseCode: "LS 2", status: "approved" },
            ],
        });
        expect(surveyed).toMatchObject({
            studentType: "Advising",
            advisor: { fullName: "Dr. List Advisor" },
            surveyStatus: "submitted",
            status: "Survey Completed",
        });
        expect(idle).toMatchObject({ semester: 10, status: "Not Started", electives: [] });
        expect(res.body.options).toMatchObject({
            majors: ["CS", "DMET"],
            advisors: [{ fullName: "Dr. List Advisor" }],
            electives: [{ courseCode: "LS 1" }, { courseCode: "LS 2" }],
        });
    });

    it("searches by student ID, name or GUC email", async () => {
        expect(ids((await coordinator.get(list).query({ search: "73-00002" })).body)).toEqual(["73-00002"]);
        expect(ids((await coordinator.get(list).query({ search: "laila" })).body)).toEqual(["73-00003"]);
        expect(ids((await coordinator.get(list).query({ search: "ls.chose@" })).body)).toEqual(["73-00001"]);
        // Regex characters are taken literally.
        expect(ids((await coordinator.get(list).query({ search: "(.*" })).body)).toEqual([]);
    });

    it("filters by each field, combined, and returns everyone when cleared", async () => {
        const by = async (query: Record<string, string>) => ids((await coordinator.get(list).query(query)).body);
        expect(await by({ studentType: "Advising" })).toEqual(["73-00002"]);
        expect(await by({ major: "CS" })).toEqual(["73-00001", "73-00003"]);
        expect(await by({ semester: "10" })).toEqual(["73-00003"]);
        expect(await by({ advisor: advisorId })).toEqual(["73-00002"]);
        expect(await by({ advisor: "none" })).toEqual(["73-00001", "73-00003"]);
        expect(await by({ survey: "submitted" })).toEqual(["73-00002"]);
        expect(await by({ status: "Not Started" })).toEqual(["73-00003"]);
        expect(await by({ elective: "LS 2" })).toEqual(["73-00001"]);
        expect(await by({ major: "CS", semester: "9", status: "Approved" })).toEqual(["73-00001"]);
        expect(await by({ major: "DMET", semester: "10" })).toEqual([]);
        expect(await by({})).toEqual(["73-00001", "73-00002", "73-00003"]);
    });

    it("is for coordinators only", async () => {
        expect((await (await login("ls.advisor@guc.edu.eg")).get(list)).status).toBe(403);
        expect((await (await login("ls.chose@student.guc.edu.eg")).get(list)).status).toBe(403);
    });
});
