/**
 * TEST ONLY: five fresh advising students for the extra-hours payments screens,
 * settled through the app's own payment code (settleWithoutGateway and
 * reverseExtraHours), so activation, the draft schedule, wallet moves and
 * transactions match real use. Create-only: an existing account is skipped and
 * nothing existing is updated or deleted.
 *
 *   npx tsx --env-file-if-exists=.env src/seed/seedSettledPaymentFixtures.ts
 */
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, StudentInstallment } from "../modules/payments/PaymentRecord.js";
import { settleWithoutGateway } from "../modules/payments/payment.service.js";
import { reverseExtraHours } from "../modules/payments/paymentReversal.js";
import { historyEntry } from "../modules/advising_requests/extraHoursHistory.js";

if (env.NODE_ENV === "production") throw new Error("Payment fixtures are development-only");

const DAY = 86_400_000;

await mongoose.connect(env.MONGODB_URI);
try {
    const term = await AcademicTerm.findOne({ isActive: true });
    if (!term) throw new Error("An active term is required");

    // Template: a real approved request the app already activated, so its student's
    // semester, completed courses and draft satisfy every activation check.
    const template = await ExtraHoursRequest.findOne({
        term: term._id,
        status: "Approved",
        activatedAt: { $exists: true },
        purpose: { $ne: "Bachelor Accompanying Courses" },
        normalScheduleTemplate: { $exists: false },
    });
    if (!template) throw new Error("An activated approved request is required as a template");
    const source = await User.findById(template.student);
    const sourceDraft = await AdvisingSchedule.findOne({ studentId: template.student, termId: term._id });
    if (!source?.student || !sourceDraft) throw new Error("The template student and draft are required");
    const requested = new Set(template.courses.map((line) => String(line.course)));
    const completed = await AcademicRecord.find({ student: source._id, status: "completed" });
    const password = await hashSecret("Password123!");

    /** A new student shaped like the template, with its draft minus the approved courses. */
    async function createStudent(slug: string, studentId: string, walletBalance: number) {
        const email = `pay-test-${slug}@student.guc.edu.eg`;
        if (await User.exists({ email })) {
            console.log(`skip (exists): ${email}`);
            return null;
        }
        const student = await User.create({
            email,
            password,
            fullName: `TEST ONLY: Payments ${slug}`,
            role: "Advising Student",
            isActive: true,
            student: {
                studentId,
                studentType: "Advising",
                major: source!.student!.major,
                currentSemester: source!.student!.currentSemester,
                gpa: source!.student!.gpa,
                academicStanding: source!.student!.academicStanding,
                assignedAdvisorId: template!.advisor,
                walletBalance,
                workflow: { status: "Draft", termId: term!._id },
            },
        });
        for (const record of completed)
            await AcademicRecord.create({
                student: student._id,
                course: record.course,
                term: record.term,
                status: record.status,
                grade: record.grade,
            });
        await AdvisingSchedule.create({
            studentId: student._id,
            termId: term!._id,
            createdBy: template!.advisor,
            lastEditedBy: template!.advisor,
            status: "draft",
            version: 1,
            mandatoryConfirmedAt: new Date(),
            mandatoryCourses: sourceDraft!.mandatoryCourses.filter(
                (line) => !requested.has(String(line.course)),
            ),
            additionalCourses: sourceDraft!.additionalCourses.filter(
                (line) => !requested.has(String(line.course)),
            ),
            selectedSlots: [],
        });
        return student;
    }

    /** An approved, unpaid request with the template's courses and pricing. */
    async function approve(studentId: mongoose.Types.ObjectId) {
        return new ExtraHoursRequest({
            student: studentId,
            advisor: template!.advisor,
            term: term!._id,
            courses: template!.courses.toObject(),
            totalHours: template!.totalHours,
            totalCost: template!.totalCost,
            eligibilityChecks: template!.eligibilityChecks,
            status: "Approved",
            responseNote: "TEST ONLY: payments fixture",
            decidedAt: new Date(),
            settlementStatus: "Awaiting Payment Choice",
            history: [
                historyEntry("Approved", template!.advisor, "TEST ONLY: payments fixture"),
                historyEntry("Awaiting Payment Choice"),
            ],
        }).save();
    }
    const COST = template.totalCost;

    // 1. full: paid-then-cancelled-and-refunded, paid, two withdrawn. Wallet COST+800 -> 800.
    {
        const student = await createStudent("full", "61-73006", COST + 800);
        if (student) {
            const refunded = await approve(student._id);
            await settleWithoutGateway(String(refunded._id), String(student._id), "Wallet");
            await reverseExtraHours(
                String(refunded._id),
                String(template.advisor),
                "TEST ONLY: cancelled after payment",
            );
            const paid = await approve(student._id);
            await settleWithoutGateway(String(paid._id), String(student._id), "Wallet");
            for (const index of [0, 1]) {
                await new ExtraHoursRequest({
                    student: student._id,
                    advisor: template.advisor,
                    term: term._id,
                    courses: template.courses.toObject(),
                    totalHours: template.totalHours,
                    totalCost: template.totalCost,
                    eligibilityChecks: template.eligibilityChecks,
                    status: "Withdrawn",
                    withdrawnAt: new Date(Date.now() - (index + 1) * DAY),
                    withdrawnBy: student._id,
                }).save();
            }
            console.log(`created: ${student.email} (61-73006)`);
        }
    }

    // 2. paid: one request paid from the wallet. Wallet 10,000 -> 10,000 - COST.
    {
        const student = await createStudent("paid", "61-73002", 10000);
        if (student) {
            const request = await approve(student._id);
            await settleWithoutGateway(String(request._id), String(student._id), "Wallet");
            console.log(`created: ${student.email} (61-73002)`);
        }
    }

    // 3. deferred: added to the next university installment. Wallet 0.
    {
        const student = await createStudent("deferred", "61-73003", 0);
        if (student) {
            await StudentInstallment.create({
                student: student._id,
                label: "TEST ONLY: Next university installment",
                dueAt: new Date(Date.now() + 30 * DAY),
                status: "Unpaid",
            });
            const request = await approve(student._id);
            await settleWithoutGateway(String(request._id), String(student._id), "Deferred");
            console.log(`created: ${student.email} (61-73003)`);
        }
    }

    // 4-5. failed / cancelled card attempts: still unpaid, so the page offers Retry payment.
    for (const [index, scenario] of (["failed", "cancelled"] as const).entries()) {
        const studentId = `61-${73004 + index}`;
        const student = await createStudent(scenario, studentId, 0);
        if (!student) continue;
        const request = await approve(student._id);
        const status = scenario === "failed" ? "Failed" : "Cancelled";
        const payment = await PaymentRecord.create({
            student: student._id,
            request: request._id,
            method: "Paymob",
            status,
            amountCents: Math.round(request.totalCost * 100),
            active: false,
            reference: `TEST-${scenario}-${student._id}`,
            settledAt: new Date(),
            reviewIssue:
                "Synthetic test attempt for checking the retry screen. No transaction was sent to Paymob.",
        });
        request.paymentId = payment._id;
        request.settlementOption = "Pay Now";
        request.settlementStatus = status;
        request.history.push(
            historyEntry(status, student._id, "Synthetic test attempt. No money was taken."),
        );
        await request.save();
        console.log(`created: ${student.email} (${studentId})`);
    }
} finally {
    await mongoose.disconnect();
}
