/**
 * TEST ONLY: five advising students for the wallet / payments screens.
 * Create-only: an account that already exists is skipped entirely, and nothing
 * existing is updated or deleted. Every record goes through the app's models.
 *
 *   npx tsx --env-file-if-exists=.env src/seed/seedWalletPaymentFixtures.ts
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { Course } from "../modules/courses/Course.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import {
    DeferredCharge,
    PaymentRecord,
    StudentInstallment,
} from "../modules/payments/PaymentRecord.js";
import { WalletTransaction } from "../modules/wallet/WalletTransaction.js";
import { historyEntry } from "../modules/advising_requests/extraHoursHistory.js";

if (env.NODE_ENV === "production") throw new Error("Wallet/payment fixtures are development-only");

const PRICE_PER_HOUR = 800;
const DAY = 86_400_000;

await mongoose.connect(env.MONGODB_URI);
try {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("An active term is required");
    const advisor = await User.findOne({ role: "Advisor", isActive: true });
    if (!advisor) throw new Error("An active advisor is required");
    const [cs, dmet] = await Promise.all([
        Course.findOne({ courseCode: "CSEN 401" }),
        Course.findOne({ courseCode: "DMET 501" }),
    ]);
    if (!cs || !dmet) throw new Error("CSEN 401 and DMET 501 are required");
    const password = await hashSecret("Password123!");

    // One 4-hour course line, priced like the existing requests.
    const line = (course: typeof cs) => {
        const hours = 4;
        return [
            {
                course: course._id,
                hours,
                isRepeated: false,
                pricePerHour: PRICE_PER_HOUR,
                subtotal: hours * PRICE_PER_HOUR,
            },
        ];
    };
    const COST = 4 * PRICE_PER_HOUR; // 3,200 EGP
    const checks = { allowance: 24, totalAfterRequest: 28, graduatingWithinYear: true, passed: true };

    async function createStudent(
        email: string,
        fullName: string,
        studentId: string,
        walletBalance: number,
        extra: Record<string, unknown> = {},
    ) {
        if (await User.exists({ email })) {
            console.log(`skip (exists): ${email}`);
            return null;
        }
        return User.create({
            email,
            password,
            fullName,
            role: "Advising Student",
            isActive: true,
            student: {
                studentId,
                studentType: "Advising",
                major: "CS",
                currentSemester: 7,
                gpa: 2.5,
                academicStanding: "Good Academic Standing",
                assignedAdvisorId: advisor!._id,
                walletBalance,
                workflow: { status: "Draft", termId: term!._id },
                ...extra,
            },
        });
    }

    const approvedRequest = (studentId: mongoose.Types.ObjectId, course: typeof cs, at: Date) => ({
        student: studentId,
        advisor: advisor._id,
        term: term._id,
        courses: line(course),
        totalHours: 4,
        totalCost: COST,
        eligibilityChecks: checks,
        status: "Approved",
        responseNote: "TEST ONLY: wallet/payment fixture",
        decidedAt: at,
        settlementStatus: "Awaiting Payment Choice",
        history: [
            { ...historyEntry("Approved", advisor._id, "TEST ONLY: wallet/payment fixture"), at },
            { ...historyEntry("Awaiting Payment Choice"), at },
        ],
    });

    // 1. advising-slots-fixture: paid, cancelled-and-refunded, two withdrawn. Wallet ends at 800.
    {
        const student = await createStudent(
            "advising-slots-fixture@student.guc.edu.eg",
            "TEST ONLY: Advising Slots Fixture",
            "61-70001",
            800,
        );
        if (student) {
            const t0 = new Date(Date.now() - 20 * DAY);
            const t1 = new Date(Date.now() - 10 * DAY);
            // Paid by card, then cancelled and refunded to the wallet: 800 -> 4,000.
            const refunded = await new ExtraHoursRequest(approvedRequest(student._id, dmet, t0)).save();
            const cardPayment = await PaymentRecord.create({
                student: student._id,
                request: refunded._id,
                method: "Paymob",
                status: "Paid",
                amountCents: COST * 100,
                active: false,
                reference: `TEST-paid-card-${student._id}`,
                settledAt: t0,
                reversal: {
                    kind: "Wallet Refund",
                    amountCents: COST * 100,
                    reason: "TEST ONLY: cancelled after payment",
                    actor: advisor._id,
                    reversedAt: new Date(t0.getTime() + 2 * DAY),
                },
            });
            refunded.paymentId = cardPayment._id;
            refunded.status = "Cancelled";
            refunded.settlementOption = "Pay Now";
            refunded.settlementStatus = "Refunded to Wallet";
            refunded.history.push(
                historyEntry("Paid", student._id, "3,200 EGP paid by card."),
                historyEntry("Refunded", advisor._id, "Request cancelled and 3,200 EGP refunded to the wallet."),
            );
            await refunded.save();
            await WalletTransaction.create({
                userId: student._id,
                source: "refund",
                amount: COST,
                occurredAt: new Date(t0.getTime() + 2 * DAY),
                reference: `REV-${cardPayment._id}`,
                referenceKind: "payment",
                requestId: refunded._id,
                paymentId: cardPayment._id,
                balanceAfter: 800 + COST,
            });

            // Paid from the wallet: 4,000 -> 800.
            const paid = await new ExtraHoursRequest(approvedRequest(student._id, cs, t1)).save();
            const walletPayment = await PaymentRecord.create({
                student: student._id,
                request: paid._id,
                method: "Wallet",
                status: "Paid",
                amountCents: COST * 100,
                reference: `TEST-paid-wallet-${student._id}`,
                settledAt: t1,
            });
            paid.paymentId = walletPayment._id;
            paid.settlementOption = "Pay Now";
            paid.settlementStatus = "Paid";
            paid.history.push(historyEntry("Paid", student._id, "3,200 EGP paid from the wallet."));
            await paid.save();
            await WalletTransaction.create({
                userId: student._id,
                source: "payment",
                amount: COST,
                occurredAt: t1,
                reference: walletPayment.reference,
                referenceKind: "payment",
                requestId: paid._id,
                paymentId: walletPayment._id,
                balanceAfter: 800,
            });

            // Two withdrawn requests.
            for (const [index, course] of [cs, dmet].entries()) {
                const at = new Date(Date.now() - (30 - index) * DAY);
                await ExtraHoursRequest.create({
                    student: student._id,
                    advisor: advisor._id,
                    term: term._id,
                    courses: line(course),
                    totalHours: 4,
                    totalCost: COST,
                    eligibilityChecks: checks,
                    status: "Withdrawn",
                    withdrawnAt: at,
                    withdrawnBy: student._id,
                });
            }
            console.log(`created: ${student.email} (61-70001)`);
        }
    }

    // 2. bachelor-eligible: one paid request (card), wallet 10,000, no wallet transactions.
    {
        const student = await createStudent(
            "bachelor-eligible@student.guc.edu.eg",
            "TEST ONLY: Bachelor Eligible Student",
            "61-72001",
            10000,
            { majorDeclared: true, isTransferStudent: true },
        );
        if (student) {
            const at = new Date(Date.now() - 5 * DAY);
            const request = await new ExtraHoursRequest(approvedRequest(student._id, cs, at)).save();
            const payment = await PaymentRecord.create({
                student: student._id,
                request: request._id,
                method: "Paymob",
                status: "Paid",
                amountCents: COST * 100,
                reference: `TEST-paid-${student._id}`,
                settledAt: at,
            });
            request.paymentId = payment._id;
            request.settlementOption = "Pay Now";
            request.settlementStatus = "Paid";
            request.history.push(historyEntry("Paid", student._id, "3,200 EGP paid by card."));
            await request.save();
            console.log(`created: ${student.email} (61-72001)`);
        }
    }

    // 3-5. extra-hours-deferred / -failed / -cancelled, wallet 0.
    for (const [index, scenario] of (["deferred", "failed", "cancelled"] as const).entries()) {
        const studentId = `61-${71001 + index}`;
        const student = await createStudent(
            `extra-hours-${scenario}@student.guc.edu.eg`,
            `TEST ONLY: Extra Hours ${scenario}`,
            studentId,
            0,
        );
        if (!student) continue;
        const at = new Date(Date.now() - 3 * DAY);
        const request = await new ExtraHoursRequest(approvedRequest(student._id, cs, at)).save();

        if (scenario === "deferred") {
            const installment = await StudentInstallment.create({
                student: student._id,
                label: "TEST ONLY: Next university installment",
                dueAt: new Date(Date.now() + 30 * DAY),
                status: "Unpaid",
            });
            const payment = await PaymentRecord.create({
                student: student._id,
                request: request._id,
                method: "Deferred",
                status: "Deferred",
                amountCents: COST * 100,
                reference: `TEST-deferred-${student._id}`,
                installment: installment._id,
                settledAt: at,
            });
            await DeferredCharge.create({
                student: student._id,
                request: request._id,
                payment: payment._id,
                installment: installment._id,
                amountCents: COST * 100,
            });
            request.paymentId = payment._id;
            request.settlementOption = "Next Installment";
            request.settlementStatus = "Deferred to Next Installment";
            request.history.push(
                historyEntry(
                    "Deferred to Next Installment",
                    student._id,
                    `3,200 EGP added to the installment "${installment.label}".`,
                ),
            );
        } else {
            const status = scenario === "failed" ? "Failed" : "Cancelled";
            const payment = await PaymentRecord.create({
                student: student._id,
                request: request._id,
                method: "Paymob",
                status,
                amountCents: COST * 100,
                active: false,
                reference: `TEST-${scenario}-${student._id}`,
                settledAt: at,
                reviewIssue:
                    "Synthetic test attempt for checking the retry screen. No transaction was sent to Paymob.",
            });
            request.paymentId = payment._id;
            request.settlementOption = "Pay Now";
            request.settlementStatus = status;
            request.history.push(
                historyEntry(status, student._id, "Synthetic test attempt. No money was taken."),
            );
        }
        await request.save();
        console.log(`created: ${student.email} (${studentId})`);
    }
} finally {
    await mongoose.disconnect();
}
