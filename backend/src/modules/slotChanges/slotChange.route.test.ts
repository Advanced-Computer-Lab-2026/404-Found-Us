import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { Types } from "mongoose";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { Notification } from "../notifications/Notification.js";
import { StudentSchedule, type IScheduleMeeting } from "../schedules/StudentSchedule.js";
import { User } from "../users/User.js";
import { SlotChangeRequest } from "./SlotChangeRequest.js";

const PASSWORD = "Password123!";

const MEETINGS: IScheduleMeeting[] = [
    {
        courseCode: "CSEN 301",
        courseName: "Data Structures and Algorithms",
        sessionType: "lecture",
        groupNumber: 1,
        day: "Sunday",
        startTime: "08:15",
        endTime: "09:45",
        location: "H1",
    },
    {
        courseCode: "CSEN 301",
        courseName: "Data Structures and Algorithms",
        sessionType: "tutorial",
        groupNumber: 2,
        day: "Monday",
        startTime: "10:00",
        endTime: "11:30",
        location: "C3.201",
    },
    {
        courseCode: "MATH 301",
        courseName: "Mathematics III",
        sessionType: "lecture",
        groupNumber: 1,
        day: "Tuesday",
        startTime: "08:15",
        endTime: "09:45",
        location: "H2",
    },
];

const REQUIRED_SESSIONS = MEETINGS.map((meeting) => ({
    courseCode: meeting.courseCode,
    courseName: meeting.courseName,
    sessionType: meeting.sessionType,
    slotCount: 1,
}));

const SUNDAY_LECTURE = { courseCode: "CSEN 301", sessionType: "lecture", day: "Sunday", startTime: "08:15" };

describe("Advising-student slot-change requests", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;
    let advisorId: Types.ObjectId;
    let otherAdvisorId: Types.ObjectId;

    async function createAdvisingStudent(input: {
        email: string;
        fullName: string;
        studentId: string;
        advisor: Types.ObjectId;
        status: "draft" | "ready_for_review" | "processed";
    }) {
        const password = await hashSecret(PASSWORD);
        const student = await User.create({
            email: input.email,
            password,
            fullName: input.fullName,
            role: "Advising Student",
            student: {
                studentId: input.studentId,
                studentType: "Advising",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: input.advisor,
                workflow: { status: "Ready for Student Review" },
            },
        });

        await StudentSchedule.create({
            studentId: student._id,
            termId,
            kind: "advising",
            status: input.status,
            meetingsSourcedFromOfferings: true,
            requiredSessions: REQUIRED_SESSIONS,
            meetings: MEETINGS,
        });

        return student;
    }

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());
        const password = await hashSecret(PASSWORD);

        const term = await AcademicTerm.create({
            name: "Winter 2025/2026",
            academicYear: "2025/2026",
            season: "Winter",
            isActive: true,
            advisingDeadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
        termId = term._id;

        const advisor = await User.create({
            email: "slot.advisor@guc.edu.eg",
            password,
            fullName: "Slot Advisor",
            role: "Advisor",
        });
        advisorId = advisor._id;

        const otherAdvisor = await User.create({
            email: "slot.other.advisor@guc.edu.eg",
            password,
            fullName: "Other Advisor",
            role: "Advisor",
        });
        otherAdvisorId = otherAdvisor._id;

        await User.create({
            email: "slot.coordinator@guc.edu.eg",
            password,
            fullName: "Slot Coordinator",
            role: "Coordinator",
        });

        await createAdvisingStudent({
            email: "slot.student@student.guc.edu.eg",
            fullName: "Sara Slot",
            studentId: "64-40001",
            advisor: advisorId,
            status: "ready_for_review",
        });
        await createAdvisingStudent({
            email: "slot.other@student.guc.edu.eg",
            fullName: "Omar Other",
            studentId: "64-40002",
            advisor: otherAdvisorId,
            status: "ready_for_review",
        });
        await createAdvisingStudent({
            email: "slot.draft@student.guc.edu.eg",
            fullName: "Dina Draft",
            studentId: "64-40003",
            advisor: advisorId,
            status: "draft",
        });

        await User.create({
            email: "slot.normal@student.guc.edu.eg",
            password,
            fullName: "Normal Student",
            role: "Normal Student",
            student: {
                studentId: "64-40004",
                studentType: "Normal",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Schedule Assigned" },
            },
        });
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

    describe("Req 40: submitting a request", () => {
        it("records the current slot and note without changing the schedule", async () => {
            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student
                .post("/api/slot-changes")
                .send({ ...SUNDAY_LECTURE, note: "Group 3 on Monday if possible" });

            expect(res.status).toBe(201);
            expect(res.body.request).toMatchObject({
                status: "pending",
                courseCode: "CSEN 301",
                sessionType: "lecture",
                note: "Group 3 on Monday if possible",
                currentSlot: {
                    groupNumber: 1,
                    day: "Sunday",
                    startTime: "08:15",
                    endTime: "09:45",
                    location: "H1",
                },
                response: null,
            });

            const owner = await User.findOne({ email: "slot.student@student.guc.edu.eg" });
            const schedule = await StudentSchedule.findOne({ studentId: owner!._id });
            expect(schedule!.meetings[0]!.day).toBe("Sunday");
            expect(owner!.student!.workflow.pendingRequestTypes).toContain("Slot Change");

            const notes = await Notification.find({ title: "Slot-change request" });
            const recipients = notes.map((note) => note.userId.toString());
            expect(recipients).toContain(advisorId.toString());
            expect(recipients).not.toContain(otherAdvisorId.toString());

            // The student hears that the request is waiting.
            const own = await Notification.find({ userId: owner!._id });
            expect(own.map((note) => note.body)).toContain(
                "Your CSEN 301 lecture request is waiting for your advisor. Your schedule stays in review until they are answered.",
            );
        });

        it("refuses a second pending request for the same slot", async () => {
            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student.post("/api/slot-changes").send(SUNDAY_LECTURE);
            expect(res.status).toBe(409);
        });

        it("refuses a slot that is not on the schedule", async () => {
            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student
                .post("/api/slot-changes")
                .send({ ...SUNDAY_LECTURE, day: "Thursday" });
            expect(res.status).toBe(400);
        });

        it("only works while the schedule is Ready for Student Review", async () => {
            const student = await login("slot.draft@student.guc.edu.eg");
            const res = await student.post("/api/slot-changes").send(SUNDAY_LECTURE);
            expect(res.status).toBe(409);
        });

        it("does not create a request if the schedule changes status during submission", async () => {
            const studentRecord = await createAdvisingStudent({
                email: "slot.concurrent@student.guc.edu.eg",
                fullName: "Concurrent Status Student",
                studentId: "64-40005",
                advisor: advisorId,
                status: "ready_for_review",
            });
            const schedule = await StudentSchedule.findOne({ studentId: studentRecord._id });
            expect(schedule).not.toBeNull();

            const originalUpdate = StudentSchedule.findOneAndUpdate.bind(StudentSchedule);
            const guardSpy = vi.spyOn(StudentSchedule, "findOneAndUpdate");
            guardSpy.mockImplementationOnce((...args) => {
                const query = originalUpdate(...args);
                const execute = query.exec.bind(query);
                vi.spyOn(query, "exec").mockImplementation(async (...execArgs) => {
                    await StudentSchedule.collection.updateOne(
                        { _id: schedule!._id },
                        { $set: { status: "processed" } },
                    );
                    return execute(...execArgs);
                });
                return query;
            });

            try {
                const student = await login("slot.concurrent@student.guc.edu.eg");
                const res = await student.post("/api/slot-changes").send(SUNDAY_LECTURE);
                expect(res.status).toBe(409);
                expect(
                    await SlotChangeRequest.countDocuments({ studentId: studentRecord._id }),
                ).toBe(0);
            } finally {
                guardSpy.mockRestore();
            }
        });

        it("is closed after the advising deadline", async () => {
            await AcademicTerm.updateOne(
                { _id: termId },
                { advisingDeadline: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
            );
            try {
                const student = await login("slot.student@student.guc.edu.eg");
                const before = await student.get("/api/schedules/me");
                expect(before.status).toBe(200);
                // The schedule no longer offers the request button once the deadline passes.
                expect(before.body.canRespond).toBe(false);

                const res = await student
                    .post("/api/slot-changes")
                    .send({ ...SUNDAY_LECTURE, courseCode: "MATH 301", day: "Tuesday" });
                expect(res.status).toBe(403);
            } finally {
                await AcademicTerm.updateOne(
                    { _id: termId },
                    { advisingDeadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
                );
            }
        });

        it("refuses normal students", async () => {
            const student = await login("slot.normal@student.guc.edu.eg");
            const res = await student.post("/api/slot-changes").send(SUNDAY_LECTURE);
            expect(res.status).toBe(403);
        });
    });

    describe("Req 41 and 42: the student's own requests", () => {
        it("lists only the student's own requests", async () => {
            const other = await login("slot.other@student.guc.edu.eg");
            await other
                .post("/api/slot-changes")
                .send({ courseCode: "MATH 301", sessionType: "lecture", day: "Tuesday", startTime: "08:15" });

            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student.get("/api/slot-changes/me");

            expect(res.status).toBe(200);
            expect(res.body.requests).toHaveLength(1);
            expect(res.body.requests[0].courseCode).toBe("CSEN 301");
        });

        it("withdraws a pending request once, and not again", async () => {
            const student = await login("slot.student@student.guc.edu.eg");
            const created = await student.post("/api/slot-changes").send({
                courseCode: "CSEN 301",
                sessionType: "tutorial",
                day: "Monday",
                startTime: "10:00",
            });
            expect(created.status).toBe(201);
            const id = created.body.request.id as string;

            const withdrawn = await student.patch(`/api/slot-changes/${id}/withdraw`);
            expect(withdrawn.status).toBe(200);
            expect(withdrawn.body.request.status).toBe("withdrawn");

            const again = await student.patch(`/api/slot-changes/${id}/withdraw`);
            expect(again.status).toBe(409);

            // Req 119: only the assigned Advisor is told, and only once.
            const notes = await Notification.find({ title: "Slot-change request withdrawn" });
            expect(notes).toHaveLength(1);
            expect(notes[0]!.userId.toString()).toBe(advisorId.toString());
            expect(notes[0]!.link).toMatchObject({ kind: "slot-change-request", id });
        });

        it("refuses to withdraw approved, rejected or someone else's requests", async () => {
            const owner = await User.findOne({ email: "slot.student@student.guc.edu.eg" });
            const approved = await SlotChangeRequest.findOne({
                studentId: owner!._id,
                sessionType: "lecture",
            });
            approved!.status = "approved";
            await approved!.save();

            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student.patch(`/api/slot-changes/${approved!._id.toString()}/withdraw`);
            expect(res.status).toBe(409);

            const other = await login("slot.other@student.guc.edu.eg");
            const foreign = await other.patch(`/api/slot-changes/${approved!._id.toString()}/withdraw`);
            expect(foreign.status).toBe(404);

            approved!.status = "pending";
            await approved!.save();
        });
    });

    describe("Req 43-46: staff list, search, filter and details", () => {
        it("shows an Advisor only their assigned students' requests", async () => {
            const advisor = await login("slot.advisor@guc.edu.eg");
            const res = await advisor.get("/api/slot-changes");

            expect(res.status).toBe(200);
            const ids = res.body.requests.map((r: { student: { studentId: string } }) => r.student.studentId);
            expect(new Set(ids)).toEqual(new Set(["64-40001"]));
            expect(res.body.requests[0].advisor.fullName).toBe("Slot Advisor");
        });

        it("shows a Coordinator every request", async () => {
            const coordinator = await login("slot.coordinator@guc.edu.eg");
            const res = await coordinator.get("/api/slot-changes");

            const ids = res.body.requests.map((r: { student: { studentId: string } }) => r.student.studentId);
            expect(new Set(ids)).toEqual(new Set(["64-40001", "64-40002"]));
        });

        it("searches by student ID, student name or course code", async () => {
            const coordinator = await login("slot.coordinator@guc.edu.eg");

            const byId = await coordinator.get("/api/slot-changes").query({ search: "64-40002" });
            expect(byId.body.requests).toHaveLength(1);

            const byName = await coordinator.get("/api/slot-changes").query({ search: "sara" });
            expect(byName.body.requests.every((r: { student: { fullName: string } }) => r.student.fullName === "Sara Slot")).toBe(true);
            expect(byName.body.requests.length).toBeGreaterThan(0);

            const byCourse = await coordinator.get("/api/slot-changes").query({ search: "math" });
            expect(byCourse.body.requests).toHaveLength(1);
            expect(byCourse.body.requests[0].courseCode).toBe("MATH 301");
        });

        it("filters by status, Advisor, course and submission date", async () => {
            const coordinator = await login("slot.coordinator@guc.edu.eg");

            const withdrawn = await coordinator.get("/api/slot-changes").query({ status: "withdrawn" });
            expect(withdrawn.body.requests).toHaveLength(1);
            expect(withdrawn.body.requests[0].sessionType).toBe("tutorial");

            const byAdvisor = await coordinator
                .get("/api/slot-changes")
                .query({ advisorId: otherAdvisorId.toString() });
            expect(byAdvisor.body.requests).toHaveLength(1);
            expect(byAdvisor.body.requests[0].student.studentId).toBe("64-40002");

            const byCourse = await coordinator.get("/api/slot-changes").query({ courseCode: "csen 301" });
            expect(byCourse.body.requests).toHaveLength(2);

            const today = new Date().toISOString().slice(0, 10);
            const sinceToday = await coordinator.get("/api/slot-changes").query({ from: "2000-01-01", to: today });
            expect(sinceToday.body.requests).toHaveLength(3);

            const beforeAny = await coordinator.get("/api/slot-changes").query({ to: "2000-01-01" });
            expect(beforeAny.body.requests).toHaveLength(0);

            const badStatus = await coordinator.get("/api/slot-changes").query({ status: "open" });
            expect(badStatus.status).toBe(400);
        });

        it("never lets an Advisor filter into another advisor's students", async () => {
            const advisor = await login("slot.advisor@guc.edu.eg");
            const res = await advisor
                .get("/api/slot-changes")
                .query({ advisorId: otherAdvisorId.toString() });
            expect(res.body.requests).toHaveLength(0);
        });

        it("opens one request's details, within the Advisor's scope", async () => {
            const coordinator = await login("slot.coordinator@guc.edu.eg");
            const list = await coordinator.get("/api/slot-changes").query({ search: "64-40002" });
            const otherId = list.body.requests[0].id as string;

            const details = await coordinator.get(`/api/slot-changes/${otherId}`);
            expect(details.status).toBe(200);
            expect(details.body.request).toMatchObject({
                courseCode: "MATH 301",
                student: { studentId: "64-40002" },
                advisor: { fullName: "Other Advisor" },
            });

            const advisor = await login("slot.advisor@guc.edu.eg");
            const hidden = await advisor.get(`/api/slot-changes/${otherId}`);
            expect(hidden.status).toBe(404);
        });

        it("refuses students on the staff endpoints", async () => {
            const student = await login("slot.student@student.guc.edu.eg");
            const res = await student.get("/api/slot-changes");
            expect(res.status).toBe(403);
        });
    });
});
