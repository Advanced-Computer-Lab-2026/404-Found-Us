import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, DeferredCharge, StudentInstallment } from "../payments/PaymentRecord.js";
import { WalletTransaction } from "../wallet/WalletTransaction.js";

describe("Normal student bachelor assignment", () => {
    let app: Express,
        db: MongoMemoryReplSet,
        password: string,
        staff: ReturnType<typeof request.agent>;
    let coordinator: InstanceType<typeof User>,
        term: InstanceType<typeof AcademicTerm>,
        project: InstanceType<typeof Course>;
    const english: InstanceType<typeof Course>[] = [],
        templates: InstanceType<typeof StandardSchedule>[] = [];
    let sequence = 0;
    beforeAll(async () => {
        ({ app, replSet: db } = await startTestServer());
        password = await hashSecret("Password123!");
        coordinator = await User.create({
            fullName: "Coordinator",
            role: "Coordinator",
            email: "normal.bachelor@guc.edu.eg",
            password,
        });
        staff = request.agent(app);
        await staff
            .post("/api/auth/login")
            .send({ email: coordinator.email, password: "Password123!" })
            .expect(200);
        await Promise.all([PaymentRecord.init(), DeferredCharge.init(), WalletTransaction.init()]);
        term = await AcademicTerm.create({
            name: "Spring Bachelor",
            season: "Spring",
            academicYear: "2026/2027",
            isActive: true,
        });
        for (const code of ["AS 102", "SM 101", "CPS 402", "RPW 401"])
            english.push(
                await Course.create({
                    courseCode: code,
                    courseName: code,
                    creditHours: 2,
                    courseType: "huma",
                    faculty: "Common",
                    recommendedSemester: 4,
                    offeringSeason: "Spring",
                    prerequisites: [],
                }),
            );
        const definitions = [
            { code: "NORMAL-BP", name: "Bachelor Project", type: "project", hours: 16 },
            { code: "NORMAL-CORE", name: "Core course", type: "core", hours: 3 },
            { code: "NORMAL-DE", name: "German 5", type: "huma", hours: 3 },
            { code: "NORMAL-OLD", name: "Original course", type: "core", hours: 3 },
        ] as const;
        const offerings: InstanceType<typeof CourseOffering>[] = [];
        for (const [i, d] of definitions.entries()) {
            const course = await Course.create({
                courseCode: d.code,
                courseName: d.name,
                creditHours: d.hours,
                courseType: d.type,
                faculty: d.type === "huma" ? "Common" : "CSEN",
                recommendedSemester: 8,
                offeringSeason: "Spring",
                prerequisites: [],
                lectureHours: 2,
                tutorialHours: 0,
                labHours: 0,
            });
            if (i === 0) project = course;
            offerings.push(
                await CourseOffering.create({
                    course: course._id,
                    term: term._id,
                    isPublished: true,
                    eligibleGroups: [["CS", 8]],
                    slots: [
                        {
                            type: "Lecture",
                            groupNumber: "1",
                            day: (["Sunday", "Monday", "Tuesday", "Wednesday"] as const)[i]!,
                            startTime: "10:00",
                            endTime: "12:00",
                            room: "TEST",
                            maxCapacity: 100,
                            assignedCount: 0,
                        },
                    ],
                }),
            );
        }
        for (const [index, ids] of [[3], [0], [0, 1, 2]].entries())
            templates.push(
                await StandardSchedule.create({
                    term: term._id,
                    major: "CS",
                    semester: 8,
                    studyGroup: `BP-${index}`,
                    isPublished: true,
                    allocatedSlots: ids.map((i) => ({
                        offeringId: offerings[i]!._id,
                        slotId: offerings[i]!.slots[0]!.id,
                    })),
                }),
            );
    });
    afterAll(async () => {
        await stopTestServer(db);
    });
    async function fixture(balance = 10000) {
        const n = ++sequence;
        const student = await User.create({
            fullName: `Normal ${n}`,
            email: `normal.bp${n}@student.guc.edu.eg`,
            password,
            role: "Normal Student",
            student: {
                studentId: `60-${90000 + n}`,
                studentType: "Normal",
                major: "CS",
                majorDeclared: true,
                currentSemester: 8,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                walletBalance: balance,
                assignedScheduleId: templates[0]!._id,
                workflow: { status: "Schedule Assigned" },
            },
        });
        for (const allocation of templates[0]!.allocatedSlots) {
            await CourseOffering.updateOne({_id: allocation.offeringId},
                {$inc: {"slots.$[slot].assignedCount": 1}},
                {arrayFilters: [{"slot.id": allocation.slotId}]});
        }
        for (const course of english)
            await AcademicRecord.create({
                student: student._id,
                course: course._id,
                term: term._id,
                status: "completed",
            });
        await StudentSchedule.create({
            studentId: student._id,
            termId: term._id,
            kind: "standard",
            status: "processed",
            registeredCourses: [
                { courseCode: "NORMAL-OLD", courseName: "Original course", creditHours: 3 },
            ],
            requiredSessions: [],
            meetings: [],
        });
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: student.email, password: "Password123!" })
            .expect(200);
        return { student, agent };
    }
    async function requestPlan(f: Awaited<ReturnType<typeof fixture>>) {
        const res = await staff
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: f.student.student!.studentId,
                scheduleId: String(templates[2]!._id),
            })
            .expect(200);
        return String(res.body.request._id);
    }
    async function approve(id: string) {
        await staff
            .patch(`/api/extra-hours/${id}/decision`)
            .send({ decision: "Approved", responseNote: "Eligible bachelor schedule" })
            .expect(200);
    }
    it("assigns a project-only standard schedule without creating an advising draft", async () => {
        const f = await fixture();
        await StandardSchedule.updateOne(
            { _id: templates[1]!._id },
            { $set: { isPublished: false } },
        );
        await staff
            .patch(`/api/schedule-templates/${templates[1]!._id}/publish`)
            .send({ isPublished: true })
            .expect(200);
        await f.agent
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: f.student.student!.studentId,
                scheduleId: String(templates[1]!._id),
            })
            .expect(403);
        const choices = await staff
            .get(`/api/schedule-templates/bachelor-options/${f.student.student!.studentId}`)
            .expect(200);
        expect(choices.body.eligibility.eligible).toBe(true);
        expect(
            choices.body.options.some((o: { id: string }) => o.id === String(templates[1]!._id)),
        ).toBe(true);
        await staff
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: f.student.student!.studentId,
                scheduleId: String(templates[1]!._id),
            })
            .expect(200);
        expect(String((await User.findById(f.student._id))?.student?.assignedScheduleId)).toBe(
            String(templates[1]!._id),
        );
        expect(await AdvisingSchedule.countDocuments({ studentId: f.student._id })).toBe(0);
        expect(await ExtraHoursRequest.countDocuments({ student: f.student._id })).toBe(0);
        const schedule = await f.agent.get("/api/schedules/me").expect(200);
        expect(JSON.stringify(schedule.body)).toContain("NORMAL-BP");
        expect(schedule.body.projectOnly).toBe(true);
        expect(schedule.body.meetings).toEqual([]);
        expect(schedule.body.week).toEqual([]);
        expect(schedule.body.daysOff).toEqual([]);
        expect(schedule.body.bachelorProjects).toEqual([expect.objectContaining({courseCode:"NORMAL-BP",creditHours:16,season:"Spring"})]);
    });
    it("keeps the previous schedule until accompanying courses are approved and paid", async () => {
        const f = await fixture();
        const id = await requestPlan(f);
        expect(String((await User.findById(f.student._id))?.student?.assignedScheduleId)).toBe(
            String(templates[0]!._id),
        );
        const rows = await staff
            .get(`/api/extra-hours?studentId=${f.student.student!.studentId}`)
            .expect(200);
        expect(rows.body.requests).toHaveLength(1);
        await f.agent.post(`/api/payments/${id}/settle`).send({ method: "Wallet" }).expect(404);
        await approve(id);
        await f.agent.get("/api/wallet").expect(200);
        await f.agent.get("/api/payments/me").expect(200);
        await f.agent.post(`/api/payments/${id}/settle`).send({ method: "Wallet" }).expect(200);
        await f.agent.post(`/api/payments/${id}/settle`).send({ method: "Wallet" }).expect(409);
        const saved = await User.findById(f.student._id);
        expect(saved?.role).toBe("Normal Student");
        expect(saved?.student?.walletBalance).toBe(5200);
        expect(String(saved?.student?.assignedScheduleId)).toBe(String(templates[2]!._id));
        expect(await AdvisingSchedule.countDocuments({ studentId: f.student._id })).toBe(0);
        expect((await ExtraHoursRequest.findById(id))?.activatedAt).toBeTruthy();
        await staff
            .post(`/api/extra-hours/${id}/reversal`)
            .send({ confirm: true, reason: "Already applied" })
            .expect(409);
        const timetable=await f.agent.get("/api/schedules/me").expect(200);
        expect(timetable.body.projectOnly).toBe(false);
        expect(timetable.body.meetings).toHaveLength(2);
        expect(timetable.body.meetings.every((m:{courseCode:string})=>m.courseCode!=="NORMAL-BP")).toBe(true);
        expect(timetable.body.week.find((day:{day:string})=>day.day==="Sunday").isDayOff).toBe(true);
    });
    it("supports confirmed deferral and does not credit or debit the wallet", async () => {
        const f = await fixture();
        const id = await requestPlan(f);
        await approve(id);
        await StudentInstallment.create({
            student: f.student._id,
            label: "Next",
            dueAt: new Date(Date.now() + 86400000),
        });
        await f.agent
            .post(`/api/payments/${id}/settle`)
            .send({ method: "Deferred", confirm: true })
            .expect(200);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(10000);
        expect((await DeferredCharge.findOne({ request: id }))?.amountCents).toBe(480000);
    });
    it("rejects incomplete English, completed projects and unpublished templates", async () => {
        const f = await fixture();
        await AcademicRecord.updateOne(
            { student: f.student._id, course: english[3]!._id },
            { $set: { status: "unattended" } },
        );
        await staff
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: f.student.student!.studentId,
                scheduleId: String(templates[1]!._id),
            })
            .expect(409);
        await AcademicRecord.updateOne(
            { student: f.student._id, course: english[3]!._id },
            { $set: { status: "completed" } },
        );
        await AcademicRecord.create({
            student: f.student._id,
            course: project._id,
            term: term._id,
            status: "completed",
        });
        await staff
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: f.student.student!.studentId,
                scheduleId: String(templates[1]!._id),
            })
            .expect(409);
    });
    it("checks seats at settlement and rolls back the wallet and previous reservation when full", async () => {
        const f = await fixture();
        const id = await requestPlan(f);
        await approve(id);
        const allocation = templates[2]!.allocatedSlots[1]!;
        const offering = await CourseOffering.findById(allocation.offeringId);
        const slot = offering!.slots.find(s=>String(s.id)===String(allocation.slotId))!;
        const before = slot.assignedCount;
        await CourseOffering.updateOne({_id:offering!._id},{$set:{"slots.$[slot].maxCapacity":before}},{arrayFilters:[{"slot.id":slot.id}]});
        await f.agent.post(`/api/payments/${id}/settle`).send({method:"Wallet"}).expect(409);
        expect((await User.findById(f.student._id))!.student!.walletBalance).toBe(10000);
        expect(await PaymentRecord.countDocuments({request:id})).toBe(0);
        expect(String((await User.findById(f.student._id))!.student!.assignedScheduleId)).toBe(String(templates[0]!._id));
        await CourseOffering.updateOne({_id:offering!._id},{$set:{"slots.$[slot].maxCapacity":100}},{arrayFilters:[{"slot.id":slot.id}]});
        await f.agent.post(`/api/payments/${id}/settle`).send({method:"Wallet"}).expect(200);
        const saved=await CourseOffering.findById(offering!._id);
        expect(saved!.slots.find(s=>String(s.id)===String(slot.id))!.assignedCount).toBe(before+1);
    });
    it("rejects template changes and insufficient funds without replacing the old schedule", async () => {
        const f = await fixture(100);
        const id = await requestPlan(f);
        await approve(id);
        await f.agent.post(`/api/payments/${id}/settle`).send({ method: "Wallet" }).expect(409);
        expect(await PaymentRecord.countDocuments({ request: id })).toBe(0);
        expect(String((await User.findById(f.student._id))?.student?.assignedScheduleId)).toBe(
            String(templates[0]!._id),
        );
        await StandardSchedule.updateOne(
            { _id: templates[2]!._id },
            { $set: { studyGroup: "Changed after approval" } },
        );
        await f.agent.post(`/api/payments/${id}/settle`).send({ method: "Wallet" }).expect(409);
        expect(await WalletTransaction.countDocuments({ userId: f.student._id })).toBe(0);
    });
});
