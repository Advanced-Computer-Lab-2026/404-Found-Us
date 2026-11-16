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
import type Stripe from "stripe";
import { getStripe } from "./stripe.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { settledExtraHours } from "./settledAllowance.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";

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
    // Stripe is never called over the network: Checkout creation and retrieval are stubbed,
    // and webhooks are signed with the same fixture secret the app verifies against.
    const WEBHOOK_SECRET = "whsec_fixture";
    let createMock: ReturnType<typeof vi.spyOn>;
    let retrieveMock: ReturnType<typeof vi.spyOn>;
    let expireMock: ReturnType<typeof vi.spyOn>;
    let stripeSessions = 0;

    beforeAll(async () => {
        env.STRIPE_SECRET_KEY = "sk_test_fixture";
        env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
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
                slots: [],
            });
    });
    beforeEach(() => {
        createMock?.mockRestore();
        retrieveMock?.mockRestore();
        expireMock?.mockRestore();
        createMock = vi
            .spyOn(getStripe().checkout.sessions, "create")
            .mockImplementation((async () => {
                const id = `cs_test_${++stripeSessions}`;
                return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
            }) as never);
        retrieveMock = vi.spyOn(getStripe().checkout.sessions, "retrieve");
        expireMock = vi.spyOn(getStripe().checkout.sessions, "expire");
    });
    afterAll(async () => {
        createMock?.mockRestore();
        retrieveMock?.mockRestore();
        expireMock?.mockRestore();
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
    function stripeSession(
        id: string,
        state: "paid" | "unpaid" | "expired",
        amount = 240000,
    ): Stripe.Checkout.Session {
        return {
            id,
            status: state === "expired" ? "expired" : "complete",
            payment_status: state === "paid" ? "paid" : "unpaid",
            payment_intent: `pi_${id}`,
            amount_total: amount,
        } as Stripe.Checkout.Session;
    }
    function signedWebhook(type: string, object: Stripe.Checkout.Session, secret = WEBHOOK_SECRET) {
        const payload = JSON.stringify({ id: `evt_${++stripeSessions}`, object: "event", type, data: { object } });
        const header = getStripe().webhooks.generateTestHeaderString({ payload, secret });
        return request(app)
            .post("/api/payments/webhook")
            .set("Content-Type", "application/json")
            .set("Stripe-Signature", header)
            .send(payload);
    }
    // Delivers the Stripe webhook for a verified outcome of the given Checkout Session.
    const settle = (sessionId: string, outcome: "Paid" | "Failed" | "Cancelled", amount = 240000) =>
        outcome === "Paid"
            ? signedWebhook("checkout.session.completed", stripeSession(sessionId, "paid", amount))
            : outcome === "Cancelled"
              ? signedWebhook("checkout.session.expired", stripeSession(sessionId, "expired", amount))
              : signedWebhook("checkout.session.async_payment_failed", stripeSession(sessionId, "unpaid", amount));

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
                slots: [],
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
        const requestStatus=await advisorAgent.get(`/api/extra-hours/draft-status/${f.student.student!.studentId}?termId=${term._id}`).expect(200);
        expect(requestStatus.body.request.courses).toEqual(expect.arrayContaining([expect.objectContaining({id:String(extra._id),category:"core"}),expect.objectContaining({id:String(german._id),category:"humanities"})]));
        const reviewPath = `/api/advising-schedules/${f.student.student!.studentId}`;
        const pendingValidation = await advisorAgent.post(`${reviewPath}/validate`)
            .send({termId:String(term._id)}).expect(200);
        expect(pendingValidation.body.valid).toBe(false);
        expect(pendingValidation.body.issues).toEqual(expect.arrayContaining([
            expect.objectContaining({code:"COURSE_PLAN_INVALID",severity:"blocking"}),
        ]));
        await advisorAgent.patch(`${reviewPath}/ready-for-review`)
            .send({termId:String(term._id)}).expect(409);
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
        const offering = await CourseOffering.findOne({course:extra._id,term:term._id});
        offering!.slots.push({id:new mongoose.Types.ObjectId(),type:"Lecture",groupNumber:"1",day:"Sunday",startTime:"10:00",endTime:"11:30",room:"TEST",maxCapacity:1,assignedCount:0});
        await offering!.save();
        const slot = offering!.slots[0]!;
        await advisorAgent.post(`${reviewPath}/slots`).send({termId:String(term._id),courseId:String(extra._id),offeringId:String(offering!._id),slotId:String(slot.id)}).expect(201);
        const readyValidation = await advisorAgent.post(`${reviewPath}/validate`)
            .send({termId:String(term._id)}).expect(200);
        expect(readyValidation.body).toMatchObject({valid:true,issues:[]});
        await advisorAgent.patch(`${reviewPath}/ready-for-review`)
            .send({termId:String(term._id)}).expect(200);
        const visible = await StudentSchedule.findOne({studentId:f.student._id,termId:term._id});
        expect(visible!.registeredCourses.map(c=>c.courseCode)).toContain(project.courseCode);
        expect(visible!.requiredSessions.some(c=>c.courseCode===project.courseCode)).toBe(false);
        expect(visible!.meetings).toHaveLength(1);
        // This student's own reservation occupies the last seat and remains valid.
        await f.agent.post("/api/schedules/me/accept").expect(200);
        await CourseOffering.updateOne({_id:offering!._id},{$set:{slots:[]}});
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
    it.each(["Wallet", "Stripe"] as const)(
        "refunds %s payments to the wallet exactly once, revoking draft and weekly additions",
        async (method) => {
            const f = await fixture();
            await f.agent
                .post(f.path)
                .send({ method })
                .expect(200);
            const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
            if (method === "Stripe") await settle(payment!.gatewayOrderId!, "Paid").expect(200);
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
            if (method === "Stripe") await settle(payment!.gatewayOrderId!, "Paid").expect(200);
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
            .send({ method: "Stripe" })
            .expect(200);
        const pending = await PaymentRecord.findOne({ request: other.approvedRequest._id });
        await other.agent.get(`/api/payments/${pending!._id}/document`).expect(409);
        await settle(pending!.gatewayOrderId!, "Failed").expect(200);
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
    it("starts sandbox checkout using the server amount and does not activate before a verified webhook", async () => {
        const f = await fixture();
        const response = await f.agent
            .post(f.path)
            .send({ method: "Stripe", amount: 1 })
            .expect(200);
        expect(response.body.checkoutUrl).toContain("https://checkout.stripe.com/");
        const sent = createMock.mock.calls[0]![0] as Stripe.Checkout.SessionCreateParams;
        expect(sent.line_items![0]!.price_data!.unit_amount).toBe(240000);
        expect(sent.line_items![0]!.price_data!.currency).toBe("egp");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(4);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        const orderId = payment!.gatewayOrderId!;
        await request(app)
            .post("/api/payments/webhook")
            .set("Content-Type", "application/json")
            .set("Stripe-Signature", "t=1,v1=bad")
            .send("{}")
            .expect(400);
        await signedWebhook(
            "checkout.session.completed",
            stripeSession(orderId, "paid"),
            "whsec_wrong",
        ).expect(400);
        await settle(orderId, "Paid", 1).expect(400);
        await signedWebhook("checkout.session.completed", stripeSession(orderId, "unpaid")).expect(200);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Pending");
        await settle(orderId, "Paid").expect(200);
        await settle(orderId, "Paid").expect(200);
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
                .send({ method: "Stripe" })
                .expect(200);
            const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
            await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
            await settle(payment!.gatewayOrderId!, outcome).expect(200);
            expect((await PaymentRecord.findById(payment!._id))?.status).toBe(outcome);
            expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(
                4,
            );
            await f.agent
                .post(f.path)
                .send({ method: "Stripe" })
                .expect(200);
            expect(createMock).toHaveBeenCalledTimes(2);
            const retry = await PaymentRecord.findOne({
                request: f.approvedRequest._id,
                active: true,
            });
            expect(retry!.gatewayOrderId).not.toBe(payment!.gatewayOrderId);
            await settle(retry!.gatewayOrderId!, "Paid").expect(200);
            expect(
                (await ExtraHoursRequest.findById(f.approvedRequest._id))?.settlementStatus,
            ).toBe("Paid");
            expect(await PaymentRecord.countDocuments({ request: f.approvedRequest._id })).toBe(2);
            expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(
                5,
            );
        },
    );
    it("cancels an abandoned checkout on the Stripe cancel return so the request can be paid again", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        const sent = createMock.mock.calls[0]![0] as Stripe.Checkout.SessionCreateParams;
        expect(sent.cancel_url).toContain("paymentReturn=cancelled");
        expect(sent.success_url).not.toBe(sent.cancel_url);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        expireMock.mockResolvedValue(stripeSession(payment!.gatewayOrderId!, "expired") as never);
        await request(app).post("/api/payments/cancel-pending").expect(401);
        const other = await fixture();
        expect((await other.agent.post("/api/payments/cancel-pending").expect(200)).body).toEqual({
            cancelled: false,
        });
        const response = await f.agent.post("/api/payments/cancel-pending").expect(200);
        expect(response.body).toMatchObject({ cancelled: true, paid: false });
        expect(expireMock).toHaveBeenCalledWith(payment!.gatewayOrderId);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Cancelled");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(4);
        // The late expired webhook is a no-op, and the request is payable again.
        await settle(payment!.gatewayOrderId!, "Cancelled").expect(200);
        expect(await PaymentCallbackEvent.countDocuments({ payment: payment!._id })).toBe(1);
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        expect(createMock).toHaveBeenCalledTimes(2);
    });
    it("settles as paid, not cancelled, when the checkout was paid before the cancel return", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        expireMock.mockRejectedValue(new Error("This Checkout Session is already complete"));
        retrieveMock.mockResolvedValue(stripeSession(payment!.gatewayOrderId!, "paid") as never);
        const response = await f.agent.post("/api/payments/cancel-pending").expect(200);
        expect(response.body).toMatchObject({ cancelled: false, paid: true });
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Paid");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
    });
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
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        await AdvisingSchedule.updateOne(
            { _id: f.draft._id },
            { $set: { status: "ready_for_review" } },
        );
        await settle(payment!.gatewayOrderId!, "Paid").expect(200);
        const saved = await ExtraHoursRequest.findById(f.approvedRequest._id);
        expect(saved?.settlementStatus).toBe("Paid");
        expect(saved?.activationIssue).toBeTruthy();
        expect(saved?.activatedAt).toBeUndefined();
        await f.agent.post(f.path).send({ method: "Wallet" }).expect(409);
        await AdvisingSchedule.updateOne({ _id: f.draft._id }, { $set: { status: "draft" } });
        await f.agent.post(`/api/payments/${f.approvedRequest._id}/activate`).expect(200);
        await f.agent.post(`/api/payments/${f.approvedRequest._id}/activate`).expect(200);
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
    });
    it("verifies a payment through Stripe retrieval without trusting redirect parameters", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        retrieveMock.mockResolvedValue(stripeSession(payment!.gatewayOrderId!, "paid") as never);
        await f.agent.post("/api/payments/reconcile?success=true&amount=1").expect(200);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Paid");
        expect((await AdvisingSchedule.findById(f.draft._id))?.additionalCourses).toHaveLength(5);
        expect(retrieveMock).toHaveBeenCalledTimes(1);
        expect(retrieveMock).toHaveBeenCalledWith(payment!.gatewayOrderId);
    });
    it("throttles Stripe retrieval and leaves unconfirmed sessions pending", async () => {
        const f = await fixture();
        await f.agent.post(f.path).send({ method: "Stripe" }).expect(200);
        const payment = await PaymentRecord.findOne({ request: f.approvedRequest._id });
        retrieveMock.mockResolvedValue({
            id: payment!.gatewayOrderId!,
            status: "open",
            payment_status: "unpaid",
        } as never);
        await f.agent.post("/api/payments/reconcile").expect(200);
        await f.agent.post("/api/payments/reconcile").expect(200);
        expect(retrieveMock).toHaveBeenCalledTimes(1);
        expect((await PaymentRecord.findById(payment!._id))?.status).toBe("Pending");
        const other = await fixture();
        await other.agent.post("/api/payments/reconcile").expect(200);
        expect(retrieveMock).toHaveBeenCalledTimes(1);
    });
});
