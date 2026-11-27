import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import mongoose, { type Types } from "mongoose";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { Course } from "../courses/Course.js";
import { CourseOffering, type Day } from "../offerings/CourseOffering.js";
import { Notification } from "../notifications/Notification.js";
import { StudentSchedule, type IScheduleMeeting } from "../schedules/StudentSchedule.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { User } from "../users/User.js";
import { SlotChangeRequest } from "./SlotChangeRequest.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";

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

const MONDAY_TUTORIAL = {
    courseCode: "CSEN 301",
    sessionType: "tutorial",
    day: "Monday",
    startTime: "10:00",
};

// The tutorial slots of the CSEN 301 offering.
const CURRENT = new mongoose.Types.ObjectId(); // T2, the slot on the schedule
const LAST_SEAT = new mongoose.Types.ObjectId(); // T3, one seat left
const CLASHING = new mongoose.Types.ObjectId(); // T4, overlaps MATH 301 lecture
const FULL = new mongoose.Types.ObjectId(); // T5, no seats
const LECTURE = new mongoose.Types.ObjectId();

describe("Req 47 and 48: answering slot-change requests", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let termId: Types.ObjectId;
    let advisorId: Types.ObjectId;
    let otherAdvisorId: Types.ObjectId;
    let offeringId: Types.ObjectId;

    async function createAdvisingStudent(
        email: string,
        studentId: string,
        advisor: Types.ObjectId,
    ) {
        const student = await User.create({
            email,
            password: await hashSecret(PASSWORD),
            fullName: `Student ${studentId}`,
            role: "Advising Student",
            student: {
                studentId,
                studentType: "Advising",
                major: "CS",
                currentSemester: 3,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor,
                workflow: { status: "Ready for Student Review" },
            },
        });

        await StudentSchedule.create({
            studentId: student._id,
            termId,
            kind: "advising",
            status: "ready_for_review",
            meetingsSourcedFromOfferings: true,
            requiredSessions: REQUIRED_SESSIONS,
            meetings: MEETINGS,
        });

        return student;
    }

    async function login(email: string) {
        const agent = request.agent(app);
        const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
        return agent;
    }

    async function submitRequest(email: string): Promise<string> {
        const student = await login(email);
        const res = await student
            .post("/api/slot-changes")
            .send({ ...MONDAY_TUTORIAL, note: "I work on Mondays" });
        expect(res.status).toBe(201);
        return res.body.request.id as string;
    }

    async function tutorialSeats() {
        const offering = await CourseOffering.findById(offeringId).lean();
        const byId = new Map(
            offering!.slots.map((slot) => [slot.id.toString(), slot.assignedCount]),
        );
        return {
            current: byId.get(CURRENT.toString()),
            lastSeat: byId.get(LAST_SEAT.toString()),
        };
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

        advisorId = (
            await User.create({
                email: "decide.advisor@guc.edu.eg",
                password,
                fullName: "Deciding Advisor",
                role: "Advisor",
            })
        )._id;
        otherAdvisorId = (
            await User.create({
                email: "decide.other.advisor@guc.edu.eg",
                password,
                fullName: "Other Advisor",
                role: "Advisor",
            })
        )._id;
        await User.create({
            email: "decide.coordinator@guc.edu.eg",
            password,
            fullName: "Deciding Coordinator",
            role: "Coordinator",
        });

        const course = await Course.create({
            courseCode: "CSEN 301",
            courseName: "Data Structures and Algorithms",
            creditHours: 6,
            lectureHours: 2,
            tutorialHours: 2,
            labHours: 0,
            courseType: "core",
            faculty: "CS",
            recommendedSemester: 3,
            offeringSeason: "Winter",
            prerequisites: [],
        });

        const tutorial = (
            id: Types.ObjectId,
            groupNumber: string,
            day: Day,
            startTime: string,
            endTime: string,
            maxCapacity: number,
            assignedCount: number,
        ) => ({
            id,
            type: "Tutorial" as const,
            groupNumber,
            day,
            startTime,
            endTime,
            room: `C3.${groupNumber}`,
            maxCapacity,
            assignedCount,
        });

        offeringId = (
            await CourseOffering.create({
                course: course._id,
                term: termId,
                isPublished: true,
                slots: [
                    {
                        id: LECTURE,
                        type: "Lecture",
                        groupNumber: "L1",
                        day: "Sunday",
                        startTime: "08:15",
                        endTime: "09:45",
                        room: "H1",
                        maxCapacity: 200,
                        assignedCount: 150,
                    },
                    tutorial(CURRENT, "T2", "Monday", "10:00", "11:30", 25, 10),
                    tutorial(LAST_SEAT, "T3", "Wednesday", "10:00", "11:30", 25, 24),
                    tutorial(CLASHING, "T4", "Tuesday", "08:30", "10:00", 25, 5),
                    tutorial(FULL, "T5", "Thursday", "12:00", "13:30", 20, 20),
                ],
            })
        )._id;

        await createAdvisingStudent("decide.a@student.guc.edu.eg", "64-47001", advisorId);
        await createAdvisingStudent("decide.b@student.guc.edu.eg", "64-47002", advisorId);
        await createAdvisingStudent("decide.c@student.guc.edu.eg", "64-47003", advisorId);
        await createAdvisingStudent("decide.d@student.guc.edu.eg", "64-47004", otherAdvisorId);
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    describe("Req 47: comparing the current slot with alternatives", () => {
        it("lists every other tutorial with its seats left and clashes", async () => {
            const id = await submitRequest("decide.a@student.guc.edu.eg");
            const advisor = await login("decide.advisor@guc.edu.eg");

            const res = await advisor.get(`/api/slot-changes/${id}/alternatives`);
            expect(res.status).toBe(200);
            expect(res.body.warning).toBeNull();
            expect(res.body.current).toMatchObject({
                day: "Monday",
                startTime: "10:00",
                slotId: CURRENT.toString(),
                seatsRemaining: 15,
            });

            const byId = new Map(
                (res.body.alternatives as { slotId: string }[]).map((slot) => [slot.slotId, slot]),
            );
            // Only tutorials, and never the current one.
            expect([...byId.keys()].sort()).toEqual(
                [LAST_SEAT, CLASHING, FULL].map((value) => value.toString()).sort(),
            );
            expect(byId.get(LAST_SEAT.toString())).toMatchObject({
                day: "Wednesday",
                seatsRemaining: 1,
                clashes: [],
                available: true,
            });
            expect(byId.get(CLASHING.toString())).toMatchObject({
                seatsRemaining: 20,
                available: false,
                clashes: [{ courseCode: "MATH 301", sessionType: "lecture", day: "Tuesday" }],
            });
            expect(byId.get(FULL.toString())).toMatchObject({
                seatsRemaining: 0,
                clashes: [],
                available: false,
            });
        });

        it("keeps an Advisor to their own students and refuses students", async () => {
            const id = await submitRequest("decide.d@student.guc.edu.eg");
            const advisor = await login("decide.advisor@guc.edu.eg");
            expect((await advisor.get(`/api/slot-changes/${id}/alternatives`)).status).toBe(404);

            const coordinator = await login("decide.coordinator@guc.edu.eg");
            expect((await coordinator.get(`/api/slot-changes/${id}/alternatives`)).status).toBe(
                200,
            );

            const student = await login("decide.d@student.guc.edu.eg");
            expect((await student.get(`/api/slot-changes/${id}/alternatives`)).status).toBe(403);
        });
    });

    describe("Req 48: approving and rejecting", () => {
        it("refuses an approval without a valid, clash-free slot with seats", async () => {
            const a = await User.findOne({ email: "decide.a@student.guc.edu.eg" });
            const id = (await SlotChangeRequest.findOne({
                studentId: a!._id,
                status: "pending",
            }))!._id.toString();
            const advisor = await login("decide.advisor@guc.edu.eg");

            const missing = await advisor.patch(`/api/slot-changes/${id}/approve`).send({});
            expect(missing.status).toBe(400);

            const lecture = await advisor
                .patch(`/api/slot-changes/${id}/approve`)
                .send({ replacementSlotId: LECTURE.toString() });
            expect(lecture.status).toBe(400);

            const same = await advisor
                .patch(`/api/slot-changes/${id}/approve`)
                .send({ replacementSlotId: CURRENT.toString() });
            expect(same.status).toBe(400);

            const clash = await advisor
                .patch(`/api/slot-changes/${id}/approve`)
                .send({ replacementSlotId: CLASHING.toString() });
            expect(clash.status).toBe(409);
            expect(clash.body.error).toMatch(/clashes with MATH 301/);

            const full = await advisor
                .patch(`/api/slot-changes/${id}/approve`)
                .send({ replacementSlotId: FULL.toString() });
            expect(full.status).toBe(409);
            expect(full.body.error).toMatch(/no seats left/);

            expect(await tutorialSeats()).toEqual({ current: 10, lastSeat: 24 });
            expect((await SlotChangeRequest.findById(id))!.status).toBe("pending");
        });

        it("gives the last seat to exactly one of two approvals at the same time", async () => {
            const a = await User.findOne({ email: "decide.a@student.guc.edu.eg" });
            const requestA = (await SlotChangeRequest.findOne({
                studentId: a!._id,
                status: "pending",
            }))!;
            const requestB = await submitRequest("decide.b@student.guc.edu.eg");

            const advisor = await login("decide.advisor@guc.edu.eg");
            const coordinator = await login("decide.coordinator@guc.edu.eg");
            const results = await Promise.all([
                advisor
                    .patch(`/api/slot-changes/${requestA._id.toString()}/approve`)
                    .send({
                        replacementSlotId: LAST_SEAT.toString(),
                        message: "Moved you to Wednesday",
                    }),
                coordinator
                    .patch(`/api/slot-changes/${requestB}/approve`)
                    .send({ replacementSlotId: LAST_SEAT.toString() }),
            ]);

            const statuses = results.map((res) => res.status).sort();
            expect(statuses).toEqual([200, 409]);

            // One seat taken in T3, one given back in T2.
            expect(await tutorialSeats()).toEqual({ current: 9, lastSeat: 25 });
            expect(await SlotChangeRequest.countDocuments({ status: "approved" })).toBe(1);
        });

        it("updates the schedule, the request and the student's notifications on approval", async () => {
            const approved = (await SlotChangeRequest.findOne({ status: "approved" }))!;
            expect(approved.response?.replacementSlot).toMatchObject({
                groupNumber: 3,
                day: "Wednesday",
                startTime: "10:00",
                endTime: "11:30",
                location: "C3.T3",
            });
            expect(approved.response?.respondedBy).toBeDefined();
            expect(approved.response?.respondedAt).toBeInstanceOf(Date);

            const schedule = (await StudentSchedule.findById(approved.scheduleId))!;
            // Still waiting for the student; the tutorial now sits on Wednesday.
            expect(schedule.status).toBe("ready_for_review");
            const tutorials = schedule.meetings.filter(
                (meeting) =>
                    meeting.courseCode === "CSEN 301" && meeting.sessionType === "tutorial",
            );
            expect(tutorials).toHaveLength(1);
            expect(tutorials[0]).toMatchObject({
                day: "Wednesday",
                startTime: "10:00",
                groupNumber: 3,
            });

            const student = (await User.findById(approved.studentId))!;
            expect(student.student?.workflow.pendingRequestTypes ?? []).not.toContain(
                "Slot Change",
            );
            expect(
                await Notification.exists({
                    userId: student._id,
                    title: "Slot-change request approved",
                }),
            ).toBeTruthy();

            const again = await (
                await login("decide.advisor@guc.edu.eg")
            )
                .patch(`/api/slot-changes/${approved._id.toString()}/approve`)
                .send({ replacementSlotId: FULL.toString() });
            expect(again.status).toBe(409);
        });

        it("rejects with an optional note and leaves the schedule and seats alone", async () => {
            const b = await User.findOne({ email: "decide.b@student.guc.edu.eg" });
            const pending = (await SlotChangeRequest.findOne({
                studentId: b!._id,
                status: "pending",
            }))!;
            const before = await tutorialSeats();

            const advisor = await login("decide.advisor@guc.edu.eg");
            const res = await advisor
                .patch(`/api/slot-changes/${pending._id.toString()}/reject`)
                .send({ message: "Wednesday is full" });
            expect(res.status).toBe(200);
            expect(res.body.request).toMatchObject({
                status: "rejected",
                response: { message: "Wednesday is full", replacementSlot: null },
            });

            expect(await tutorialSeats()).toEqual(before);
            const schedule = (await StudentSchedule.findById(pending.scheduleId))!;
            expect(
                schedule.meetings.find((meeting) => meeting.sessionType === "tutorial"),
            ).toMatchObject({
                day: "Monday",
            });

            const again = await advisor
                .patch(`/api/slot-changes/${pending._id.toString()}/reject`)
                .send({});
            expect(again.status).toBe(409);
        });

        it("rejects without a note, and refuses notes over 1000 characters", async () => {
            const id = await submitRequest("decide.c@student.guc.edu.eg");
            const advisor = await login("decide.advisor@guc.edu.eg");

            const long = await advisor
                .patch(`/api/slot-changes/${id}/reject`)
                .send({ message: "x".repeat(1001) });
            expect(long.status).toBe(400);

            const res = await advisor.patch(`/api/slot-changes/${id}/reject`).send({});
            expect(res.status).toBe(200);
            expect(res.body.request.response.message).toBeNull();
        });

        it("keeps an Advisor to their own students and refuses students", async () => {
            const d = await User.findOne({ email: "decide.d@student.guc.edu.eg" });
            const pending = (await SlotChangeRequest.findOne({
                studentId: d!._id,
                status: "pending",
            }))!;
            const id = pending._id.toString();

            const advisor = await login("decide.advisor@guc.edu.eg");
            expect((await advisor.patch(`/api/slot-changes/${id}/reject`).send({})).status).toBe(
                404,
            );

            const student = await login("decide.d@student.guc.edu.eg");
            expect((await student.patch(`/api/slot-changes/${id}/reject`).send({})).status).toBe(
                403,
            );
            expect((await SlotChangeRequest.findById(id))!.status).toBe("pending");
        });

        it("keeps the schedule Ready for Student Review until no request is pending", async () => {
            const student = await login("decide.d@student.guc.edu.eg");
            const blocked = await student.post("/api/schedules/me/accept");
            expect(blocked.status).toBe(409);
            expect(blocked.body.error).toMatch(/pending slot-change/);

            const d = await User.findOne({ email: "decide.d@student.guc.edu.eg" });
            const pending = (await SlotChangeRequest.findOne({
                studentId: d!._id,
                status: "pending",
            }))!;
            const coordinator = await login("decide.coordinator@guc.edu.eg");
            const answered = await coordinator
                .patch(`/api/slot-changes/${pending._id.toString()}/reject`)
                .send({});
            expect(answered.status).toBe(200);

            const accepted = await student.post("/api/schedules/me/accept");
            expect(accepted.status).toBe(200);
            expect((await StudentSchedule.findById(pending.scheduleId))!.status).toBe("processed");
        });

        it("moves only the tutorial, keeps the lecture, and moves the advisor's draft", async () => {
            const email = "decide.e@student.guc.edu.eg";
            const student = await createAdvisingStudent(email, "64-47005", advisorId);
            const course = (await Course.findOne({ courseCode: "CSEN 301" }))!;
            // The draft the timetable was released from: CSEN 301 lecture + tutorial 2.
            await AdvisingSchedule.create({
                studentId: student._id,
                termId,
                status: "ready_for_review",
                version: 1,
                createdBy: advisorId,
                additionalCourses: [
                    {
                        course: course._id,
                        courseCode: "CSEN 301",
                        courseName: "Data Structures and Algorithms",
                        creditHours: 6,
                        addedBy: advisorId,
                    },
                ],
                selectedSlots: [
                    { course: course._id, offering: offeringId, slotId: LECTURE },
                    { course: course._id, offering: offeringId, slotId: CURRENT },
                ],
            });
            // Earlier tests used up tutorial 3's last seat; give it room for this student.
            const offering = (await CourseOffering.findById(offeringId))!;
            for (const group of offering.groups)
                for (const tutorial of group.tutorials)
                    for (const slot of tutorial.tutorialSlots)
                        if (slot.id.equals(LAST_SEAT)) slot.maxCapacity += 5;
            await offering.save();

            const id = await submitRequest(email);
            const advisor = await login("decide.advisor@guc.edu.eg");
            const res = await advisor
                .patch(`/api/slot-changes/${id}/approve`)
                .send({ replacementSlotId: LAST_SEAT.toString() });
            expect(res.status).toBe(200);

            // Only the tutorial moved: the lecture is the same Sunday lecture, still a lecture.
            const schedule = (await StudentSchedule.findOne({ studentId: student._id, termId }))!;
            const csen301 = schedule.meetings.filter((meeting) => meeting.courseCode === "CSEN 301");
            expect(csen301.map((meeting) => meeting.sessionType).sort()).toEqual([
                "lecture",
                "tutorial",
            ]);
            expect(csen301.find((meeting) => meeting.sessionType === "lecture")).toMatchObject({
                day: "Sunday",
                startTime: "08:15",
            });

            // Processing rebuilds the timetable from the draft, so it must hold the new tutorial.
            const draft = (await AdvisingSchedule.findOne({ studentId: student._id, termId }))!;
            expect(draft.selectedSlots.map((slot) => slot.slotId.toString()).sort()).toEqual(
                [LECTURE.toString(), LAST_SEAT.toString()].sort(),
            );
        });
    });
});
