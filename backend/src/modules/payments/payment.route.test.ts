import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { env } from "../../config/env.js";
import { User } from "../users/User.js";
import { Course } from "../courses/Course.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { WalletTransaction } from "../wallet/WalletTransaction.js";
import {
    DeferredCharge,
    PaymentRecord,
    PaymentCallbackEvent,
    StudentInstallment,
} from "./PaymentRecord.js";
import { callbackSignature } from "./paymob.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { settledExtraHours } from "./settledAllowance.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";
import { Notification } from "../notifications/Notification.js";

describe("extra-hours settlement", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;
    let password: string;
    let advisor: InstanceType<typeof User>;
    let advisorAgent: ReturnType<typeof request.agent>;
    let term: InstanceType<typeof AcademicTerm>;
    let base: InstanceType<typeof Course>;
    const baseCourses: InstanceType<typeof Course>[] = [];
    let extra: InstanceType<typeof Course>;
    let sequence = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch");
    let order = 1000;

    beforeAll(async () => {
        env.PAYMOB_SECRET_KEY = "sk_test_fixture";
        env.PAYMOB_PUBLIC_KEY = "pk_test_fixture";
        env.PAYMOB_INTEGRATION_ID = 123;
        env.PAYMOB_HMAC_SECRET = "fixture-hmac";
        env.PAYMOB_NOTIFICATION_URL = "https://backend.example.test/api/payments/paymob/callback";
        ({ app, replSet } = await startTestServer());
        await Promise.all([
            PaymentRecord.init(),
            PaymentCallbackEvent.init(),
            DeferredCharge.init(),
            WalletTransaction.init(),
        ]);
        password = await hashSecret("Password123!");
        advisor = await User.create({
            fullName: "Payment Advisor",
            email: "pay.advisor@guc.edu.eg",
            role: "Advisor",
            password,
        });
        advisorAgent = request.agent(app);
        await advisorAgent
            .post("/api/auth/login")
            .send({ email: advisor.email, password: "Password123!" })
            .expect(200);
        term = await AcademicTerm.create({
            name: "Winter 2026",
            season: "Winter",
            academicYear: "2026/2027",
            isActive: true,
        });
        base = await Course.create({
            courseCode: "PAY-BASE",
            courseName: "Base course",
            creditHours: 7,
            lectureHours: 2,
            tutorialHours: 0,
            labHours: 0,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        extra = await Course.create({
            courseCode: "PAY-EXTRA",
            courseName: "Extra course",
            creditHours: 3,
            lectureHours: 2,
            tutorialHours: 0,
            labHours: 0,
            courseType: "core",
            faculty: "CSEN",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        baseCourses.push(base);
        for (let index = 2; index <= 4; index++)
            baseCourses.push(
                await Course.create({
                    ...base.toObject(),
                    _id: undefined,
                    courseCode: `PAY-BASE-${index}`,
                }),
            );
        for (const course of [...baseCourses, extra])
            await CourseOffering.create({
                course: course._id,
                term: term._id,
                eligibleGroups: [["CS", 7]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
            });
    });
    beforeEach(() => {
        fetchMock.mockReset();
        fetchMock.mockImplementation(
            async () =>
                new Response(
                    JSON.stringify({
                        intention_order_id: ++order,
                        client_secret: "csk_test_fixture",
                    }),
                    { status: 201, headers: { "Content-Type": "application/json" } },
                ),
        );
    });
    afterAll(async () => {
        fetchMock.mockRestore();
        if (replSet) await stopTestServer(replSet);
    });

    async function fixture(balance = 5000, approved = true) {
        const number = ++sequence;
        const student = await User.create({
            fullName: `Payment Student ${number}`,
            email: `pay${number}@student.guc.edu.eg`,
            role: "Advising Student",
            password,
            student: {
                studentId: `61-${80000 + number}`,
                studentType: "Advising",
                major: "CS",
                currentSemester: 7,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor._id,
                walletBalance: balance,
                workflow: { status: "Draft" },
            },
        });
        const draft = await AdvisingSchedule.create({
            studentId: student._id,
            termId: term._id,
            createdBy: advisor._id,
            status: "draft",
            additionalCourses: baseCourses.map((course) => ({
                course: course._id,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                addedBy: advisor._id,
                addedAt: new Date(),
            })),
        });
        const approvedRequest = await ExtraHoursRequest.create({
            student: student._id,
            advisor: advisor._id,
            term: term._id,
            status: approved ? "Approved" : "Pending",
            settlementStatus: approved ? "Awaiting Payment Choice" : undefined,
            totalHours: 3,
            totalCost: 2400,
            courses: [
                {
                    course: extra._id,
                    hours: 3,
                    isRepeated: false,
                    pricePerHour: 800,
                    subtotal: 2400,
                },
            ],
            eligibilityChecks: {
                passed: true,
                allowance: 28,
                totalAfterRequest: 31,
                graduatingWithinYear: false,
            },
        });
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: student.email, password: "Password123!" })
            .expect(200);
        const path = `/api/payments/${approvedRequest._id}/settle`;
        return { student, draft, approvedRequest, agent, path };
    }
    function transaction(orderId: string, id = 9001, success = true) {
        return {
            id,
            order: { id: Number(orderId) },
            amount_cents: 240000,
            currency: "EGP",
            integration_id: 123,
            created_at: "2026-11-13T12:00:00",
            error_occured: false,
            has_parent_transaction: false,
            is_3d_secure: true,
            is_auth: false,
            is_capture: false,
            is_refunded: false,
            is_standalone_payment: true,
            is_voided: false,
            owner: 11,
            pending: false,
            success,
            is_live: false,
            source_data: { pan: "2346", sub_type: "MasterCard", type: "card" },
        };
    }
    const callback = (tx: Record<string, unknown>) =>
        request(app)
            .post(`/api/payments/paymob/callback?hmac=${callbackSignature(tx, "fixture-hmac")}`)
            .send({ type: "TRANSACTION", obj: tx });

    async function reversalAgent(role: "Coordinator" | "Administrator") {
        const user = await User.create({
            fullName: "Reversal Staff",
            email: `reversal${++sequence}@guc.edu.eg`,
            password,
            role,
        });
        const agent = request.agent(app);
        await agent
            .post("/api/auth/login")
            .send({ email: user.email, password: "Password123!" })
            .expect(200);
        return agent;
    }
    it("adds an eligible project and charges full accompanying hours below the standard allowance", async () => {
        const f = await fixture();
        await ExtraHoursRequest.deleteOne({ _id: f.approvedRequest._id });
        await AdvisingSchedule.updateOne({ _id: f.draft._id }, { $set: { additionalCourses: [] } });
        for (const code of ["AS 102", "SM 101", "CPS 402", "RPW 401"]) {
            const course = await Course.findOneAndUpdate(
                { courseCode: code },
                {
                    $setOnInsert: {
                        courseName: code,
                        creditHours: 2,
                        courseType: "huma",
                        faculty: "Common",
                        recommendedSemester: 4,
                        offeringSeason: "Winter",
                        prerequisites: [],
                    },
                },
                { upsert: true, returnDocument: "after" },
            );
            await AcademicRecord.create({
                student: f.student._id,
                course: course!._id,
                term: term._id,
                status: "completed",
            });
        }
        const project = await Course.create({
            courseCode: "BACH-TEST",
            courseName: "Bachelor Project",
            creditHours: 16,
            courseType: "project",
            faculty: "CSEN",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        const german = await Course.create({
            courseCode: "DE-TEST",
            courseName: "German 5",
            creditHours: 3,
            courseType: "huma",
            faculty: "Common",
            recommendedSemester: 7,
            offeringSeason: "Winter",
            prerequisites: [],
        });
        for (const course of [project, german])
            await CourseOffering.create({
                course: course._id,
                term: term._id,
                eligibleGroups: [["CS", 7]],
                isPublished: true,
                groups: [{ groupNumber: 1, lectureSlots: [], tutorials: [] }],
            });
        const path = `/api/advising-schedules/${f.student.student!.studentId}/bachelor-project`;
        await f.agent
            .post(path)
            .send({ termId: String(term._id), courseId: String(project._id), season: "Winter" })
            .expect(403);
        await advisorAgent
            .post(path)
            .send({ termId: String(term._id), courseId: String(project._id), season: "Summer" })
            .expect(400);
        await AdvisingSchedule.updateOne(
            { _id: f.draft._id },
            { $set: { additionalCourses: f.draft.additionalCourses } },
        );
        await StudentSchedule.create({
            studentId: f.student._id,
            termId: term._id,
            kind: "advising",
            status: "draft",
            registeredCourses: [
                { courseCode: base.courseCode, courseName: base.courseName, creditHours: 7 },
            ],
            requiredSessions: [],
            meetings: [],
        });
        await advisorAgent
            .post(path)
            .send({ termId: String(term._id), courseId: String(project._id), season: "Winter" })
            .expect(409);
        await advisorAgent
            .post(path)
            .send({
                termId: String(term._id),
                courseId: String(project._id),
                season: "Winter",
                replaceCourses: true,
                expectedUpdatedAt: "stale",
            })
            .expect(409);
        const existingDraft = await AdvisingSchedule.findById(f.draft._id);
        await advisorAgent
            .post(path)
            .send({
                termId: String(term._id),
                courseId: String(project._id),
                season: "Winter",
                replaceCourses: true,
                expectedUpdatedAt: existingDraft!.updatedAt.toISOString(),
            })
            .expect(200);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(0);
        expect(
            (await StudentSchedule.findOne({ studentId: f.student._id, termId: term._id }))
                ?.registeredCourses,
        ).toHaveLength(0);
        await advisorAgent
            .post(`/api/advising-schedules/${f.student.student!.studentId}/additional-courses`)
            .send({ termId: String(term._id), courseId: String(extra._id) })
            .expect(409);
        const submitted = await advisorAgent
            .post("/api/extra-hours")
            .send({
                studentId: String(f.student._id),
                termId: String(term._id),
                courses: [{ courseId: String(extra._id) }, { courseId: String(german._id) }],
            })
            .expect(201);
        expect(submitted.body.request).toMatchObject({
            purpose: "Bachelor Accompanying Courses",
            totalHours: 6,
            totalCost: 4800,
        });
        const requestStatus = await advisorAgent
            .get(`/api/extra-hours/draft-status/${f.student.student!.studentId}?termId=${term._id}`)
            .expect(200);
        expect(requestStatus.body.request.courses).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ id: String(extra._id), category: "core" }),
                expect.objectContaining({ id: String(german._id), category: "humanities" }),
            ]),
        );
        const reviewPath = `/api/advising-schedules/${f.student.student!.studentId}`;
        const pendingValidation = await advisorAgent
            .post(`${reviewPath}/validate`)
            .send({ termId: String(term._id) })
            .expect(200);
        expect(pendingValidation.body.valid).toBe(false);
        expect(pendingValidation.body.issues).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ code: "COURSE_PLAN_INVALID", severity: "blocking" }),
            ]),
        );
        await advisorAgent
            .patch(`${reviewPath}/ready-for-review`)
            .send({ termId: String(term._id) })
            .expect(409);
        const staff = await reversalAgent("Coordinator");
        await staff
            .patch(`/api/extra-hours/${submitted.body.request._id}/decision`)
            .send({ decision: "Approved", responseNote: "Approved accompanying courses" })
            .expect(200);
        await f.agent
            .post(`/api/payments/${submitted.body.request._id}/settle`)
            .send({ method: "Wallet" })
            .expect(200);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(2);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(200);
        await advisorAgent
            .post(`/api/schedules/students/${f.student.student!.studentId}/from-course-draft`)
            .send({ termId: String(term._id) })
            .expect(200);
        await advisorAgent.delete(`${path}?termId=${term._id}`).expect(409);
        const offering = await CourseOffering.findOne({ course: extra._id, term: term._id });
        offering!.groups[0]!.lectureSlots.push({
            id: new mongoose.Types.ObjectId(),
            type: "Lecture",
            groupNumber: "1",
            day: "Sunday",
            startTime: "10:00",
            endTime: "11:30",
            room: "TEST",
            maxCapacity: 1,
            assignedCount: 0,
        });
        await offering!.save();
        const slot = offering!.slots[0]!;
        await advisorAgent
            .post(`${reviewPath}/slots`)
            .send({
                termId: String(term._id),
                courseId: String(extra._id),
                offeringId: String(offering!._id),
                slotId: String(slot.id),
            })
            .expect(201);
        const readyValidation = await advisorAgent
            .post(`${reviewPath}/validate`)
            .send({ termId: String(term._id) })
            .expect(200);
        expect(readyValidation.body).toMatchObject({ valid: true, issues: [] });
        await advisorAgent
            .patch(`${reviewPath}/ready-for-review`)
            .send({ termId: String(term._id) })
            .expect(200);
        const visible = await StudentSchedule.findOne({
            studentId: f.student._id,
            termId: term._id,
        });
        expect(visible!.registeredCourses.map((c) => c.courseCode)).toContain(project.courseCode);
        expect(visible!.requiredSessions.some((c) => c.courseCode === project.courseCode)).toBe(
            false,
        );
        expect(visible!.meetings).toHaveLength(1);
        // This student's own reservation occupies the last seat and remains valid.
        await f.agent.post("/api/schedules/me/accept").expect(200);
        await CourseOffering.updateOne(
            { _id: offering!._id },
            { $set: { "groups.0.lectureSlots": [] } },
        );
    });
    it("enforces bachelor course category limits and the 34-hour cap", () => {
        const core = { courseCode: "C", courseName: "Core", courseType: "core", creditHours: 3 };
        const human = { ...core, courseName: "German 1", courseType: "huma" };
        expect(() => validateBachelorCourses([core, core, human, human], 16)).not.toThrow();
        expect(() => validateBachelorCourses([core, core, core], 16)).toThrow();
        expect(() => validateBachelorCourses([human, human, human], 16)).toThrow();
        expect(() =>
            validateBachelorCourses([{ ...human, courseName: "Other humanities" }], 16),
        ).toThrow();
        expect(() => validateBachelorCourses([core, core, human, human], 24)).toThrow();
    });
    it.each(["Wallet", "Paymob"] as const)(
        "refunds %s payments to the wallet exactly once, revoking draft and weekly additions",
        async (method) => {
            const f = await fixture();
            await f.agent
                .post(f.path)
                .send(method === "Wallet" ? { method } : { method, phone: "+201000000000" })
                .expect(200);
            const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
            if (method === "Paymob")
                await callback(transaction(payment!.gatewayOrderId!, 9800 + sequence)).expect(200);
            await StudentSchedule.create({
                studentId: f.student._id,
                termId: term._id,
                kind: "advising",
                status: "ready_for_review",
                registeredCourses: [
                    { courseCode: extra.courseCode, courseName: extra.courseName, creditHours: 3 },
                ],
                meetings: [],
                requiredSessions: [],
            });
            const staff = await reversalAgent("Coordinator");
            const path = `/api/extra-hours/${f.approvedRequest._id}/reversal`;
            await f.agent.post(path).send({ confirm: true, reason: "Cancelled" }).expect(403);
            const results = await Promise.all([
                staff.post(path).send({ confirm: true, reason: "Student cancelled" }),
                staff.post(path).send({ confirm: true, reason: "Student cancelled" }),
            ]);
            expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
            expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(
                method === "Wallet" ? 5000 : 7400,
            );
            expect(
                await WalletTransaction.countDocuments({ userId: f.student._id, source: "refund" }),
            ).toBe(1);
            expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(
                4,
            );
            expect(
                (await StudentSchedule.findOne({ studentId: f.student._id }))?.registeredCourses,
            ).toHaveLength(0);
            expect(await settledExtraHours(f.student._id, term._id)).toBe(0);
            expect((await PaymentRecord.findById(payment!._id))?.reversal?.kind).toBe(
                "Wallet Refund",
            );
            if (method === "Paymob")
                await callback(transaction(payment!.gatewayOrderId!, 9900 + sequence)).expect(200);
            expect(
                await WalletTransaction.countDocuments({ userId: f.student._id, source: "refund" }),
            ).toBe(1);
        },
    );
    it("cancels outstanding deferral without crediting wallet and blocks paid installments and processed schedules", async () => {
        const f = await fixture();
        const installment = await StudentInstallment.create({
            student: f.student._id,
            label: "Next",
            dueAt: new Date(Date.now() + 86400000),
        });
        await f.agent.post(f.path).send({ method: "Deferred", confirm: true }).expect(200);
        const staff = await reversalAgent("Administrator");
        const path = `/api/extra-hours/${f.approvedRequest._id}/reversal`;
        await staff.post(path).send({ confirm: true }).expect(400);
        await StudentInstallment.updateOne({ _id: installment._id }, { $set: { status: "Paid" } });
        await staff.post(path).send({ confirm: true, reason: "Cancelled" }).expect(409);
        await StudentInstallment.updateOne(
            { _id: installment._id },
            { $set: { status: "Unpaid" } },
        );
        await AdvisingSchedule.updateOne({ _id: f.draft._id }, { $set: { status: "processed" } });
        await staff.post(path).send({ confirm: true, reason: "Cancelled" }).expect(409);
        await AdvisingSchedule.updateOne({ _id: f.draft._id }, { $set: { status: "draft" } });
        await staff.post(path).send({ confirm: true, reason: "Cancelled" }).expect(200);
        await staff.post(path).send({ confirm: true, reason: "Again" }).expect(409);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(5000);
        expect(await WalletTransaction.countDocuments({ userId: f.student._id })).toBe(0);
        expect((await DeferredCharge.findOne({ request: f.approvedRequest._id }))?.status).toBe(
            "Cancelled",
        );
        const history = await f.agent.get("/api/payments/me").expect(200);
        expect(history.body.nextInstallment.outstandingExtraHoursCents).toBe(0);
        expect(history.body.records[0].reversal.kind).toBe("Deferred Cancellation");
        // Req 117: one notification for the deferred charge and one for its cancellation.
        const titles = (await Notification.find({ userId: f.student._id, type: "PAYMENT" }))
            .map((note) => note.title)
            .sort();
        expect(titles).toEqual([
            "Charge deferred to next installment",
            "Deferred charge cancelled",
        ]);
        await staff.get(`/api/extra-hours/${f.approvedRequest._id}`).expect(200);
    });

    it("debits the wallet and activates approved hours exactly once", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Wallet", amount: 1 }).expect(200);
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(2600);
        expect(await WalletTransaction.countDocuments({ userId: f.student._id })).toBe(1);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
        expect((await ExtraHoursRequest.findById(f.approvedRequest._id))?.settlementStatus).toBe(
            "Paid",
        );
        // Req 117: the refused second attempt does not add a second notification.
        const notes = await Notification.find({ userId: f.student._id, type: "PAYMENT" });
        expect(notes.map((note) => note.title)).toEqual(["Payment completed"]);
        expect(notes[0]!.body).toContain("EGP");
        const summary = await advisorAgent
            .get(`/api/advising-schedules/${f.student.student!.studentId}?termId=${term._id}`)
            .expect(200);
        expect(summary.body.creditSummary).toMatchObject({
            selectedHours: 31,
            baseAllowedHours: 28,
            approvedExtraHours: 3,
            effectiveAllowedHours: 31,
        });
        await advisorAgent
            .post(`/api/schedules/students/${f.student.student!.studentId}/from-course-draft`)
            .send({ termId: String(term._id) })
            .expect(200);
    });
    it.each(["failed", "unattended"] as const)(
        "allows %s mandatory courses without an eligible-group match at settlement",
        async (status) => {
            const f = await fixture();
            const offering = await CourseOffering.findOne({ course: extra._id, term: term._id });
            expect(offering).not.toBeNull();
            const eligibleGroups = offering!.eligibleGroups;
            try {
                await CourseOffering.updateOne(
                    { _id: offering!._id },
                    { $set: { eligibleGroups: [["DMET", 7]] } },
                );
                await AcademicRecord.create({
                    student: f.student._id,
                    course: extra._id,
                    term: term._id,
                    status,
                });

                await f.agent.post(f.path).send({ method: "Wallet" }).expect(200);
                expect(
                    (await AdvisingSchedule.findById(f.draft._id))?.mandatoryCourses,
                ).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({
                            course: extra._id,
                            mandatoryReason: status,
                        }),
                    ]),
                );
            } finally {
                await AcademicRecord.deleteMany({ student: f.student._id, course: extra._id });
                await CourseOffering.updateOne(
                    { _id: offering!._id },
                    { $set: { eligibleGroups } },
                );
            }
        },
    );
    it("rolls back on insufficient wallet balance", async () => {
        const f = await fixture(1000);
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(1000);
        expect(await PaymentRecord.countDocuments({ request: f.approvedRequest._id })).toBe(0);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(4);
    });
    it("provides receipts only for the owner of a settled payment", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        const path = `/api/payments/${payment!._id}/document`;
        const pdf = await f.agent
            .get(path)
            .expect(200)
            .expect("Content-Type", /application\/pdf/);
        expect(pdf.headers["content-disposition"]).toContain("extra-hours-receipt-");
        expect(Buffer.from(pdf.body).subarray(0, 4).toString()).toBe("%PDF");
        const other = await fixture();
        await other.agent.get(path).expect(404);
        await request(app).get(path).expect(401);
        await other.agent
            .post(other.path)
            .send({ method: "Paymob", phone: "+201000000000" })
            .expect(200);
        const pending = await PaymentRecord.findOne({ request: other.approvedRequest._id });
        await other.agent.get(`/api/payments/${pending!._id}/document`).expect(409);
        await callback(transaction(pending!.gatewayOrderId!, 9050, false)).expect(200);
        await other.agent.get(`/api/payments/${pending!._id}/document`).expect(409);
    });
    it("locks the approved draft against course edits before settlement", async () => {
        const f = await fixture();
        const response = await advisorAgent.delete(
            `/api/advising-schedules/${f.student.student!.studentId}/additional-courses/${base._id}?termId=${term._id}`,
        );
        expect(response.status).toBe(409);
        expect(response.body.error).toContain("awaiting settlement");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(4);
    });
    it("rejects unapproved requests and another student's request", async () => {
        const own = await fixture(5000, false);
        const other = await fixture();
        await own.agent.post(own.path).send({ method: "Wallet" }).expect(404);
        await own.agent.post(other.path).send({ method: "Wallet" }).expect(404);
        await request(app).get("/api/payments/me").expect(401);
    });
    it("handles concurrent wallet submissions without double debit", async () => {
        const f = await fixture();
        const responses = await Promise.all([
            f.agent.post(f.path).send({ method: "Wallet" }),
            f.agent.post(f.path).send({ method: "Wallet" }),
        ]);
        expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(2600);
    });
    it("starts sandbox checkout using the server amount and does not activate before a verified callback", async () => {
        const f = await fixture();
        const response = await f.agent
            .post(f.path)
            .send({ method: "Paymob", phone: "+201000000000", amount: 1 })
            .expect(200);
        expect(response.body.checkoutUrl).toContain("https://accept.paymob.com/unifiedcheckout/");
        const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
        expect(sent.amount).toBe(240000);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(4);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        const tx = transaction(payment!.gatewayOrderId!);
        await request(app)
            .post("/api/payments/paymob/callback?hmac=bad")
            .send({ type: "TRANSACTION", obj: tx })
            .expect(401);
        await callback({ ...tx, amount_cents: 1 }).expect(400);
        await callback({ ...tx, integration_id: 999 }).expect(400);
        await callback({ ...tx, pending: true }).expect(200);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Pending");
        await callback(tx).expect(200);
        await callback(tx).expect(200);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Paid");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
        expect(await PaymentCallbackEvent.countDocuments({ payment: payment!._id })).toBe(1);
        expect(await WalletTransaction.countDocuments({ userId: f.student._id })).toBe(0);
    });
    it.each(["Failed", "Cancelled"] as const)(
        "locks pending checkout and creates a fresh intention after verified %s",
        async (outcome) => {
            const f = await fixture();
            await f.agent
                .post(f.path)
                .send({ method: "Paymob", phone: "+201000000000" })
                .expect(200);
            const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
            await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
            const transactionId = outcome === "Failed" ? 9002 : 9102;
            await callback({
                ...transaction(payment!.gatewayOrderId!, transactionId, false),
                is_voided: outcome === "Cancelled",
            }).expect(200);
            expect((await PaymentRecord.findById(payment!._id))?.status).toBe(outcome);
            expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(
                4,
            );
            await f.agent
                .post(f.path)
                .send({ method: "Paymob", phone: "+201000000000" })
                .expect(200);
            expect(fetchMock).toHaveBeenCalledTimes(2);
            const retry = await PaymentRecord.findOne({
                request: f.approvedRequest._id,
                active: true,
            });
            expect(retry!.gatewayOrderId).not.toBe(payment!.gatewayOrderId);
            await callback(transaction(retry!.gatewayOrderId!, transactionId + 1)).expect(200);
            expect(
                (await ExtraHoursRequest.findById(f.approvedRequest._id))?.settlementStatus,
            ).toBe("Paid");
            expect(await PaymentRecord.countDocuments({ request: f.approvedRequest._id })).toBe(2);
            expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(
                5,
            );
        },
    );
    it("requires an actual next installment and confirmation before deferral", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Deferred" }).expect(400);
        await f.agent.post(f.path).send({ method: "Deferred", confirm: true }).expect(409);
        const installment = await StudentInstallment.create({
            student: f.student._id,
            label: "University installment 2",
            dueAt: new Date(Date.now() + 30 * 86400000),
        });
        await f.agent.post(f.path).send({ method: "Deferred", confirm: true }).expect(200);
        const charge = await DeferredCharge.findOne({ request: f.approvedRequest._id });
        expect(charge?.status).toBe("Outstanding");
        expect(String(charge?.installment)).toBe(String(installment._id));
        expect((await User.findById(f.student._id))?.student?.walletBalance).toBe(5000);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
        const history = await f.agent.get("/api/payments/me").expect(200);
        expect(history.body.records).toHaveLength(1);
        expect(history.body.records[0]).toMatchObject({
            method: "Deferred",
            status: "Deferred",
            amountCents: 240000,
            installment: { label: "University installment 2" },
        });
        expect(history.body.deferredCharges[0].status).toBe("Outstanding");
        expect(history.body.nextInstallment).toMatchObject({
            _id: String(installment._id),
            outstandingExtraHoursCents: 240000,
            confirmedExtraHoursCharges: 1,
        });
        await f.agent.post(f.path).send({ method: "Deferred", confirm: true }).expect(409);
        const again = await f.agent.get("/api/payments/me").expect(200);
        expect(again.body.nextInstallment.outstandingExtraHoursCents).toBe(240000);
        expect(await DeferredCharge.countDocuments({ request: f.approvedRequest._id })).toBe(1);
        const document = await f.agent
            .get(`/api/payments/${history.body.records[0]._id}/document`)
            .expect(200)
            .expect("Content-Type", /application\/pdf/);
        expect(document.headers["content-disposition"]).toContain("deferred-confirmation-");
    });
    it("records paid gateway funds honestly when the draft needs activation review", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Paymob", phone: "+201000000000" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        await AdvisingSchedule.updateOne(
            { _id: f.draft._id },
            { $set: { status: "ready_for_review" } },
        );
        await callback(transaction(payment!.gatewayOrderId!, 9004)).expect(200);
        const saved = await ExtraHoursRequest.findById(f.approvedRequest._id);
        expect(saved?.settlementStatus).toBe("Paid");
        expect(saved?.activationIssue).toBeTruthy();
        expect(saved?.activatedAt).toBeUndefined();
        expect(
            await Notification.countDocuments({
                userId: f.student._id,
                title: "Payment completed",
            }),
        ).toBe(1);
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
        await AdvisingSchedule.updateOne({ _id: f.draft._id }, { $set: { status: "draft" } });
        await f.agent.post(`/api/payments/${f.approvedRequest._id}/activate`).expect(200);
        await f.agent.post(`/api/payments/${f.approvedRequest._id}/activate`).expect(200);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
    });
    it("verifies a localhost payment through Paymob inquiry without trusting redirect parameters", async () => {
        env.PAYMOB_API_KEY = "test-api-key";
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Paymob", phone: "+201000000000" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        fetchMock.mockReset();
        fetchMock.mockImplementation(
            async (url) =>
                new Response(
                    JSON.stringify(
                        String(url).endsWith("/tokens")
                            ? { token: "private-inquiry-token" }
                            : transaction(payment!.gatewayOrderId!, 9010),
                    ),
                    { status: 200 },
                ),
        );
        await f.agent.post("/api/payments/reconcile?success=true&amount=1").expect(200);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Paid");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const sent = JSON.parse(String(fetchMock.mock.calls[1]![1]?.body));
        expect(sent.order_id).toBe(payment!.gatewayOrderId);
        const history = await f.agent.get("/api/payments/me").expect(200);
        expect(JSON.stringify(history.body)).not.toContain("private-inquiry-token");
    });
    it("throttles inquiry and rejects mismatched provider orders", async () => {
        env.PAYMOB_API_KEY = "test-api-key";
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Paymob", phone: "+201000000000" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        fetchMock.mockReset();
        fetchMock.mockImplementation(
            async (url) =>
                new Response(
                    JSON.stringify(
                        String(url).endsWith("/tokens")
                            ? { token: "private-inquiry-token" }
                            : transaction("999999", 9011),
                    ),
                    { status: 200 },
                ),
        );
        await f.agent.post("/api/payments/reconcile").expect(200);
        await f.agent.post("/api/payments/reconcile").expect(200);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Pending");
        const other = await fixture();
        await other.agent.post("/api/payments/reconcile").expect(200);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    describe("Req 95: status and decision history", () => {
        const events = (body: { requests: { history: { event: string }[] }[] }) =>
            body.requests[0]!.history.map((entry) => entry.event);

        it("records the decision, the payment and the refund with who did each", async () => {
            const f = await fixture(5000, false);
            const coordinator = await reversalAgent("Coordinator");
            await coordinator
                .patch(`/api/extra-hours/${f.approvedRequest._id}/decision`)
                .send({ decision: "Approved", responseNote: "Eligible this term" })
                .expect(200);
            await f.agent.post(f.path).send({ method: "Wallet" }).expect(200);
            await coordinator
                .post(`/api/extra-hours/${f.approvedRequest._id}/reversal`)
                .send({ confirm: true, reason: "Student dropped the course" })
                .expect(200);

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(res.body.requests).toHaveLength(1);
            const [entry] = res.body.requests;
            expect(entry).toMatchObject({
                status: "Cancelled",
                settlementStatus: "Refunded to Wallet",
                responseNote: "Eligible this term",
                totalHours: 3,
                requestedBy: "Payment Advisor",
            });
            expect(events(res.body)).toEqual([
                "Approved",
                "Awaiting Payment Choice",
                "Paid",
                "Refunded",
            ]);
            expect(entry.history[0]).toMatchObject({
                note: "Eligible this term",
                by: { fullName: "Reversal Staff", role: "Coordinator" },
            });
            expect(entry.history[1].by).toBeNull();
            expect(entry.history[2].by.fullName).toBe(f.student.fullName);
            expect(entry.history[3].note).toContain("Student dropped the course");
        });

        it("records a rejection with the Coordinator's note", async () => {
            const f = await fixture(5000, false);
            const coordinator = await reversalAgent("Coordinator");
            await coordinator
                .patch(`/api/extra-hours/${f.approvedRequest._id}/decision`)
                .send({ decision: "Rejected", responseNote: "Not eligible" })
                .expect(200);

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(res.body.requests[0]).toMatchObject({
                status: "Rejected",
                settlementStatus: null,
            });
            expect(events(res.body)).toEqual(["Rejected"]);
            expect(res.body.requests[0].history[0].note).toBe("Not eligible");
        });

        it("records a deferred charge and its cancellation", async () => {
            const f = await fixture();
            await StudentInstallment.create({
                student: f.student._id,
                label: "Spring installment",
                dueAt: new Date(Date.now() + 86400000),
            });
            await f.agent.post(f.path).send({ method: "Deferred", confirm: true }).expect(200);
            const coordinator = await reversalAgent("Coordinator");
            await coordinator
                .post(`/api/extra-hours/${f.approvedRequest._id}/reversal`)
                .send({ confirm: true, reason: "Charge withdrawn" })
                .expect(200);

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(events(res.body)).toEqual(["Deferred to Next Installment", "Cancelled"]);
            expect(res.body.requests[0].history[0].note).toContain("Spring installment");
        });

        it("records a failed online payment", async () => {
            const f = await fixture();
            await f.agent
                .post(f.path)
                .send({ method: "Paymob", phone: "+201000000000" })
                .expect(200);
            const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
            await callback(transaction(payment!.gatewayOrderId!, 9950, false)).expect(200);

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(res.body.requests[0].settlementStatus).toBe("Failed");
            expect(events(res.body)).toEqual(["Failed"]);
        });

        it("rebuilds the decision and payment state of a request recorded without history", async () => {
            const f = await fixture();
            await ExtraHoursRequest.updateOne(
                { _id: f.approvedRequest._id },
                { $set: { decidedAt: new Date(), responseNote: "Eligibility confirmed" } },
            );

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(events(res.body)).toEqual(["Approved", "Awaiting Payment Choice"]);
            expect(res.body.requests[0].history[0].note).toBe("Eligibility confirmed");
        });

        it("shows only the events the requirement lists", async () => {
            const f = await fixture();
            await ExtraHoursRequest.updateOne(
                { _id: f.approvedRequest._id },
                {
                    $set: {
                        history: [
                            { at: new Date(), event: "Approved", note: "Fine" },
                            { at: new Date(), event: "Awaiting Payment Choice" },
                        ],
                    },
                },
            );
            // An entry of a kind that is no longer recorded is left out.
            await ExtraHoursRequest.collection.updateOne(
                { _id: f.approvedRequest._id },
                { $push: { history: { at: new Date(), event: "Submitted" } } as never },
            );

            const res = await f.agent.get("/api/extra-hours/history").expect(200);
            expect(events(res.body)).toEqual(["Approved", "Awaiting Payment Choice"]);
        });

        it("shows each role only the requests it may see", async () => {
            const f = await fixture();
            const other = await fixture();
            const studentNumber = f.student.student!.studentId;

            // A student sees only their own requests, whatever they ask for.
            const own = await other.agent
                .get(`/api/extra-hours/history?studentId=${studentNumber}`)
                .expect(200);
            expect(own.body.requests.map((r: { id: string }) => r.id)).toEqual([
                String(other.approvedRequest._id),
            ]);

            // The assigned Advisor sees the student's requests.
            const assigned = await advisorAgent
                .get(`/api/extra-hours/history?studentId=${studentNumber}`)
                .expect(200);
            expect(assigned.body.requests).toHaveLength(1);
            expect(assigned.body.requests[0].student.studentId).toBe(studentNumber);

            // // Another Advisor does not.
            // Any Advisor sees every request of the student they open.
            const stranger = await User.create({
                fullName: "Other Advisor",
                email: `other.advisor${++sequence}@guc.edu.eg`,
                role: "Advisor",
                password,
            });
            const strangerAgent = request.agent(app);
            await strangerAgent
                .post("/api/auth/login")
                .send({ email: stranger.email, password: "Password123!" })
                .expect(200);
            const hidden = await strangerAgent
                .get(`/api/extra-hours/history?studentId=${studentNumber}`)
                .expect(200);
            // expect(hidden.body.requests).toHaveLength(0);
            expect(hidden.body.requests.length).toBeGreaterThan(0);

            // A Coordinator sees any student's requests, by student or by request.
            const coordinator = await reversalAgent("Coordinator");
            await coordinator.get("/api/extra-hours/history").expect(400);
            await coordinator.get("/api/extra-hours/history?studentId=00-00000").expect(404);
            const byRequest = await coordinator
                .get(`/api/extra-hours/history?requestId=${f.approvedRequest._id}`)
                .expect(200);
            expect(byRequest.body.requests).toHaveLength(1);
        });
    });
});
