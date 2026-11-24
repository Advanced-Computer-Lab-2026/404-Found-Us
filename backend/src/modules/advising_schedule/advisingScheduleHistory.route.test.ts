import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { User } from "../users/User.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AdvisingSchedule } from "./AdvisingSchedule.js";
import { Notification } from "../notifications/Notification.js";
import { AdvisingScheduleHistory } from "./AdvisingScheduleHistory.js";
import { loadHistoryExport } from "./advisingScheduleHistory.route.js";

const PASSWORD = "Password123!";
const BASE = "/api/advising-schedules/schedule-history";

const COORDINATOR = "history.coordinator@guc.edu.eg";
const ADMIN = "history.admin@guc.edu.eg";
const ADVISOR = "history.advisor@guc.edu.eg";
const STUDENT = "youssef.history@student.guc.edu.eg";

const snapshot = {
    registeredCourses: [{ courseCode: "CSEN 701", courseName: "Embedded Systems", creditHours: 4 }],
    meetings: [
        {
            courseCode: "CSEN 701",
            courseName: "Embedded Systems",
            sessionType: "lecture" as const,
            groupNumber: 1,
            day: "Sunday" as const,
            startTime: "08:15",
            endTime: "09:45",
            location: "H14",
        },
    ],
};

describe("Schedule processing and reopening history (Req 123)", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const staff = { password };
        await User.create([
            { ...staff, email: COORDINATOR, fullName: "Mona Coordinator", role: "Coordinator" },
            { ...staff, email: ADMIN, fullName: "Adam Administrator", role: "Administrator" },
            { ...staff, email: ADVISOR, fullName: "Dr. Ahmed Hassan", role: "Advisor" },
        ]);

        const student = (email: string, fullName: string, studentId: string) =>
            User.create({
                email,
                password,
                fullName,
                role: "Advising Student",
                student: {
                    studentId,
                    studentType: "Advising",
                    major: "CS",
                    currentSemester: 5,
                    academicStanding: "Good Academic Standing",
                    workflow: { status: "Processed" },
                },
            });
        const youssef = await student(STUDENT, "Youssef Ali", "64-00001");
        const hana = await student("hana.history@student.guc.edu.eg", "Hana Samir", "61-09310");
        await student("shady.history@student.guc.edu.eg", "Shady Nabil", "61-09312");

        const advisorStaff = {
            staffFullName: "Dr. Ahmed Hassan",
            staffEmail: ADVISOR,
            staffRole: "Advisor" as const,
        };
        const coordinatorStaff = {
            staffFullName: "Mona Coordinator",
            staffEmail: COORDINATOR,
            staffRole: "Coordinator" as const,
        };
        const youssefEntry = {
            scheduleId: new mongoose.Types.ObjectId(),
            studentRef: youssef._id,
            studentId: "64-00001",
        };

        await AdvisingScheduleHistory.create([
            // Recorded before the schedule copy was kept.
            {
                ...youssefEntry,
                ...advisorStaff,
                action: "Processed",
                scheduleVersion: 1,
                dateTime: new Date("2026-11-01T09:00:00.000Z"),
            },
            {
                ...youssefEntry,
                ...coordinatorStaff,
                action: "Reopened",
                scheduleVersion: 2,
                reason: "Wrong lab (group 2).",
                scheduleSnapshot: snapshot,
                dateTime: new Date("2026-11-05T09:00:00.000Z"),
            },
            {
                ...youssefEntry,
                ...advisorStaff,
                action: "Processed",
                scheduleVersion: 2,
                scheduleSnapshot: snapshot,
                dateTime: new Date("2026-11-10T09:00:00.000Z"),
            },
            {
                scheduleId: new mongoose.Types.ObjectId(),
                studentRef: hana._id,
                studentId: "61-09310",
                ...coordinatorStaff,
                action: "Processed",
                scheduleVersion: 1,
                scheduleSnapshot: snapshot,
                dateTime: new Date("2026-11-03T09:00:00.000Z"),
            },
        ]);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    it("is limited to Coordinators and Administrators", async () => {
        for (const path of [BASE, `${BASE}/students/64-00001`]) {
            expect((await request(app).get(path)).status).toBe(401);
            expect((await (await login(ADVISOR)).get(path)).status).toBe(403);
            expect((await (await login(STUDENT)).get(path)).status).toBe(403);
            expect((await (await login(COORDINATOR)).get(path)).status).toBe(200);
            expect((await (await login(ADMIN)).get(path)).status).toBe(200);
        }
    });

    it("lists each student once with their most recent entry, newest first", async () => {
        const res = await (await login(ADMIN)).get(BASE);

        expect(res.status).toBe(200);
        expect(res.body.pagination).toEqual({ page: 1, pageSize: 10, total: 2, totalPages: 1 });
        expect(res.body.students).toHaveLength(2);

        const [first, second] = res.body.students;
        expect(first).toMatchObject({
            studentId: "64-00001",
            fullName: "Youssef Ali",
            email: STUDENT,
            entryCount: 3,
            latest: {
                studentId: "64-00001",
                action: "Processed",
                scheduleVersion: 2,
                reason: null,
                staffFullName: "Dr. Ahmed Hassan",
                staffEmail: ADVISOR,
                staffRole: "Advisor",
                dateTime: "2026-11-10T09:00:00.000Z",
            },
        });
        expect(first.latest.schedule).toBeUndefined();
        expect(first.latest.scheduleSnapshot).toBeUndefined();
        expect(second).toMatchObject({ studentId: "61-09310", entryCount: 1 });
    });

    it.each([
        ["student name", "youssef", ["64-00001"]],
        ["student ID", "61-093", ["61-09310"]],
        ["student email", "hana.history@", ["61-09310"]],
        ["staff name", "ahmed hassan", ["64-00001"]],
        // Req 125: the coordinator's reopening of 64-00001 is an older entry,
        // not that student's latest one, and is still found.
        ["staff name on an older entry", "mona", ["64-00001", "61-09310"]],
        ["staff email on an older entry", "history.coordinator", ["64-00001", "61-09310"]],
        ["no match", "nobody", []],
    ])("searches the list by %s", async (_label, search, expected) => {
        const res = await (await login(COORDINATOR)).get(BASE).query({ search });

        expect(res.status).toBe(200);
        expect(res.body.students.map((row: { studentId: string }) => row.studentId)).toEqual(
            expected,
        );
        expect(res.body.pagination.total).toBe(expected.length);
    });

    it("says whether a row matched because of a staff member", async () => {
        const agent = await login(COORDINATOR);
        const flags = async (search?: string) => {
            const res = await agent.get(BASE).query(search ? { search } : {});
            return Object.fromEntries(
                res.body.students.map((row: { studentId: string; matchedStaff: boolean }) => [
                    row.studentId,
                    row.matchedStaff,
                ]),
            );
        };

        // Matched through staff in the history, including an older entry.
        expect(await flags("mona")).toEqual({ "64-00001": true, "61-09310": true });
        // Matched through the student's own name or ID.
        expect(await flags("youssef")).toEqual({ "64-00001": false });
        expect(await flags("61-093")).toEqual({ "61-09310": false });
        // No search at all.
        expect(await flags()).toEqual({ "64-00001": false, "61-09310": false });
    });

    it("keeps pointing at the student's newest entry while searching", async () => {
        const agent = await login(COORDINATOR);

        const all = await agent.get(`${BASE}/students/64-00001`);
        expect(all.body.latestEntryId).toBe(all.body.entries[0].id);

        // The search leaves only the older reopen entry, which is not the newest.
        const filtered = await agent.get(`${BASE}/students/64-00001`).query({ search: "mona" });
        expect(filtered.body.entries).toHaveLength(1);
        expect(filtered.body.latestEntryId).toBe(all.body.latestEntryId);
        expect(filtered.body.entries[0].id).not.toBe(filtered.body.latestEntryId);

        const none = await agent.get(`${BASE}/students/61-09312`);
        expect(none.body.latestEntryId).toBeNull();
    });

    it("treats special characters in the search as plain text", async () => {
        const agent = await login(COORDINATOR);

        const wildcard = await agent.get(BASE).query({ search: ".*" });
        expect(wildcard.status).toBe(200);
        expect(wildcard.body.students).toEqual([]);

        const bracket = await agent.get(`${BASE}/students/64-00001`).query({ search: "(group 2)." });
        expect(bracket.status).toBe(200);
        expect(bracket.body.entries).toHaveLength(1);
        expect(bracket.body.entries[0].action).toBe("Reopened");
    });

    it("paginates the list and clamps a page past the end", async () => {
        const agent = await login(COORDINATOR);

        const page1 = await agent.get(BASE).query({ page: 1, pageSize: 1 });
        expect(page1.body.students.map((row: { studentId: string }) => row.studentId)).toEqual([
            "64-00001",
        ]);
        expect(page1.body.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });

        const page2 = await agent.get(BASE).query({ page: 2, pageSize: 1 });
        expect(page2.body.students.map((row: { studentId: string }) => row.studentId)).toEqual([
            "61-09310",
        ]);

        const beyond = await agent.get(BASE).query({ page: 99, pageSize: 1 });
        expect(beyond.body.pagination.page).toBe(2);
        expect(beyond.body.students).toHaveLength(1);
    });

    it("rejects invalid paging and overlong search text", async () => {
        const agent = await login(COORDINATOR);

        for (const query of [{ page: 0 }, { pageSize: 51 }, { page: "x" }, { search: "a".repeat(101) }]) {
            expect((await agent.get(BASE).query(query)).status).toBe(400);
            expect((await agent.get(`${BASE}/students/64-00001`).query(query)).status).toBe(400);
        }
    });

    it("returns one student's entries newest first with every required detail", async () => {
        const res = await (await login(COORDINATOR)).get(`${BASE}/students/64-00001`);

        expect(res.status).toBe(200);
        expect(res.body.student).toEqual({
            studentId: "64-00001",
            fullName: "Youssef Ali",
            email: STUDENT,
        });
        expect(res.body.pagination).toEqual({ page: 1, pageSize: 10, total: 3, totalPages: 1 });

        const [latest, reopened, first] = res.body.entries;
        expect(latest).toMatchObject({
            studentId: "64-00001",
            action: "Processed",
            scheduleVersion: 2,
            reason: null,
            staffFullName: "Dr. Ahmed Hassan",
            staffEmail: ADVISOR,
            staffRole: "Advisor",
            dateTime: "2026-11-10T09:00:00.000Z",
            schedule: snapshot,
        });
        expect(reopened).toMatchObject({
            action: "Reopened",
            scheduleVersion: 2,
            reason: "Wrong lab (group 2).",
            staffFullName: "Mona Coordinator",
            staffEmail: COORDINATOR,
            staffRole: "Coordinator",
            schedule: snapshot,
        });
        // An entry recorded before the schedule copy was kept.
        expect(first).toMatchObject({ action: "Processed", scheduleVersion: 1, schedule: null });
    });

    it.each([
        ["staff name", "mona", [["Reopened", 2]]],
        ["staff email", "history.advisor", [["Processed", 2], ["Processed", 1]]],
        ["action", "reopened", [["Reopened", 2]]],
        ["reason", "wrong lab", [["Reopened", 2]]],
        ["version number", "v1", [["Processed", 1]]],
        ["no match", "nobody", []],
    ])("searches a student's versions by %s", async (_label, search, expected) => {
        const res = await (await login(ADMIN)).get(`${BASE}/students/64-00001`).query({ search });

        expect(res.status).toBe(200);
        expect(
            res.body.entries.map((entry: { action: string; scheduleVersion: number }) => [
                entry.action,
                entry.scheduleVersion,
            ]),
        ).toEqual(expected);
    });

    it("pages a student's versions together with a search", async () => {
        const agent = await login(ADMIN);
        const query = { search: "processed", pageSize: 1 };

        const page1 = await agent.get(`${BASE}/students/64-00001`).query({ ...query, page: 1 });
        expect(page1.body.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
        expect(page1.body.entries[0].scheduleVersion).toBe(2);

        const page2 = await agent.get(`${BASE}/students/64-00001`).query({ ...query, page: 2 });
        expect(page2.body.entries[0].scheduleVersion).toBe(1);
    });

    it("returns an empty history for a student without entries and 404 for an unknown student", async () => {
        const agent = await login(COORDINATOR);

        const empty = await agent.get(`${BASE}/students/61-09312`);
        expect(empty.status).toBe(200);
        expect(empty.body.entries).toEqual([]);
        expect(empty.body.pagination).toEqual({ page: 1, pageSize: 10, total: 0, totalPages: 1 });

        const unknown = await agent.get(`${BASE}/students/00-00000`);
        expect(unknown.status).toBe(404);
        expect(unknown.body.error).toBe("Student not found");
    });

    const studentIds = (res: { body: { students: { studentId: string }[] } }) =>
        res.body.students.map((row) => row.studentId);
    const versions = (res: { body: { entries: { action: string; scheduleVersion: number }[] } }) =>
        res.body.entries.map((entry) => [entry.action, entry.scheduleVersion]);

    it("shows each student's most recent matching entry (Req 124)", async () => {
        const agent = await login(COORDINATOR);

        // The coordinator's reopening is older than the student's latest entry.
        const byStaff = await agent.get(BASE).query({ search: "mona" });
        expect(byStaff.body.students[0]).toMatchObject({
            studentId: "64-00001",
            entryCount: 1,
            latest: { action: "Reopened", scheduleVersion: 2, staffFullName: "Mona Coordinator" },
        });

        const reopened = await agent.get(BASE).query({ action: "Reopened" });
        expect(studentIds(reopened)).toEqual(["64-00001"]);
        expect(reopened.body.students[0].latest.action).toBe("Reopened");
        expect(reopened.body.pagination.total).toBe(1);

        const processed = await agent.get(BASE).query({ action: "Processed" });
        expect(studentIds(processed)).toEqual(["64-00001", "61-09310"]);
        expect(processed.body.students[0]).toMatchObject({
            entryCount: 2,
            latest: { action: "Processed", scheduleVersion: 2 },
        });
    });

    it("filters the list by a date range that includes both days (Req 124)", async () => {
        const agent = await login(COORDINATOR);
        // 64-00001 has entries on 1, 5 and 10 Nov; 61-09310 on 3 Nov.

        const oneDay = await agent.get(BASE).query({ from: "2026-11-03", to: "2026-11-03" });
        expect(studentIds(oneDay)).toEqual(["61-09310"]);

        const fromOnly = await agent.get(BASE).query({ from: "2026-11-04" });
        expect(studentIds(fromOnly)).toEqual(["64-00001"]);
        expect(fromOnly.body.students[0].entryCount).toBe(2);

        const toOnly = await agent.get(BASE).query({ to: "2026-11-04" });
        expect(studentIds(toOnly)).toEqual(["61-09310", "64-00001"]);
        expect(toOnly.body.students[1].latest.scheduleVersion).toBe(1);

        const combined = await agent
            .get(BASE)
            .query({ from: "2026-11-05", to: "2026-11-05", action: "Reopened", search: "youssef" });
        expect(studentIds(combined)).toEqual(["64-00001"]);

        const none = await agent.get(BASE).query({ from: "2026-12-01" });
        expect(none.body.students).toEqual([]);
        expect(none.body.pagination.total).toBe(0);
    });

    it("filters a student's versions by action and date range (Req 124)", async () => {
        const agent = await login(ADMIN);
        const path = `${BASE}/students/64-00001`;

        expect(versions(await agent.get(path).query({ action: "Processed" }))).toEqual([
            ["Processed", 2],
            ["Processed", 1],
        ]);
        expect(versions(await agent.get(path).query({ action: "Reopened" }))).toEqual([
            ["Reopened", 2],
        ]);
        expect(
            versions(await agent.get(path).query({ from: "2026-11-05", to: "2026-11-10" })),
        ).toEqual([
            ["Processed", 2],
            ["Reopened", 2],
        ]);

        const narrowed = await agent.get(path).query({ action: "Processed", search: "v1" });
        expect(versions(narrowed)).toEqual([["Processed", 1]]);
        // Still the student's newest entry, although the filter hides it.
        expect(narrowed.body.latestEntryId).not.toBe(narrowed.body.entries[0].id);
    });

    it("rejects an unknown action, a malformed date and a reversed range", async () => {
        const agent = await login(COORDINATOR);
        const invalid = [
            { action: "Deleted" },
            { from: "16-11-2026" },
            { to: "yesterday" },
            { from: "2026-11-10", to: "2026-11-01" },
        ];

        for (const path of [BASE, `${BASE}/students/64-00001`, `${BASE}/export`]) {
            for (const query of invalid) {
                expect((await agent.get(path).query(query)).status).toBe(400);
            }
        }
        expect((await agent.get(`${BASE}/export`).query({ timeZone: "Mars/Olympus" })).status).toBe(
            400,
        );
    });

    it("exports every matching entry, one line per action (Req 126)", async () => {
        const all = await loadHistoryExport({ search: "" });
        expect(all?.total).toBe(4);
        expect(all?.rows.map((row) => [row.studentId, row.action, row.scheduleVersion])).toEqual([
            ["64-00001", "Processed", 2],
            ["64-00001", "Reopened", 2],
            ["61-09310", "Processed", 1],
            ["64-00001", "Processed", 1],
        ]);
        expect(all?.rows[1]).toMatchObject({
            studentName: "Youssef Ali",
            staffFullName: "Mona Coordinator",
            staffEmail: COORDINATOR,
            staffRole: "Coordinator",
            reason: "Wrong lab (group 2).",
        });
        expect(all?.rows[0]?.reason).toBeNull();

        // The same search and filters as the list.
        const filtered = await loadHistoryExport({
            search: "ahmed",
            action: "Processed",
            from: "2026-11-02",
        });
        expect(filtered?.total).toBe(1);
        expect(filtered?.rows.map((row) => [row.studentId, row.scheduleVersion])).toEqual([
            ["64-00001", 2],
        ]);

        // One student's versions, with the version search.
        const oneStudent = await loadHistoryExport({ search: "mona", studentId: "64-00001" });
        expect(oneStudent?.rows.map((row) => row.action)).toEqual(["Reopened"]);
        expect(oneStudent?.rows[0]?.studentName).toBe("Youssef Ali");

        expect(await loadHistoryExport({ search: "", studentId: "00-00000" })).toBeNull();
    });

    it("downloads the export as a PDF for Coordinators and Administrators only", async () => {
        const path = `${BASE}/export`;
        expect((await request(app).get(path)).status).toBe(401);
        expect((await (await login(ADVISOR)).get(path)).status).toBe(403);
        expect((await (await login(STUDENT)).get(path)).status).toBe(403);

        for (const email of [COORDINATOR, ADMIN]) {
            const res = await (await login(email))
                .get(path)
                .query({ action: "Reopened", timeZone: "Africa/Cairo" })
                .responseType("blob");
            expect(res.status).toBe(200);
            expect(res.headers["content-type"]).toBe("application/pdf");
            expect(res.headers["content-disposition"]).toMatch(
                /^attachment; filename="schedule-history-\d{4}-\d{2}-\d{2}\.pdf"$/,
            );
            expect((res.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
        }

        const agent = await login(COORDINATOR);
        const oneStudent = await agent.get(path).query({ studentId: "64-00001" }).responseType("blob");
        expect(oneStudent.status).toBe(200);
        expect(oneStudent.headers["content-disposition"]).toContain("schedule-history-64-00001-");

        // Nothing matches: still a valid, empty report.
        const empty = await agent.get(path).query({ from: "2026-12-01" }).responseType("blob");
        expect(empty.status).toBe(200);
        expect((empty.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");

        expect((await agent.get(path).query({ studentId: "00-00000" })).status).toBe(404);
    });

    it("records a copy of the schedule when a processed schedule is reopened", async () => {
        const coordinator = await User.findOne({ email: COORDINATOR });
        const shady = await User.findOne({ "student.studentId": "61-09312" });
        const term = await AcademicTerm.create({
            name: "Winter 2026/2027",
            academicYear: "2026/2027",
            season: "Winter",
            isActive: true,
            advisingDeadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
        await AdvisingSchedule.create({
            studentId: shady!._id,
            termId: term._id,
            status: "processed",
            createdBy: coordinator!._id,
        });
        await StudentSchedule.create({
            studentId: shady!._id,
            termId: term._id,
            kind: "advising",
            status: "processed",
            registeredCourses: snapshot.registeredCourses,
            meetings: snapshot.meetings,
        });

        const agent = await login(COORDINATOR);
        const reopen = await agent
            .patch("/api/advising-schedules/61-09312/reopen")
            .send({ termId: String(term._id), reason: "Student changed major" });
        expect(reopen.status).toBe(200);

        // Req 117: the student hears that the schedule was reopened.
        const notified = await Notification.find({ userId: shady!._id, title: "Schedule reopened" });
        expect(notified).toHaveLength(1);
        expect(notified[0]!.type).toBe("SCHEDULE");

        const res = await agent.get(`${BASE}/students/61-09312`);
        expect(res.body.entries).toHaveLength(1);
        expect(res.body.entries[0]).toMatchObject({
            action: "Reopened",
            scheduleVersion: 2,
            reason: "Student changed major",
            staffFullName: "Mona Coordinator",
            staffRole: "Coordinator",
            schedule: snapshot,
        });
    });
});
