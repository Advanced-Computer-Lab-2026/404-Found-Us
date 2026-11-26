import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User, type StudentRole } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";

describe("Schedule templates (Req 28-30)", () => {
    let app: Express;
    let db: MongoMemoryReplSet;
    let password: string;
    let staff: ReturnType<typeof request.agent>;
    let term: InstanceType<typeof AcademicTerm>;
    let sequence = 0;

    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        await User.create({
            fullName: "Coordinator",
            role: "Coordinator",
            email: "templates.coordinator@guc.edu.eg",
            password,
        });
        staff = request.agent(app);
        await staff
            .post("/api/auth/login")
            .send({ email: "templates.coordinator@guc.edu.eg", password: "Password123!" })
            .expect(200);
        term = await AcademicTerm.create({
            name: "Winter 2026",
            season: "Winter",
            academicYear: "2026/2027",
            isActive: true,
        });
    });

    afterAll(async () => {
        await stopTestServer(db);
    });

    beforeEach(async () => {
        await Promise.all([
            Course.deleteMany({}),
            CourseOffering.deleteMany({}),
            StandardSchedule.deleteMany({}),
            StudentSchedule.deleteMany({}),
            User.deleteMany({ student: { $exists: true } }),
        ]);
    });

    /** A published offering with enough credit hours to publish a semester 9 template. */
    async function makeOffering(
        options: { groups?: [string, number][]; isPublished?: boolean } = {},
    ) {
        const n = ++sequence;
        const course = await Course.create({
            courseCode: `TPL ${n}`,
            courseName: `Template course ${n}`,
            creditHours: 20,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 1,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        return CourseOffering.create({
            course: course._id,
            term: term._id,
            isPublished: options.isPublished ?? true,
            eligibleGroups: options.groups ?? [["MET", 9]],
            groups: [
                {
                    groupNumber: 1,
                    lectureSlots: [
                        {
                            type: "Lecture",
                            groupNumber: "1",
                            lectureGroupNumber: 1,
                            day: "Sunday",
                            startTime: "08:15",
                            endTime: "09:45",
                            room: "H1",
                            maxCapacity: 10,
                        },
                    ],
                    tutorials: [1, 2].map((tutorialNumber) => ({
                        tutorialNumber,
                        tutorialSlots: [],
                        labSlots: [],
                    })),
                },
            ],
        });
    }

    type Offering = Awaited<ReturnType<typeof makeOffering>>;
    const slotsOf = (offering: Offering) =>
        offering.slots.map((slot) => ({
            offeringId: String(offering._id),
            slotId: String(slot.id),
        }));

    function makeTemplate(offering: Offering, studyGroup = "1") {
        return StandardSchedule.create({
            term: term._id,
            major: "CS",
            semester: 9,
            studyGroup,
            isPublished: true,
            allocatedSlots: slotsOf(offering),
        });
    }

    function makeStudent(overrides: Record<string, unknown> = {}, role: StudentRole = "Normal Student") {
        const n = ++sequence;
        return User.create({
            fullName: `Student ${n}`,
            email: `template.student${n}@student.guc.edu.eg`,
            password,
            role,
            student: {
                studentId: `61-${10000 + n}`,
                studentType: role === "Normal Student" ? "Normal" : "Advising",
                major: "CS",
                currentSemester: 9,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Swap Withdrawn" },
                ...overrides,
            },
        });
    }

    const body = (offering: Offering) => ({
        term: String(term._id),
        major: "CS",
        semester: 9,
        studyGroup: "1",
        allocatedSlots: slotsOf(offering),
    });
    const assign = (student: InstanceType<typeof User>, templateId: unknown) =>
        staff.patch("/api/schedule-templates/assign").send({
            studentId: student.student!.studentId,
            scheduleId: String(templateId),
        });
    const seats = async (offering: Offering) =>
        (await CourseOffering.findById(offering._id))!.slots[0]!.assignedCount;

    describe("creating, updating and publishing", () => {
        it.each(["MET", "CS"])("accepts an offering whose eligible major is %s", async (major) => {
            const offering = await makeOffering({ groups: [[major, 9]] });
            const created = await staff
                .post("/api/schedule-templates")
                .send(body(offering))
                .expect(201);
            await staff
                .patch(`/api/schedule-templates/${created.body._id}/publish`)
                .send({ isPublished: true })
                .expect(200);
        });

        it.each([
            ["another major", [["DMET", 9]]],
            ["another semester", [["MET", 3]]],
            ["nobody", []],
        ] as [string, [string, number][]][])(
            "rejects an offering open to %s",
            async (_label, groups) => {
                const res = await staff
                    .post("/api/schedule-templates")
                    .send(body(await makeOffering({ groups })))
                    .expect(400);
                expect(res.body.error).toMatch(/not offered to MET semester 9/);
            },
        );

        it("rejects an unpublished offering on create, update, publish and assign", async () => {
            const hidden = await makeOffering({ isPublished: false });
            const unpublished = /not published/;

            const created = await staff.post("/api/schedule-templates").send(body(hidden));
            expect(created.status).toBe(400);
            expect(created.body.error).toMatch(unpublished);

            const template = await makeTemplate(await makeOffering());
            const updated = await staff
                .put(`/api/schedule-templates/${template._id}`)
                .send({ allocatedSlots: slotsOf(hidden) });
            expect(updated.status).toBe(400);
            expect(updated.body.error).toMatch(unpublished);

            const stale = await makeTemplate(hidden, "2");
            const assigned = await assign(await makeStudent(), stale._id);
            expect(assigned.status).toBe(400);
            expect(assigned.body.error).toMatch(unpublished);

            await StandardSchedule.updateOne({ _id: stale._id }, { isPublished: false });
            const published = await staff
                .patch(`/api/schedule-templates/${stale._id}/publish`)
                .send({ isPublished: true });
            expect(published.status).toBe(400);
            expect(published.body.error).toMatch(unpublished);
        });
    });

    describe("unpublishing", () => {
        const unpublish = (templateId: unknown) =>
            staff
                .patch(`/api/schedule-templates/${String(templateId)}/publish`)
                .send({ isPublished: false });

        it("is allowed when nobody is assigned", async () => {
            const template = await makeTemplate(await makeOffering());
            await unpublish(template._id).expect(200);
            expect((await StandardSchedule.findById(template._id))!.isPublished).toBe(false);
        });

        it("is blocked and changes nothing while students are assigned", async () => {
            const offering = await makeOffering();
            const template = await makeTemplate(offering);
            const student = await makeStudent();
            await assign(student, template._id).expect(200);

            const res = await unpublish(template._id).expect(409);
            expect(res.body.error).toMatch(/1 student is assigned.*Reassign them to another group/);

            expect((await StandardSchedule.findById(template._id))!.isPublished).toBe(true);
            expect(await seats(offering)).toBe(1);
            const saved = await User.findById(student._id);
            expect(String(saved!.student!.assignedScheduleId)).toBe(String(template._id));
            expect(saved!.student!.workflow.status).toBe("Schedule Assigned");
            const schedule = await StudentSchedule.findOne({ studentId: student._id });
            expect(schedule!.status).toBe("processed");
        });

        it("no longer accepts unassigning the students instead", async () => {
            const template = await makeTemplate(await makeOffering());
            await staff
                .patch(`/api/schedule-templates/${template._id}/publish`)
                .send({ isPublished: false, confirmUnassign: true })
                .expect(400);
        });

        it.each([true, false])(
            "is allowed once the students are reassigned (active account: %s)",
            async (isActive) => {
                const offering = await makeOffering();
                const first = await makeTemplate(offering, "1");
                const second = await makeTemplate(offering, "2");
                const student = await makeStudent();
                await assign(student, first._id).expect(200);
                await User.updateOne({ _id: student._id }, { isActive });
                await unpublish(first._id).expect(409);

                const list = await staff
                    .get(`/api/schedule-templates/${second._id}/students`)
                    .expect(200);
                expect(list.body.map((row: { studentId: string }) => row.studentId)).toContain(
                    student.student!.studentId,
                );
                await assign(student, second._id).expect(200);
                await unpublish(first._id).expect(200);

                const saved = await User.findById(student._id);
                expect(String(saved!.student!.assignedScheduleId)).toBe(String(second._id));
                expect(saved!.student!.workflow.status).toBe("Schedule Assigned");
                expect(await seats(offering)).toBe(1);
            },
        );

        it("is not blocked by a student who moved to advising", async () => {
            const offering = await makeOffering();
            const template = await makeTemplate(offering);
            const student = await makeStudent();
            await assign(student, template._id).expect(200);
            await User.updateOne(
                { _id: student._id },
                { $set: { role: "Advising Student", "student.workflow.status": "Draft" } },
            );

            await unpublish(template._id).expect(200);
            const saved = await User.findById(student._id);
            expect(saved!.student!.workflow.status).toBe("Draft");
            expect(saved!.student!.assignedScheduleId).toBeNull();
            expect(await seats(offering)).toBe(0);
        });

        it("never leaves a student in an unpublished template when both happen at once", async () => {
            const template = await makeTemplate(await makeOffering());
            const student = await makeStudent();
            await Promise.all([assign(student, template._id), unpublish(template._id)]);

            const published = (await StandardSchedule.findById(template._id))!.isPublished;
            const assignedTo = (await User.findById(student._id))!.student!.assignedScheduleId;
            expect(published).toBe(Boolean(assignedTo));
        });
    });

    describe("assigned students", () => {
        it("lists matching students with the group each is in, and counts them", async () => {
            const offering = await makeOffering();
            const first = await makeTemplate(offering, "1");
            const second = await makeTemplate(offering, "2");
            const member = await makeStudent();
            const unassigned = await makeStudent();
            await makeStudent({ major: "DMET" });
            await makeStudent({ currentSemester: 3 });
            await makeStudent({}, "Advising Student");
            await assign(member, first._id).expect(200);

            const res = await staff
                .get(`/api/schedule-templates/${second._id}/students`)
                .expect(200);
            expect(res.body).toHaveLength(2);
            const byId = new Map(
                res.body.map((row: { studentId: string; currentGroup: unknown }) => [
                    row.studentId,
                    row.currentGroup,
                ]),
            );
            expect(byId.get(member.student!.studentId)).toEqual({
                templateId: String(first._id),
                studyGroup: "1",
                termName: "Winter 2026",
            });
            expect(byId.get(unassigned.student!.studentId)).toBeNull();

            const list = await staff.get("/api/schedule-templates").expect(200);
            const count = (id: unknown) =>
                list.body.find((row: { _id: string }) => row._id === String(id))
                    .assignedStudentCount;
            expect(count(first._id)).toBe(1);
            expect(count(second._id)).toBe(0);
        });

        it("moves a student between groups without changing the total seats taken", async () => {
            const from = await makeOffering();
            const to = await makeOffering();
            const first = await makeTemplate(from, "1");
            const second = await makeTemplate(to, "2");
            const student = await makeStudent();
            await assign(student, first._id).expect(200);
            await assign(student, second._id).expect(200);

            expect(await seats(from)).toBe(0);
            expect(await seats(to)).toBe(1);
            const schedule = await StudentSchedule.findOne({ studentId: student._id });
            expect(schedule!.studyGroup).toBe("2");
        });
    });
});
