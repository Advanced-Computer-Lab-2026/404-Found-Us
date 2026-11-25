import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import ExtraHoursRequest from "../../modules/advising_requests/ExtraHoursRequest.js";
import { Course } from "../../modules/courses/Course.js";
import { PaymentRecord } from "../../modules/payments/PaymentRecord.js";
import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { User } from "../../modules/users/User.js";
import { WalletTransaction } from "../../modules/wallet/WalletTransaction.js";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { DEMO_REQUEST_COUNT } from "../demoRequests.js";
import { DEMO_STUDENT, revertReq95 } from "./req95.js";

let replSet: MongoMemoryReplSet;

beforeAll(async () => {
    ({ replSet } = await startTestServer());
}, 180000);
afterAll(async () => {
    await stopTestServer(replSet);
});

describe("revert Req 95", () => {
    it("clears the student's requests, payments and wallet changes and restores the demo history", async () => {
        const advisor = await User.create({
            email: "advisor@guc.edu.eg", password: "x", fullName: "Advisor", role: "Advisor",
        });
        await User.create({ email: "coord@guc.edu.eg", password: "x", fullName: "Coord", role: "Coordinator" });
        const student = await User.create({
            email: DEMO_STUDENT, password: "x", fullName: "Student", role: "Advising Student",
            student: { studentId: "61-11111", studentType: "Advising", major: "CS", currentSemester: 5,
                academicStanding: "Good Academic Standing", gpa: 3, assignedAdvisorId: advisor._id,
                walletBalance: 999, workflow: { status: "Draft" } },
        });
        const other = await User.create({
            email: "other@student.guc.edu.eg", password: "x", fullName: "Other", role: "Advising Student",
            student: { studentId: "61-22222", studentType: "Advising", major: "CS", currentSemester: 5,
                academicStanding: "Good Academic Standing", gpa: 3, assignedAdvisorId: advisor._id,
                workflow: { status: "Draft" } },
        });
        const term = await AcademicTerm.create({ name: "Old", academicYear: "2024/2025", season: "Winter", isActive: false });
        const [c1, c2] = await Course.create([
            { courseCode: "A 1", courseName: "A", creditHours: 3, courseType: "core", faculty: "CS", recommendedSemester: 5, offeringSeason: "Winter", prerequisites: [] },
            { courseCode: "B 1", courseName: "B", creditHours: 3, courseType: "core", faculty: "CS", recommendedSemester: 5, offeringSeason: "Winter", prerequisites: [] },
        ]);
        const base = (owner: typeof student) => ({
            student: owner._id, advisor: advisor._id, term: term._id,
            courses: [{ course: c1!._id, hours: 3, isRepeated: false, pricePerHour: 800, subtotal: 2400 }],
            totalHours: 3, totalCost: 2400,
        });
        await ExtraHoursRequest.create({ ...base(student), status: "Pending" });
        const paid = await ExtraHoursRequest.create({
            ...base(student), status: "Approved", settlementStatus: "Paid", settlementOption: "Pay Now",
        });
        const payment = await PaymentRecord.create({
            student: student._id, request: paid._id, method: "Wallet", status: "Paid",
            amountCents: 240000, reference: "PAY-T1", settledAt: new Date(),
        });
        await ExtraHoursRequest.updateOne({ _id: paid._id }, { paymentId: payment._id });
        await WalletTransaction.create({
            userId: student._id, source: "payment", amount: 2400, reference: "PAY-T1",
            referenceKind: "payment", paymentId: payment._id, balanceAfter: 0,
        });
        const othersRequest = await ExtraHoursRequest.create({ ...base(other), status: "Pending" });
        void c2;

        const log = await revertReq95();
        expect(log.join("\n")).toContain(`added ${DEMO_REQUEST_COUNT} demo requests`);

        expect(await PaymentRecord.countDocuments({ student: student._id })).toBe(0);
        const requests = await ExtraHoursRequest.find({ student: student._id });
        expect(requests).toHaveLength(DEMO_REQUEST_COUNT);
        expect(requests.every((r) => r.responseNote?.endsWith("(demo)"))).toBe(true);
        expect(requests.some((r) => r.status === "Pending")).toBe(false);
        // One of every end state, and every request obeys the Req 83 rules.
        expect(new Set(requests.map((r) => r.settlementStatus ?? r.status)).size).toBeGreaterThanOrEqual(5);
        for (const r of requests) {
            for (const line of r.courses) {
                expect(line.pricePerHour).toBe(line.isRepeated ? 1000 : 800);
                expect(line.subtotal).toBe(line.hours * line.pricePerHour);
            }
            expect(r.totalCost).toBe(r.courses.reduce((sum, line) => sum + line.subtotal, 0));
            expect(r.totalHours).toBe(r.courses.reduce((sum, line) => sum + line.hours, 0));
            const checks = r.eligibilityChecks!;
            expect(checks.totalAfterRequest).toBeLessThanOrEqual(34);
            if (!checks.graduatingWithinYear)
                expect(checks.totalAfterRequest! - checks.allowance!).toBeLessThanOrEqual(3);
        }
        expect((await User.findById(student._id))!.student!.walletBalance).toBe(60);
        expect(await WalletTransaction.countDocuments({ userId: student._id })).toBe(5);
        // Another student's data is untouched.
        expect(await ExtraHoursRequest.exists({ _id: othersRequest._id })).toBeTruthy();

        // Running it again gives the same result.
        await revertReq95();
        expect(await ExtraHoursRequest.countDocuments({ student: student._id })).toBe(DEMO_REQUEST_COUNT);
    });
});
