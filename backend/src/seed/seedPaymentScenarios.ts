import mongoose from "mongoose";
import { env } from "../config/env.js";
import { hashSecret } from "../utils/hash.js";
import { User } from "../modules/users/User.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { AdvisingSchedule } from "../modules/advising_schedule/AdvisingSchedule.js";
import ExtraHoursRequest from "../modules/advising_requests/ExtraHoursRequest.js";
import { PaymentRecord, StudentInstallment } from "../modules/payments/PaymentRecord.js";
import { settleWithoutGateway } from "../modules/payments/payment.service.js";

// Isolated UI fixtures. Failed/Cancelled records are synthetic, never provider transactions.
if (env.NODE_ENV === "production" || !env.STRIPE_SECRET_KEY?.startsWith("sk_test_"))
    throw new Error(
        "Payment scenario fixtures require a development database and sandbox Stripe keys",
    );
await mongoose.connect(env.MONGODB_URI);
try {
    const source = await User.findOne({ email: "advising-slots-fixture@student.guc.edu.eg" });
    if (!source?.student) throw new Error("Advising slots fixture is required");
    const approved = await ExtraHoursRequest.findOne({
        student: source._id,
        status: "Approved",
    }).sort({ createdAt: -1 });
    if (!approved) throw new Error("An approved fixture request is required");
    const sourceDraft = await AdvisingSchedule.findOne({
        studentId: source._id,
        termId: approved.term,
    });
    if (!sourceDraft) throw new Error("The fixture course draft is required");
    const requested = new Set(approved.courses.map((line) => String(line.course)));
    const password = await hashSecret("Password123!");
    const completed = await AcademicRecord.find({ student: source._id, status: "completed" });
    for (const [index, scenario] of ["deferred", "failed", "cancelled"].entries()) {
        const email = `extra-hours-${scenario}@student.guc.edu.eg`;
        let student = await User.findOne({ email });
        if (!student)
            student = await User.create({
                email,
                password,
                fullName: `TEST ONLY: Extra Hours ${scenario}`,
                role: "Advising Student",
                isActive: true,
                student: {
                    studentId: `61-${71001 + index}`,
                    studentType: "Advising",
                    major: source.student.major,
                    currentSemester: source.student.currentSemester,
                    academicStanding: source.student.academicStanding,
                    gpa: source.student.gpa,
                    assignedAdvisorId: approved.advisor,
                    walletBalance: 0,
                    workflow: { status: "Draft", termId: approved.term },
                },
            });
        for (const record of completed)
            await AcademicRecord.updateOne(
                { student: student._id, course: record.course, term: record.term },
                {
                    $setOnInsert: { status: record.status, grade: record.grade },
                },
                { upsert: true },
            );
        if (!(await AdvisingSchedule.exists({ studentId: student._id, termId: approved.term })))
            await AdvisingSchedule.create({
                studentId: student._id,
                termId: approved.term,
                status: "draft",
                createdBy: approved.advisor,
                mandatoryConfirmedAt: new Date(),
                mandatoryCourses: sourceDraft.mandatoryCourses.filter(
                    (line) => !requested.has(String(line.course)),
                ),
                additionalCourses: sourceDraft.additionalCourses.filter(
                    (line) => !requested.has(String(line.course)),
                ),
                bachelorProject:
                    sourceDraft.bachelorProject &&
                    !requested.has(String(sourceDraft.bachelorProject.course))
                        ? sourceDraft.bachelorProject
                        : null,
                selectedSlots: [],
            });
        let scenarioRequest = await ExtraHoursRequest.findOne({
            student: student._id,
            term: approved.term,
        });
        if (!scenarioRequest)
            scenarioRequest = await ExtraHoursRequest.create({
                student: student._id,
                advisor: approved.advisor,
                term: approved.term,
                courses: approved.courses.toObject(),
                totalHours: approved.totalHours,
                totalCost: approved.totalCost,
                eligibilityChecks: approved.eligibilityChecks,
                status: "Approved",
                responseNote: "TEST ONLY: payment scenario fixture",
                decidedAt: new Date(),
                settlementStatus: "Awaiting Payment Choice",
            });
        if (scenario === "deferred") {
            await StudentInstallment.updateOne(
                { student: student._id, label: "TEST ONLY: Next university installment" },
                {
                    $setOnInsert: {
                        dueAt: new Date(Date.now() + 30 * 86400000),
                        status: "Unpaid",
                    },
                },
                { upsert: true },
            );
            if (!scenarioRequest.paymentId)
                await settleWithoutGateway(
                    String(scenarioRequest._id),
                    String(student._id),
                    "Deferred",
                );
        } else if (!scenarioRequest.paymentId) {
            const status = scenario === "failed" ? "Failed" : "Cancelled";
            const payment = await PaymentRecord.create({
                student: student._id,
                request: scenarioRequest._id,
                method: "Stripe",
                status,
                amountCents: Math.round(scenarioRequest.totalCost * 100),
                active: false,
                reference: `TEST-${scenario}-${student._id}`,
                settledAt: new Date(),
                reviewIssue:
                    "Synthetic test attempt for checking the retry screen. No transaction was sent to Stripe.",
            });
            scenarioRequest.paymentId = payment._id;
            scenarioRequest.settlementStatus = status;
            scenarioRequest.settlementOption = "Pay Now";
            await scenarioRequest.save();
        }
        console.log(`${scenario}: ${email} (${student.student!.studentId})`);
    }
} finally {
    await mongoose.disconnect();
}
