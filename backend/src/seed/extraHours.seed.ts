import type { Types } from "mongoose";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { DeferredCharge } from "../modules/payments/DeferredCharge.js";
import { Payment } from "../modules/payments/Payment.js";
import { User } from "../modules/users/User.js";
import { WalletTransaction } from "../modules/wallet/WalletTransaction.js";

interface SeedCourse {
    _id: Types.ObjectId;
    creditHours: number;
}

const PRICE_PER_HOUR = { repeated: 1000, new: 800 } as const;

function line(courses: Map<string, SeedCourse>, code: string, kind: keyof typeof PRICE_PER_HOUR) {
    const course = courses.get(code);
    if (!course) throw new Error(`Seed course not found: ${code}`);
    const pricePerHour = PRICE_PER_HOUR[kind];
    return {
        course: course._id,
        hours: course.creditHours,
        isRepeated: kind === "repeated",
        pricePerHour,
        subtotal: course.creditHours * pricePerHour,
    };
}

function totals(lines: ReturnType<typeof line>[]) {
    return {
        totalHours: lines.reduce((sum, l) => sum + l.hours, 0),
        totalCost: lines.reduce((sum, l) => sum + l.subtotal, 0),
    };
}

// Resets only the seeded students' extra-hours requests and payments, so a reseed
// never touches anyone else's data. Gives advising1 one request in each state the
// payment pages need: approved-and-unsettled, pending, approved-and-paid, rejected.
export async function seedExtraHoursRequests(input: {
    studentId: Types.ObjectId;
    advisorId: Types.ObjectId;
    termId: Types.ObjectId;
    courses: Map<string, SeedCourse>;
}): Promise<void> {
    const { studentId, advisorId, termId, courses } = input;

    await DeferredCharge.deleteMany({ userId: studentId });
    await Payment.deleteMany({ userId: studentId });
    await ExtraHoursRequest.deleteMany({ student: studentId });

    // Explicit defaults: an empty settlementStatus means "Awaiting Payment Choice".
    const base = {
        student: studentId,
        advisor: advisorId,
        term: termId,
        settlementOption: "",
        settlementStatus: "",
    };
    const checks = (totalAfterRequest: number) => ({
        allowance: 30,
        totalAfterRequest,
        graduatingWithinYear: false,
        passed: true,
    });

    const awaiting = [line(courses, "CSEN 503", "new")];
    const pending = [line(courses, "CSEN 501", "repeated")];
    const paid = [line(courses, "DMET 703", "new")];
    const rejected = [line(courses, "MATH 301", "repeated")];

    await ExtraHoursRequest.create({
        ...base,
        courses: awaiting,
        ...totals(awaiting),
        eligibilityChecks: checks(30 + totals(awaiting).totalHours),
        status: "Approved",
        responseNote: "Approved. Eligibility confirmed.",
        decidedAt: new Date("2026-11-10T09:00:00.000Z"),
    });

    await ExtraHoursRequest.create({
        ...base,
        courses: pending,
        ...totals(pending),
        eligibilityChecks: checks(30 + totals(pending).totalHours),
        status: "Pending",
    });

    const paidRequest = await ExtraHoursRequest.create({
        ...base,
        courses: paid,
        ...totals(paid),
        eligibilityChecks: checks(30 + totals(paid).totalHours),
        status: "Approved",
        responseNote: "Approved.",
        decidedAt: new Date("2026-11-03T12:30:00.000Z"),
        settlementOption: "Gateway",
        settlementStatus: "Paid",
    });

    await Payment.create({
        userId: studentId,
        requestId: paidRequest._id,
        method: "gateway",
        amount: totals(paid).totalCost,
        currency: "EGP",
        status: "succeeded",
        transactionReference: "PAY-SEED-0001",
        stripePaymentIntentId: "pi_seed_0001",
        paidAt: new Date("2026-11-04T10:15:00.000Z"),
    });

    await ExtraHoursRequest.create({
        ...base,
        courses: rejected,
        ...totals(rejected),
        eligibilityChecks: { ...checks(30 + totals(rejected).totalHours), passed: false },
        status: "Rejected",
        responseNote: "Rejected: the request exceeds the allowed extra hours.",
        decidedAt: new Date("2026-11-05T08:45:00.000Z"),
    });


    // Wallet payment needs funds: the wallet seed leaves EGP 60, which covers nothing.
    // Runs after seedWallets (which resets this student's ledger), so it adds once per seed.
    const CREDIT = 5000;
    const current = await User.findById(studentId);
    const balanceAfter = (current?.student?.walletBalance ?? 0) + CREDIT;
    await WalletTransaction.create({
        userId: studentId,
        source: "refund",
        amount: CREDIT,
        occurredAt: new Date("2026-11-08T10:00:00.000Z"),
        reference: "REQ-EH-SEED-REFUND",
        referenceKind: "request",
        balanceAfter,
    });
    await User.updateOne({ _id: studentId }, { $set: { "student.walletBalance": balanceAfter } });
}
