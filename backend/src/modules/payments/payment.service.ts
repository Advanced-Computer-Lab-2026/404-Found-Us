import mongoose, { type ClientSession } from "mongoose";
import { randomUUID } from "node:crypto";
import ExtraHoursRequest from "../advising_requests/ExtraHoursRequest.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import { Course } from "../courses/Course.js";
import { AcademicRecord } from "../records/AcademicRecord.js";
import { AcademicTerm } from "../terms/AcademicTerm.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { User } from "../users/User.js";
import { WalletTransaction } from "../wallet/WalletTransaction.js";
import { historyEntry } from "../advising_requests/extraHoursHistory.js";
import { formatEgp, notify, notifyCoordinators, studentLabel } from "../notifications/notify.js";
import {
    DeferredCharge,
    PaymentRecord,
    StudentInstallment,
    PaymentCallbackEvent,
} from "./PaymentRecord.js";
import { createPaymobCheckout, PaymobCreationError, paymobConfigured } from "./paymob.js";
import { checkExtraHours, priceLine } from "../advising_requests/extraHours.helpers.js";
import { validateBachelorCourses } from "../advising_schedule/bachelorRules.js";
import { calculate } from "../advisors/Calculations.js";
import {
    validateNormalBachelorRequest,
    applyNormalBachelor,
} from "../scheduleTemplates/normalBachelor.js";
import { isOfferingEligible } from "../offerings/offeringEligibility.js";

export class PaymentError extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}
type RequestDocument = InstanceType<typeof ExtraHoursRequest>;

function cents(amount: number) {
    const value = Math.round(amount * 100);
    if (!Number.isSafeInteger(value) || value <= 0 || Math.abs(value / 100 - amount) > 0.00001)
        throw new PaymentError(409, "The approved amount is invalid");
    return value;
}

async function requestForPayment(requestId: string, studentId: string, session: ClientSession) {
    if (!mongoose.isValidObjectId(requestId)) throw new PaymentError(400, "Invalid request ID");
    const request = await ExtraHoursRequest.findOne({
        _id: requestId,
        student: studentId,
        status: "Approved",
    }).session(session);
    if (!request) throw new PaymentError(404, "Approved extra-hours request not found");
    if (
        request.activatedAt ||
        ["Paid", "Deferred to Next Installment"].includes(request.settlementStatus ?? "")
    )
        throw new PaymentError(409, "This request is already settled");
    return request;
}

async function prepareActivation(request: RequestDocument, session: ClientSession) {
    const student = await User.findById(request.student).session(session);
    if (request.normalScheduleTemplate) {
        const { student: normalStudent, quote } = await validateNormalBachelorRequest(
            request,
            session,
        );
        return async () => {
            await applyNormalBachelor(normalStudent, quote, session);
            request.activatedAt = new Date();
            request.activationIssue = undefined;
        };
    }
    if (student?.role === "Normal Student")
        throw new PaymentError(
            403,
            "Normal students may settle only their bachelor standard-schedule course charges",
        );
    const draft = await AdvisingSchedule.findOne({
        studentId: request.student,
        termId: request.term,
        status: "draft",
    }).session(session);
    const term = await AcademicTerm.findById(request.term).session(session);
    if (!student?.student || !draft || !term?.isActive)
        throw new PaymentError(
            409,
            "An editable draft in the active academic term is required for settlement",
        );
    if (
        student.student.gpa === undefined ||
        !Number.isFinite(student.student.gpa) ||
        student.student.academicStanding === "Probation"
    )
        throw new PaymentError(409, "This student is not eligible for extra hours");
    const courses = await Course.find({
        _id: { $in: request.courses.map((line) => line.course) },
    }).session(session);
    if (courses.length !== request.courses.length)
        throw new PaymentError(
            409,
            "Approved course data has changed. Ask the advisor to review the request",
        );
    const selected = [
        ...draft.mandatoryCourses,
        ...draft.additionalCourses,
        ...(draft.bachelorProject ? [draft.bachelorProject] : []),
    ];
    if (
        request.courses.some((line) =>
            selected.some((c) => String(c.course) === String(line.course)),
        )
    )
        throw new PaymentError(
            409,
            "An approved course is already selected. Ask the advisor to review this request",
        );
    const currentHours = selected.reduce((sum, c) => sum + c.creditHours, 0);
    const newHours = courses.reduce((sum, c) => sum + c.creditHours, 0);
    const bachelor = request.purpose === "Bachelor Accompanying Courses";
    if (bachelor) {
        if (!draft.bachelorProject)
            throw new PaymentError(409, "The approved bachelor project is no longer selected");
        const eligibility = await calculate(student._id, student.student);
        if (!eligibility.bachelorProjectEligibility.eligible)
            throw new PaymentError(409, eligibility.bachelorProjectEligibility.reason);
        const existing = await Course.find({
            _id: {
                $in: [...draft.mandatoryCourses, ...draft.additionalCourses].map((c) => c.course),
            },
        }).session(session);
        try {
            validateBachelorCourses([...existing, ...courses], draft.bachelorProject.creditHours);
        } catch (error) {
            throw new PaymentError(409, (error as Error).message);
        }
    }
    const check = bachelor
        ? { ok: currentHours + newHours <= 34, total: currentHours + newHours, allowance: 0 }
        : checkExtraHours({
              semester: student.student.currentSemester,
              isProbation: student.student.gpa >= 3.7,
              graduatingWithinYear: request.eligibilityChecks?.graduatingWithinYear === true,
              currentHours,
              extraHours: newHours,
          });
    if (!check.ok || check.total !== request.eligibilityChecks?.totalAfterRequest)
        throw new PaymentError(
            409,
            "The draft no longer matches the approved request. Ask the advisor to review it before paying",
        );
    const extra = bachelor ? newHours : Math.max(0, check.total - check.allowance);
    const sumHours = request.courses.reduce((sum, c) => sum + c.hours, 0);
    const sumCost = request.courses.reduce((sum, c) => sum + c.subtotal, 0);
    if (
        !request.eligibilityChecks?.passed ||
        extra !== request.totalHours ||
        sumHours !== extra ||
        cents(sumCost) !== cents(request.totalCost) ||
        request.courses.some(
            (line) =>
                !Number.isInteger(line.hours) ||
                line.hours <= 0 ||
                priceLine(line.hours, line.isRepeated).subtotal !== line.subtotal ||
                priceLine(line.hours, line.isRepeated).pricePerHour !== line.pricePerHour,
        )
    )
        throw new PaymentError(409, "The approved pricing is invalid");
    const records = await AcademicRecord.find({
        student: student._id,
        course: { $in: courses.map((c) => c._id) },
    }).session(session);
    const offerings = await CourseOffering.find({
        term: request.term,
        course: { $in: courses.map((c) => c._id) },
        isPublished: true,
    }).session(session);
    const completedRecords = await AcademicRecord.find({
        student: student._id,
        status: "completed",
    }).session(session);
    const completedCourses = await Course.find({
        _id: { $in: completedRecords.map((r) => r.course) },
    })
        .select("courseCode")
        .session(session);
    const completedCodes = new Set(completedCourses.map((c) => c.courseCode));
    // Verify each approved line against course credits and academic history,
    // even when mismatched lines happen to preserve the overall totals.
    let remainingAllowance = bachelor ? 0 : Math.max(0, check.allowance - currentHours);
    for (const line of request.courses) {
        const course = courses.find((c) => String(c._id) === String(line.course))!;
        const hours = Math.max(0, course.creditHours - remainingAllowance);
        remainingAllowance = Math.max(0, remainingAllowance - course.creditHours);
        const isRepeated = records.some(
            (r) => String(r.course) === String(line.course) && r.status === "failed",
        );
        if (line.hours !== hours || line.isRepeated !== isRepeated)
            throw new PaymentError(409, "The approved itemized pricing no longer matches the courses");
    }
    for (const course of courses) {
        if (
            records.some(
                (r) =>
                    String(r.course) === String(course._id) &&
                    ["completed", "current"].includes(r.status),
            ) ||
            !course.prerequisites.every((code) => completedCodes.has(code))
        )
            throw new PaymentError(
                409,
                "The approved course is no longer eligible for this student",
            );
        const isMandatory = records.some(
            (record) =>
                String(record.course) === String(course._id) &&
                ["failed", "unattended"].includes(record.status),
        );
        if (
            course.offeringSeason !== term.season ||
            !offerings.some(
                (o) =>
                    String(o.course) === String(course._id) &&
                    (isMandatory ||
                        isOfferingEligible(
                            o.eligibleGroups,
                            student.student!.major,
                            student.student!.currentSemester,
                        )),
            )
        )
            throw new PaymentError(
                409,
                "The approved offering is no longer available for this student and term",
            );
    }
    return async () => {
        for (const course of courses) {
            const base = {
                course: course._id,
                courseCode: course.courseCode,
                courseName: course.courseName,
                creditHours: course.creditHours,
                addedBy: request.advisor,
                addedAt: new Date(),
            };
            const reason = records.some(
                (r) => String(r.course) === String(course._id) && r.status === "failed",
            )
                ? "failed"
                : records.some(
                        (r) => String(r.course) === String(course._id) && r.status === "unattended",
                    )
                  ? "unattended"
                  : null;
            if (reason) draft.mandatoryCourses.push({ ...base, mandatoryReason: reason });
            else draft.additionalCourses.push(base);
        }
        draft.lastEditedBy = request.advisor;
        await draft.save({ session });
        request.activatedAt = new Date();
        request.activationIssue = undefined;
    };
}

export async function settleWithoutGateway(
    requestId: string,
    studentId: string,
    method: "Wallet" | "Deferred",
) {
    const payment = await mongoose.connection.transaction(async (session) => {
        const request = await requestForPayment(requestId, studentId, session);
        if (
            request.paymentId &&
            (await PaymentRecord.exists({ _id: request.paymentId, active: true }).session(session))
        )
            throw new PaymentError(
                409,
                "A payment is already in progress. Refresh its status before choosing another method",
            );
        const activate = await prepareActivation(request, session);
        const amountCents = cents(request.totalCost);
        const installment =
            method === "Deferred"
                ? await StudentInstallment.findOne({
                      student: studentId,
                      status: "Unpaid",
                      dueAt: { $gt: new Date() },
                  })
                      .sort({ dueAt: 1 })
                      .session(session)
                : null;
        if (method === "Deferred" && !installment)
            throw new PaymentError(
                409,
                "No upcoming university installment is configured for this student",
            );
        const [payment] = await PaymentRecord.create(
            [
                {
                    student: studentId,
                    request: request._id,
                    method,
                    status: method === "Wallet" ? "Paid" : "Deferred",
                    amountCents,
                    reference: `EH-${randomUUID()}`,
                    installment: installment?._id,
                    settledAt: new Date(),
                },
            ],
            { session },
        );
        if (method === "Wallet") {
            const owner = await User.findOneAndUpdate(
                { _id: studentId, "student.walletBalance": { $gte: amountCents / 100 } },
                { $inc: { "student.walletBalance": -amountCents / 100 } },
                { returnDocument: "after", session },
            );
            if (!owner?.student)
                throw new PaymentError(
                    409,
                    "Insufficient wallet balance. Choose Paymob or an available installment instead",
                );
            await WalletTransaction.create(
                [
                    {
                        userId: studentId,
                        source: "payment",
                        amount: amountCents / 100,
                        reference: payment!.reference,
                        referenceKind: "payment",
                        requestId: request._id,
                        paymentId: payment!._id,
                        balanceAfter: owner.student.walletBalance,
                    },
                ],
                { session },
            );
        } else {
            await DeferredCharge.create(
                [
                    {
                        student: studentId,
                        request: request._id,
                        payment: payment!._id,
                        installment: installment!._id,
                        amountCents,
                    },
                ],
                { session },
            );
        }
        await activate();
        request.paymentId = payment!._id;
        request.settlementOption = method === "Deferred" ? "Next Installment" : "Pay Now";
        request.settlementStatus = method === "Deferred" ? "Deferred to Next Installment" : "Paid";
        request.history.push(
            method === "Deferred"
                ? historyEntry(
                      "Deferred to Next Installment",
                      studentId,
                      `${formatEgp(amountCents)} added to the installment "${installment!.label}".`,
                  )
                : historyEntry("Paid", studentId, `${formatEgp(amountCents)} paid from the wallet.`),
        );
        await request.save({ session });
        return payment!;
    });

    // Req 117: the student hears about the payment or the deferred charge.
    const amount = formatEgp(payment.amountCents);
    await notify(studentId, {
        type: "PAYMENT",
        title: method === "Wallet" ? "Payment completed" : "Charge deferred to next installment",
        body:
            method === "Wallet"
                ? `${amount} was paid from your wallet for your extra-hours request. The approved courses are now active.`
                : `${amount} for your extra-hours request was added to your next university installment. The approved courses are now active.`,
        link: { kind: "payment", id: payment._id.toString() },
        event: `payment-settled:${payment._id.toString()}`,
    });
    return payment;
}

export async function retryPaidActivation(requestId: string, studentId: string) {
    if (!mongoose.isValidObjectId(requestId)) throw new PaymentError(400, "Invalid request ID");
    return mongoose.connection.transaction(async (session) => {
        const request = await ExtraHoursRequest.findOne({
            _id: requestId,
            student: studentId,
            status: "Approved",
            settlementStatus: "Paid",
        }).session(session);
        if (!request) throw new PaymentError(404, "Paid request not found");
        if (request.activatedAt) return;
        const activate = await prepareActivation(request, session);
        await activate();
        await request.save({ session });
    });
}

export async function startGatewayPayment(requestId: string, studentId: string, phone: string) {
    if (!paymobConfigured())
        throw new PaymentError(503, "Paymob sandbox checkout is not configured yet");
    const attempt = await mongoose.connection.transaction(async (session) => {
        const request = await requestForPayment(requestId, studentId, session);
        const existing = await PaymentRecord.findOne({ request: request._id, active: true })
            .select("+checkoutUrl")
            .session(session);
        if (existing) {
            if (existing.method === "Paymob" && existing.checkoutUrl) return existing;
            throw new PaymentError(
                409,
                "The gateway is still confirming this attempt. Refresh payment status before retrying",
            );
        }
        await prepareActivation(request, session);
        const [payment] = await PaymentRecord.create(
            [
                {
                    student: studentId,
                    request: request._id,
                    method: "Paymob",
                    status: "Pending",
                    amountCents: cents(request.totalCost),
                    reference: `EH-${randomUUID()}`,
                },
            ],
            { session },
        );
        request.paymentId = payment!._id;
        request.settlementOption = "Pay Now";
        request.settlementStatus = "Pending";
        await request.save({ session });
        return payment!;
    });
    if (attempt.checkoutUrl) {
        return attempt.checkoutUrl;
    }
    const student = await User.findById(studentId);
    try {
        const checkout = await createPaymobCheckout({
            reference: attempt.reference,
            amountCents: attempt.amountCents,
            fullName: student!.fullName,
            email: student!.email,
            phone,
        });
        await PaymentRecord.updateOne(
            { _id: attempt._id, status: "Pending" },
            { $set: { gatewayOrderId: checkout.orderId, checkoutUrl: checkout.checkoutUrl } },
        );
        return checkout.checkoutUrl;
    } catch (error) {
        if (error instanceof PaymobCreationError && error.definitive) {
            await mongoose.connection.transaction(async (session) => {
                await PaymentRecord.updateOne(
                    { _id: attempt._id, status: "Pending" },
                    { $set: { status: "Failed", active: false } },
                    { session },
                );
                await ExtraHoursRequest.updateOne(
                    { _id: attempt.request, paymentId: attempt._id },
                    {
                        $set: { settlementStatus: "Failed" },
                        $push: {
                            history: historyEntry(
                                "Failed",
                                null,
                                "The payment gateway refused to open a checkout. No money was taken.",
                            ),
                        },
                    },
                    { session },
                );
            });
            await notifyPaymentOutcome(attempt, "Failed");
        }
        throw new PaymentError(
            502,
            "Paymob did not confirm checkout creation. Refresh your payment history before retrying",
        );
    }
}

type PaymentDocument = InstanceType<typeof PaymentRecord>;

// Req 117: the student hears how an online payment attempt ended.
async function notifyPaymentOutcome(
    payment: PaymentDocument,
    outcome: "Paid" | "Failed" | "Cancelled",
): Promise<void> {
    const amount = formatEgp(payment.amountCents);
    const messages = {
        Paid: {
            title: "Payment completed",
            body: `Your online payment of ${amount} for your extra-hours request was received.`,
        },
        Failed: {
            title: "Payment failed",
            body: `Your online payment of ${amount} for your extra-hours request failed. No money was taken; you can try again or choose another method.`,
        },
        Cancelled: {
            title: "Payment cancelled",
            body: `Your online payment of ${amount} for your extra-hours request was cancelled. No money was taken; you can try again or choose another method.`,
        },
    };
    await notify(payment.student, {
        type: "PAYMENT",
        ...messages[outcome],
        link: { kind: "payment", id: payment._id.toString() },
        event: `payment-${outcome.toLowerCase()}:${payment._id.toString()}`,
    });
}

// A payment that arrived for a superseded attempt can only be put right by a
// Coordinator (Req 120: a financial reversal that requires action).
async function notifyPaymentNeedsReview(payment: PaymentDocument): Promise<void> {
    const amount = formatEgp(payment.amountCents);
    await notify(payment.student, {
        type: "PAYMENT",
        title: "Payment needs review",
        body: `Your online payment of ${amount} arrived for an attempt that was already replaced. Do not pay again; a coordinator will reconcile it.`,
        link: { kind: "payment", id: payment._id.toString() },
        event: `payment-review:${payment._id.toString()}`,
    });
    await notifyCoordinators({
        type: "PAYMENT",
        title: "Payment needs a financial reversal",
        body: `${await studentLabel(payment.student)} paid ${amount} for a superseded extra-hours payment attempt. Review the financial record and reverse or reconcile it.`,
        link: { kind: "payment", id: payment._id.toString() },
        event: `payment-review:${payment._id.toString()}`,
    });
}

export async function finishGatewayPayment(
    orderId: string,
    transactionId: string,
    amountCents: number,
    outcome: "Paid" | "Failed" | "Cancelled",
) {
    try {
        const result = await mongoose.connection.transaction(async (session) => {
            const payment = await PaymentRecord.findOne({
                gatewayOrderId: orderId,
                method: "Paymob",
            }).session(session);
            if (!payment)
                throw new PaymentError(
                    409,
                    "The gateway order is not linked yet. Retry the callback",
                );
            if (payment.amountCents !== amountCents)
                throw new PaymentError(400, "Payment amount mismatch");
            if (payment.status === "Paid") return;
            if (await PaymentCallbackEvent.exists({ transactionId }).session(session)) return;
            if (payment.status !== "Pending" && outcome !== "Paid") return;
            const request = await ExtraHoursRequest.findOne({
                _id: payment.request,
                status: "Approved",
                paymentId: payment._id,
            }).session(session);
            if (!request || payment.status !== "Pending") {
                if (outcome !== "Paid") return;
                await PaymentCallbackEvent.create(
                    [{ transactionId, payment: payment._id, status: outcome }],
                    { session },
                );
                payment.status = "Paid";
                payment.active = false;
                payment.gatewayTransactionId = transactionId;
                payment.settledAt = new Date();
                payment.reviewIssue =
                    "A payment arrived for a superseded attempt. Contact the coordinator for reconciliation; do not pay again.";
                await payment.save({ session });
                return { payment, needsReview: true };
            }
            if (outcome === "Paid") {
                try {
                    const activate = await prepareActivation(request, session);
                    await activate();
                } catch (error) {
                    if (!(error instanceof PaymentError)) throw error;
                    request.activationIssue = error.message;
                }
            }
            await PaymentCallbackEvent.create(
                [{ transactionId, payment: payment._id, status: outcome }],
                { session },
            );
            payment.status = outcome;
            payment.active = outcome === "Paid";
            payment.gatewayTransactionId = transactionId;
            payment.settledAt = new Date();
            request.settlementStatus = outcome;
            request.history.push(
                historyEntry(
                    outcome,
                    payment.student,
                    outcome === "Paid"
                        ? `${formatEgp(payment.amountCents)} paid online.${request.activationIssue ? ` Activation needs review: ${request.activationIssue}` : ""}`
                        : `The online payment ${outcome === "Failed" ? "failed" : "was cancelled"}. No money was taken.`,
                ),
            );
            await payment.save({ session });
            await request.save({ session });
            return { payment, needsReview: false };
        });

        // Notifications go out only after the transaction has committed.
        if (result?.needsReview) await notifyPaymentNeedsReview(result.payment);
        else if (result) await notifyPaymentOutcome(result.payment, outcome);
    } catch (error) {
        if (
            error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === 11000 &&
            "keyPattern" in error &&
            (error.keyPattern as Record<string, unknown>)?.transactionId
        )
            return;
        throw error;
    }
}
